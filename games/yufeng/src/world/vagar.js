import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { U, shared } from '../core/ctx.js';
import { ATMOSPHERE, NOISE, NOISE_TEX, CLOUD_SHADOW } from '../shaders/common.js';
import { SKY_UNIFORMS } from './sky.js';
import { CoastalLife } from './coastal-life.js';
import { eastPoint,birdSound,boatPosition } from './sea-course.js';

function archMaterial() {
  const image = new THREE.TextureLoader().load('./assets/textures/cliff_c.webp');
  image.wrapS=image.wrapT=THREE.RepeatWrapping; image.colorSpace=THREE.SRGBColorSpace;
  image.anisotropy=8;
  return new THREE.ShaderMaterial({
    side:THREE.DoubleSide, uniforms:{...shared(...SKY_UNIFORMS,'uTime','uNoiseTex'), basalt:{value:image}},
    vertexShader:`varying vec3 p;varying vec3 n;void main(){p=(modelMatrix*vec4(position,1.)).xyz;n=normalize(mat3(modelMatrix)*normal);gl_Position=projectionMatrix*viewMatrix*vec4(p,1.);}`,
    fragmentShader:`precision highp float;varying vec3 p;varying vec3 n;uniform float uTime;uniform sampler2D basalt;
    ${NOISE}
    ${NOISE_TEX}
    ${ATMOSPHERE}
    ${CLOUD_SHADOW}
    void main(){vec3 N=normalize(n);vec3 w=pow(abs(N),vec3(4.));w/=max(.001,dot(w,vec3(1.)));
    vec3 c=texture2D(basalt,p.zy*.085).rgb*w.x+texture2D(basalt,p.xz*.078).rgb*w.y+texture2D(basalt,p.xy*.085).rgb*w.z;
    float fleck=ntex(p.xz*.9+p.y*.06).r;float ledge=sin(p.y*.32+p.x*.026+3.*ntex(p.xz*.021).g);
    float gray=dot(c,vec3(.29,.57,.14));c=(vec3(.086,.092,.099)+gray*vec3(.55,.53,.49))*(.89+.11*ledge);
    float turf=smoothstep(.58,.86,N.y+(fleck-.5)*.22)*smoothstep(6.,19.,p.y);
    c=mix(c,mix(vec3(.13,.22,.045),vec3(.34,.40,.10),fleck),turf);
    c*=mix(.53,1.,smoothstep(.4,7.,p.y));
    float sun=max(0.,dot(N,uSunDir))*cloudShadow(p.xz,uTime);
    float joints=ntex(vec2(p.x+p.z*.7,p.y*.14)*1.3).g;
    c*=mix(.82,1.13,joints);c*=uSunColor*sun+mix(uAmbGround,uAmbSky,N.y*.5+.5)*1.27;
    gl_FragColor=vec4(applyAtmosphere(c,p),1.);}`
  });
}

function mesh(geo,material,parent,x,y,z) {
  const obj=new THREE.Mesh(geo,material);obj.position.set(x,y,z);parent.add(obj);return obj;
}
const basic=(color)=>new THREE.MeshLambertMaterial({color,side:THREE.DoubleSide});

