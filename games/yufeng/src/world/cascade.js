import * as THREE from 'three';
import { shared } from '../core/ctx.js';
import { NOISE, NOISE_TEX, ATMOSPHERE } from '../shaders/common.js';
import { SKY_UNIFORMS } from './sky.js';

function sprayVeil(fall) {
  const g=new THREE.InstancedBufferGeometry(),count=520;
  g.setAttribute('position',new THREE.Float32BufferAttribute([-1,-1,0,1,-1,0,-1,1,0,1,1,0],3));g.setIndex([0,1,2,1,3,2]);
  const random=[],fract=x=>x-Math.floor(x);
  for(let j=0;j<count;j++)for(let i=0;i<4;i++)random.push(fract(Math.sin(j*17.127+i*13.359+7.8)*43758.51));
  g.setAttribute('aRandom',new THREE.InstancedBufferAttribute(new Float32Array(random),4));g.instanceCount=count;
  const mat=new THREE.ShaderMaterial({transparent:true,depthWrite:false,
    uniforms:{...shared('uTime','uAmbSky','uSunColor'),top:{value:fall.top},bottom:{value:fall.base},side:{value:new THREE.Vector2(-fall.dir.y,fall.dir.x)},span:{value:fall.hw},fallTime:{value:fall.T}},
    vertexShader:`attribute vec4 aRandom;uniform float uTime;uniform vec3 top;uniform vec3 bottom;uniform vec2 side;uniform float span;uniform float fallTime;
    varying vec2 uvCard;varying vec3 fog;
    void main(){float k=fract(uTime/(fallTime*(.84+.33*aRandom.w))+aRandom.x);
      float edge=aRandom.y*2.-1.;float phase=k*8.+aRandom.z*29.;float haze=step(.53,aRandom.w);
      vec3 centre=mix(top,bottom,k);centre.y=mix(top.y,bottom.y,k*k);
      centre.xz+=side*(edge*span*(.91+.68*k)+sin(phase)*(.04+.68*k*k));
      centre.xz+=vec2(-side.y,side.x)*((aRandom.z-.5)*3.6+.27*sin(phase))*k;
      vec4 mv=viewMatrix*vec4(centre,1.);float size=mix(.12+.21*aRandom.w,.42+1.30*k,haze);
      mv.xy+=position.xy*size*vec2(1.,mix(3.8,1.3,haze));uvCard=position.xy;
      fog=vec3(k,aRandom.z,haze);gl_Position=projectionMatrix*mv;}`,
    fragmentShader:`precision highp float;varying vec2 uvCard;varying vec3 fog;uniform vec3 uAmbSky;uniform vec3 uSunColor;
    ${NOISE}
    void main(){float r=dot(uvCard,uvCard);
      float turbulent=fbm3(uvCard*3.8+fog.y*144.+vec2(0.,fog.x*4.));
      float alpha=pow(max(0.,1.-r),1.4)*smoothstep(.15,.69,turbulent);
      alpha*=smoothstep(.055,.24,fog.x)*(1.-smoothstep(.87,1.,fog.x))*mix(.63,.21,fog.z);
      if(alpha<.009)discard;
      vec3 col=vec3(.77,.88,.91)*(uAmbSky*.73+uSunColor*.30);
      gl_FragColor=vec4(col,alpha);}`
  });
  const obj=new THREE.Mesh(g,mat);obj.renderOrder=14;obj.frustumCulled=false;return obj;
}

