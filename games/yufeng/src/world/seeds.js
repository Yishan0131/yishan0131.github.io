// Wind seeds: glowing wisps scattered around the island's best lines. Catching one rings a bell,
// throws petals and tops up the gust. They give the flying a reason to go low and close.
import * as THREE from 'three';
import { U, World, shared } from '../core/ctx.js';

function rng(seed) {
  let s = seed >>> 0;
  return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296);
}

/** Choose seed positions from the baked terrain so they sit where the flying is good. */
export class Seeds {
  constructor(terrain, meta) {
    this.items = meta.motes.map(([x,y,z]) => ({x,y,z,got:false}));
    this.total = this.items.length;
    this.count = 0;
    const n = this.total;
    const g = new THREE.InstancedBufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, -1, 1, 0, 1, 1, 0]), 3));
    g.setIndex([0, 1, 2, 1, 3, 2]);
    this.aSeed = new THREE.InstancedBufferAttribute(new Float32Array(n * 4), 4);
    this.aSeed.setUsage(THREE.DynamicDrawUsage);
    this.items.forEach((s, i) => this.aSeed.array.set([s.x, s.y, s.z, 1], i * 4));
    g.setAttribute('iSeed', this.aSeed);
    g.instanceCount = n;
    const common = {
      transparent: true, depthWrite: false, side: THREE.DoubleSide,
      blending: THREE.CustomBlending, blendEquation: THREE.AddEquation, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor,
      blendSrcAlpha: THREE.OneFactor, blendDstAlpha: THREE.OneFactor,
    };
    const VERT = (beam) => /* glsl */`
      precision highp float;
      attribute vec4 iSeed;      // xyz, alive (1) .. collected (0)
      uniform float uTime;
      varying vec2 vUv;
      varying float vAlive;
      varying float vDist;
      void main(){
        float ph = iSeed.x * 0.37 + iSeed.z * 0.21;
        vec3 c = iSeed.xyz + vec3(0.0, sin(uTime * 1.3 + ph) * 0.35, 0.0);
        vec4 mv = viewMatrix * vec4(c, 1.0);
        vDist = -mv.z;
        ${beam ? /* glsl */`
          // a tall shaft that stays upright and turns to face the eye
          vec3 up = vec3(0.0, 1.0, 0.0);
          vec3 side = normalize(cross(up, cameraPosition - c));
          float w = 0.5 + vDist * 0.006;
          vec3 P = c + side * position.x * w + up * (position.y * 0.5 + 0.5) * 90.0;
          gl_Position = projectionMatrix * viewMatrix * vec4(P, 1.0);
        ` : /* glsl */`
          float size = (1.7 + 0.25 * sin(uTime * 3.1 + ph)) * (1.0 + min(vDist, 500.0) * 0.006);
          mv.xy += position.xy * size;
          gl_Position = projectionMatrix * mv;
        `}
        vUv = position.xy;
        vAlive = iSeed.w;
      }`;
    this.glowMat = new THREE.ShaderMaterial({
      uniforms: { ...shared('uTime') },
      vertexShader: VERT(false),
      fragmentShader: /* glsl */`
        precision highp float;
        varying vec2 vUv; varying float vAlive; varying float vDist;
        uniform float uTime;
        void main(){
          float r = length(vUv);
          float core = exp(-r * r * 60.0) * 3.0;
          float halo = exp(-r * r * 6.0) * 0.55;
          // four soft rays that slowly turn
          float a = atan(vUv.y, vUv.x) + uTime * 0.3;
          float rays = pow(abs(cos(a * 2.0)), 24.0) * exp(-r * 3.2) * 0.9;
          float v = (core + halo + rays) * vAlive * (1.0 - smoothstep(0.8, 1.0, r));
          v *= smoothstep(1.5, 5.0, vDist) * (1.0 - 0.75 * smoothstep(500.0, 1500.0, vDist));
          gl_FragColor = vec4(vec3(1.0, 0.86, 0.50) * v * 1.6, v);
        }`,
      ...common,
    });
    this.beamMat = new THREE.ShaderMaterial({
      uniforms: { ...shared('uTime') },
      vertexShader: VERT(true),
      fragmentShader: /* glsl */`
        precision highp float;
        varying vec2 vUv; varying float vAlive; varying float vDist;
        void main(){
          float y = vUv.y * 0.5 + 0.5;
          float v = pow(max(1.0 - abs(vUv.x), 0.0), 2.5) * pow(clamp(1.0 - y, 0.0, 1.0), 1.6) * smoothstep(0.0, 0.03, y);
          // only a guide from afar: fade it out as you close in
          v *= 0.10 * vAlive * smoothstep(40.0, 160.0, vDist);
          gl_FragColor = vec4(vec3(1.0, 0.88, 0.60) * v, v);
        }`,
      ...common,
    });
    this.group = new THREE.Group();
    for (const m of [this.beamMat, this.glowMat]) {
      const mesh = new THREE.Mesh(g, m);
      mesh.frustumCulled = false;
      mesh.renderOrder = 50;
      this.group.add(mesh);
    }
  }

  /** @returns the seed just collected, or null. */
  reset() {
    this.count=0;
    this.items.forEach((s,i)=>{s.got=false;this.aSeed.array.set([s.x,s.y,s.z,1],i*4);});
    this.aSeed.needsUpdate=true;
  }
  update(dt, pos, from = pos) {
    let hit = null, dirty = false;
    const arr = this.aSeed.array;
    for (let i = 0; i < this.items.length; i++) {
      const s = this.items[i];
      if (s.got) {
        if (arr[i * 4 + 3] > 0) {
          const left=Math.max(0,arr[i*4+3]-dt*2.8), pull=1-left*left;
          arr[i*4]=s.x+(pos.x-s.x)*pull;
          arr[i*4+1]=s.y+(pos.y+.6-s.y)*pull;
          arr[i*4+2]=s.z+(pos.z-s.z)*pull;
          arr[i*4+3]=left;dirty=true;
        }
        continue;
      }
      const vx=pos.x-from.x, vy=pos.y-from.y, vz=pos.z-from.z;
      const k=Math.max(0,Math.min(1,((s.x-from.x)*vx+(s.y-from.y)*vy+(s.z-from.z)*vz)/(vx*vx+vy*vy+vz*vz || 1)));
      const dx=s.x-from.x-vx*k, dy=s.y-from.y-vy*k, dz=s.z-from.z-vz*k;
      if (dx * dx + dy * dy + dz * dz <= 32 * 32) { s.got = true; this.count++; hit = s; dirty = true; }
    }
    if (dirty) this.aSeed.needsUpdate = true;
    return hit;
  }

  /** Nearest uncollected seed, for the HUD compass. */
  nearest(pos) {
    let best = null, bd = 1e18;
    for (const s of this.items) {
      if (s.got) continue;
      const d = (s.x - pos.x) ** 2 + (s.z - pos.z) ** 2;
      if (d < bd) { bd = d; best = s; }
    }
    return best ? { seed: best, dist: Math.sqrt(bd) } : null;
  }
}