function cottage(world,x,y,z,index) {
  const group=new THREE.Group();group.position.set(x,y-.7,z);group.rotation.y=.25+index*.13;world.add(group);
  const colors=[0x713b2f,0x424948,0xcfc3a7,0x8c4738];
  const w=5.8+index%3,h=3.45,l=9+index%4,rise=2.45;
  const wall=basic(colors[index%4]),turf=basic(0x78884e),trim=basic(0xe1d8b9),glass=basic(0x355368);
  mesh(new THREE.BoxGeometry(w,h,l),wall,group,0,h*.5,0);
  const gable=new THREE.Shape();gable.moveTo(-w/2,0);gable.lineTo(w/2,0);gable.lineTo(0,rise);gable.closePath();
  for(const sign of [-1,1]){
    mesh(new THREE.ShapeGeometry(gable),wall,group,0,h,sign*l/2);
    const roof=mesh(new THREE.BoxGeometry(Math.hypot(w/2+.4,rise),.35,l+.9),turf,group,sign*w*.25,h+rise*.5,0);
    roof.rotation.z=-sign*Math.atan2(rise,w*.5);
    for(const zz of [-.3*l,0,.3*l]){
      mesh(new THREE.BoxGeometry(.14,1.05,1.1),trim,group,sign*w*.502,h*.64,zz);
      mesh(new THREE.BoxGeometry(.16,.87,.9),glass,group,sign*w*.508,h*.64,zz);
    }
  }
  mesh(new THREE.BoxGeometry(.62,1.6,.6),basic(0x42403f),group,.74,h+rise*.86,2);
  // Static cottages share a single draw per material colour.
  const batches=new Map();
  for(const child of [...group.children]){
    child.updateMatrix();const key=child.material.color.getHex();
    if(!batches.has(key))batches.set(key,{m:child.material,parts:[]});
    const part=child.geometry.index?child.geometry.toNonIndexed():child.geometry.clone();
    part.deleteAttribute('uv');part.applyMatrix4(child.matrix);
    batches.get(key).parts.push(part);group.remove(child);
  }
  for(const {m,parts} of batches.values())group.add(new THREE.Mesh(mergeGeometries(parts),m));
  group.updateMatrixWorld(true);return group;
}