// A cross section at the lip separates into overlapping, rounded streams as the water accelerates.
export function cascade(fall) {
  const fibres=13, sides=8, rows=65, pos=[], data=[], radial=[], idx=[];
  const {top,base,dir,T,hw}=fall;
  const out=new THREE.Vector3(dir.x,0,dir.y),across=new THREE.Vector3(-dir.y,0,dir.x);
  const length=Math.hypot(base.x-top.x,base.z-top.z),depth=top.y-base.y;
  for(let j=0;j<fibres;j++){
    const seed=j*1.731,side=(j-(fibres-1)*.5)/((fibres-1)*.5);
    const localThickness=.34+.13*(1+Math.sin(seed));
    for(let i=0;i<rows;i++){
      const k=i/(rows-1),bend=k*k*(1+.19*Math.sin(seed)),edge=Math.abs(side);
      const spread=side*hw*(.91+.50*k)+Math.sin(k*4.9+seed)*bend*.65;
      const forward=length*k+(Math.sin(seed*1.2)*.8+edge*.54)*k+.17*Math.sin(seed+7*k)*k;
      const y=top.y-depth*k*k;
      const centre=top.clone().addScaledVector(across,spread).addScaledVector(out,forward);centre.y=y;
      const width=hw/fibres*(1.36+.33*Math.cos(seed))*(1+.38*k);
      const thickness=localThickness*(.42+.73*k);
      for(let s=0;s<sides;s++){
        const angle=s/sides*Math.PI*2,c=Math.cos(angle),h=Math.sin(angle);
        const p=centre.clone().addScaledVector(across,c*width).addScaledVector(out,h*thickness);
        pos.push(p.x,p.y,p.z);radial.push(across.x*c+out.x*h,.12*(1-k),across.z*c+out.z*h);
        data.push(c,k,k*T,seed);
      }
    }
    for(let i=0;i<rows-1;i++)for(let s=0;s<sides;s++){
      const a=(j*rows+i)*sides+s,b=(j*rows+i)*sides+(s+1)%sides;
      idx.push(a,b,a+sides,b,b+sides,a+sides);
    }
  }
  const g=new THREE.BufferGeometry();
  g.setAttribute('position',new THREE.Float32BufferAttribute(pos,3));
  g.setAttribute('aRadial',new THREE.Float32BufferAttribute(radial,3));
  g.setAttribute('aFlow',new THREE.Float32BufferAttribute(data,4));g.setIndex(idx);
  const mat=new THREE.ShaderMaterial({transparent:true,depthWrite:false,side:THREE.DoubleSide,forceSinglePass:true,
    uniforms:{...shared(...SKY_UNIFORMS,'uTime','uNoiseTex','uLightTex','uWorld')},
    vertexShader:`attribute vec4 aFlow;attribute vec3 aRadial;uniform float uTime;
    varying vec4 vf;varying vec3 wp;varying vec3 n;
    void main(){vf=aFlow;n=aRadial;float k=aFlow.y;
      float gust=sin(aFlow.w+5.0*k-uTime*2.4)*.14+sin(aFlow.w*.64+12.*k-uTime*4.1)*.055;
      wp=position+vec3(gust,0.,gust*.54)*k*k;gl_Position=projectionMatrix*viewMatrix*vec4(wp,1.);}`,
    fragmentShader:`precision highp float;uniform float uTime;uniform sampler2D uLightTex;uniform vec4 uWorld;
    varying vec4 vf;varying vec3 wp;varying vec3 n;
    ${NOISE}
    ${NOISE_TEX}
    ${ATMOSPHERE}
    void main(){
      float k=vf.y,flow=vf.z-uTime,seed=vf.w;
      float sw=vf.x+0.16*sin(flow*8.7+seed+vf.x*3.3)*(.18+k);
      float column=sw*1.9+seed*2.8;
      float coarse=fbm3(vec2(column*.94+sin(flow*2.1+seed)*.32,flow*2.6));
      float thread=fbm3(vec2(column*8.6+coarse*1.8,flow*3.7));
      float silt=vnoise(vec2(column*29.+coarse*7.,flow*13.));
      float bubbles=smoothstep(.32,.78,thread*.57+coarse*.23+silt*.20);
      float edge=1.-smoothstep(.49,.99,abs(sw)+.19*(coarse-.5));
      float breakup=smoothstep(.25+.12*k,.61+.08*k,coarse*.56+thread*.44);
      vec3 N=normalize(n),V=normalize(cameraPosition-wp);
      float sun=texture2D(uLightTex,wp.xz*uWorld.y+.5).r;
      vec3 glass=vec3(.043,.16,.18)*(uAmbSky*.8+uSunColor*.21);
      vec3 foam=vec3(.75,.85,.87)*(uAmbSky*.67+uSunColor*(.21+.19*sun));
      float white=clamp(.16+.31*k+.62*bubbles,0.,1.);
      vec3 colour=mix(glass,foam,white)+vec3(.15)*pow(max(0.,silt),5.);
      float alpha=(.04+.67*bubbles)*breakup*edge*(1.-smoothstep(.83,1.,k)*.91);
      if(alpha<.018)discard;
      gl_FragColor=vec4(applyAtmosphere(colour,wp),alpha);
    }`});
  const obj=new THREE.Mesh(g,mat);obj.renderOrder=13;obj.frustumCulled=false;obj.add(sprayVeil(fall));return obj;
}