function makeBirds() {
  const group=new THREE.Group(), white=basic(0xe5e9dc),black=basic(0x333f48);
  const body=mesh(new THREE.SphereGeometry(1,9,5),white,group,0,0,0);body.scale.set(.14,.13,.42);
  const wings=[];
  for(const side of [-1,1]){
    const wing=new THREE.Group();group.add(wing);
    const geom=new THREE.BufferGeometry();
    geom.setAttribute('position',new THREE.Float32BufferAttribute([0,.04,-.20,side*.68,.11,-.08,side*.60,.10,.15,0,.04,-.20,side*.60,.10,.15,0,.02,.20],3));
    geom.computeVertexNormals();mesh(geom,white,wing,0,0,0);
    const tip=new THREE.BufferGeometry();
    tip.setAttribute('position',new THREE.Float32BufferAttribute([side*.68,.11,-.08,side*1.08,-.05,.28,side*.60,.10,.15],3));
    tip.computeVertexNormals();mesh(tip,black,wing,0,0,0);wings.push(wing);
  }
  return {group,wings};
}
export class Vagar {
  static async load(game) {
    const gltf=await new GLTFLoader().loadAsync('./assets/models/drangarnir.glb');
    return new Vagar(game,gltf.scene);
  }
  constructor(game,arch) {
    const {world,terrain,water}=game,meta=terrain.meta;
    this.arch=arch;arch.position.fromArray(meta.arch);arch.rotation.y=1.28;
    const mat=archMaterial();this.obstacles=[];
    arch.traverse(o=>{if(o.isMesh){o.material=mat;this.obstacles.push(o);}});
    world.add(arch);arch.updateMatrixWorld(true);water.reflScene.add(arch.clone());
    this.life=new CoastalLife(world,water.reflScene,mat);
    const sun=new THREE.DirectionalLight(0xfff3d9,2.7);sun.position.copy(U.uSunDir.value).multiplyScalar(50);world.add(sun,new THREE.HemisphereLight(0xc4def4,0x778a5c,1.5));
    meta.village.forEach(([x,y,z],i)=>{let house=cottage(world,x,y,z,i);house.traverse(o=>{if(o.isMesh)this.obstacles.push(o);});});
    this.archOrigin=arch.position.clone();this.ray=new THREE.Raycaster();
    this.delta=new THREE.Vector3();this.normal=new THREE.Vector3();
    this.flocks=[];
    this.sound=game.sound;
    const channel=[];
    for(const [a,b] of [[3,4],[4,5]]){
      for(const t of [.25,.58,.82]){
        const v=new THREE.Vector3().fromArray(meta.route[a]).lerp(new THREE.Vector3().fromArray(meta.route[b]),t);
        channel.push(v.toArray());
      }
    }
    const homes=[meta.route[0],meta.route[1],meta.route[3],meta.route[4],meta.route[5],...channel,eastPoint[2],birdSound[1],[boatPosition[0],2,boatPosition[1]],[-792,4,-1320]];
    const proto=makeBirds().group;
    const parts=group=>[group.children[0],...group.children[1].children,...group.children[2].children];
    this.birdMeshes=parts(proto).map(m=>{
      const batch=new THREE.InstancedMesh(m.geometry,m.material,homes.length*9);batch.count=0;
      batch.frustumCulled=false;batch.instanceMatrix.setUsage(THREE.DynamicDrawUsage);world.add(batch);return batch;
    });
    for(const anchor of homes){
      const home=new THREE.Vector3().fromArray(anchor);home.y=Math.max(terrain.heightAt(home.x,home.z),0)+3.5;
      const birds=Array.from({length:9},()=>{const group=proto.clone();group.scale.setScalar(1.42);return {group,wings:group.children.slice(1),parts:parts(group)};});
      this.flocks.push({home,birds,alarm:0,called:false});
    }
    this._old=new THREE.Vector3();
  }
  update(t,dt,f) {
    this.life.update(t);
    let count=0;
    for(const flock of this.flocks){
      const {home,birds}=flock;
      const r=home.distanceTo(f.pos);
      if(r>112)flock.called=false;
      if(r>=680)continue;
      if(r<76&&!flock.called&&this.sound?.ctx?.state==='running'){
        flock.called=true;this.sound.birdCall();
      }
      flock.alarm=THREE.MathUtils.damp(flock.alarm,r<86?1:0,r<86?1.6:.21,dt);
      for(let i=0;i<birds.length;i++){
        const b=birds[i],a=t*.27+i*.73;
        const fan=flock.alarm;
        b.group.position.set(home.x+Math.cos(a)*(20+i*.9)+fan*(i-4)*4.5,home.y+Math.sin(a+i)*1.8+fan*(7+i*1.2)+fan*Math.min(12,Math.max(0,f.agl-10)),home.z+Math.sin(a)*(13+i)-fan*(13+i*2));
        b.group.rotation.y=-a+.25;
        const flap=Math.sin(t*(4.2+flock.alarm*2.8)+i)*(.18+flock.alarm*.57);
        b.wings[0].rotation.z=-flap;b.wings[1].rotation.z=flap;
        b.group.updateMatrixWorld(true);
        for(let j=0;j<b.parts.length;j++)this.birdMeshes[j].setMatrixAt(count,b.parts[j].matrixWorld);
        count++;
      }
    }
    for(const m of this.birdMeshes){m.count=count;m.instanceMatrix.needsUpdate=true;}
  }
  intersect(from,to,margin) {
    this.delta.subVectors(to,from);
    const len=this.delta.length();if(len<.0001)return null;
    this.ray.set(from,this.delta.multiplyScalar(1/len));this.ray.far=len+margin;
    const archNear=from.distanceToSquared(this.archOrigin)<175**2;
    const fallNear=from.distanceToSquared(this.flocks[4].home)<390**2;
    const nearby=this.life.items.filter(o=>Math.hypot(from.x-o.center.x,from.z-o.center.z)<o.radius+len).map(o=>o.solid);
    if(archNear)nearby.push(this.arch);
    if(fallNear)nearby.push(...this.obstacles.slice(1));
    return nearby.length?this.ray.intersectObjects(nearby,true)[0]||null:null;
  }
  avoid(from,f) {
    const hit=this.intersect(from,f.pos,.45);
    if(!hit)return;
    const n=this.normal.copy(hit.face.normal).transformDirection(hit.object.matrixWorld);
    if(n.dot(f.fwd)>0)n.negate();
    f.pos.copy(hit.point).addScaledVector(n,1.15);
    const dir=this.delta.copy(f.fwd).reflect(n);
    f.yaw=Math.atan2(dir.x,-dir.z);f.pitch=THREE.MathUtils.clamp(Math.asin(dir.y),-.7,.7);
    f.speed=Math.max(16,f.speed*.80);f.bump=1;f._dir();
  }
}

