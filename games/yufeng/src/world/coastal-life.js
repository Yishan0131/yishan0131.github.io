import * as THREE from 'three';
import {seaStacks,boatPosition} from './sea-course.js';

const sand=0xded4ad,tar=0x323732;
const mat=color=>new THREE.MeshLambertMaterial({color,side:THREE.DoubleSide});
const point=(x,y,z)=>new THREE.Vector3(x,y,z);
function part(parent,geometry,material,x=0,y=0,z=0){
  const m=new THREE.Mesh(geometry,material);m.position.set(x,y,z);parent.add(m);return m;
}
function box(group,w,h,d,color,x,y,z){return part(group,new THREE.BoxGeometry(w,h,d),mat(color),x,y,z);}
function beam(group,a,b,r,color){
  const dir=b.clone().sub(a);const m=part(group,new THREE.CylinderGeometry(r,r,dir.length(),7),mat(color));
  m.position.copy(a).lerp(b,.5);m.quaternion.setFromUnitVectors(point(0,1,0),dir.normalize());return m;
}
function triangles(vertices){
  const geo=new THREE.BufferGeometry();geo.setAttribute('position',new THREE.Float32BufferAttribute(vertices,3));geo.computeVertexNormals();return geo;
}
function skerry(data,index,rock){
  const [x,z,rx,rz,h,yaw]=data,group=new THREE.Group();group.position.set(x,0,z);group.rotation.y=yaw;
  const rings=[],verts=[],n=12,tau=2*Math.PI,rad=i=>1+.15*Math.sin(i*9.2+index*2.17)+.08*Math.sin(i*2.4+1.2);
  for(const [height,scale,offset] of [[-4,1.1,0],[.8,1.02,0],[h*.28,.9,.02],[h*.62,.73,.13],[h*.64,.67,.14],[h,.51,.23]]){
    const row=[];
    for(let i=0;i<n;i++){const a=i*tau/n,r=rad(i);row.push([rx*(scale*r*Math.cos(a)+offset),height+(height>1?h*.12*Math.sin(a+.3)+.6*Math.sin(a*3):0),rz*(scale*r*Math.sin(a)-offset*.7)]);}
    rings.push(row);
  }
  for(let j=0;j<rings.length-1;j++)for(let i=0;i<n;i++){
    const k=(i+1)%n,a=rings[j][i],b=rings[j][k],c=rings[j+1][k],d=rings[j+1][i];
    verts.push(...a,...d,...b,...b,...d,...c);
  }
  const last=rings.at(-1);
  for(let k=1;k<n-1;k++)verts.push(...last[0],...last[k+1],...last[k]);
  const m=part(group,triangles(verts),rock);return {group,stone:m};
}
function surfRing(){
  const vertices=[],uv=[],n=72;
  for(let i=0;i<n;i++){
    for(const [step,edge] of [[0,0],[0,1],[1,0],[1,0],[0,1],[1,1]]){
      const u=(i+step)/n,a=u*2*Math.PI,r=1+edge*.29+.045*Math.sin(7*a+1.1);
      vertices.push(Math.cos(a)*r,.14,Math.sin(a)*r);uv.push(u,edge);
    }
  }
  const geo=triangles(vertices);geo.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));return geo;
}
function boat(){
  const g=new THREE.Group();const stations=[[-7.7,.02,1.22],[-6.2,1.16,.94],[-3.4,1.88,.71],[.7,2.02,.72],[4.8,1.68,.78],[6.7,.9,.91],[7.1,.1,1.05]];
  const bands=[[-.85,.05,tar],[-.40,.64,0x422e25],[.15,.88,0x903f32],[.53,.97,0x802f28],[.72,1,0xe4dab5],[.87,1,0x294847]];
  for(let j=0;j<bands.length-1;j++){
    const v=[];
    for(let i=0;i<stations.length-1;i++)for(const side of [-1,1]){
      const corners=[[i,j],[i+1,j],[i+1,j+1],[i,j+1]].map(([k,b])=>{
        const [z,w,rise]=stations[k],[y,s]=bands[b];return [side*w*s,y+rise-.72,z];
      });
      for(const k of [0,1,2,0,2,3])v.push(...corners[k]);
    }
    part(g,triangles(v),mat(bands[j][2]));
  }
  const d=[];
  for(let i=0;i<stations.length-1;i++){const [z,w,r]=stations[i],[zz,ww,rr]=stations[i+1];const a=[-w,r+.10,z],b=[w,r+.10,z],c=[ww,rr+.1,zz],e=[-ww,rr+.1,zz];d.push(...a,...b,...c,...a,...c,...e);}
  part(g,triangles(d),mat(0x805f45));
  box(g,2.8,1.85,3.8,sand,0,1.77,.35);box(g,3.17,.21,4.14,0x49413a,0,2.81,.35);
  for(const s of [-1,1])for(const dz of [-.81,.34,1.46])box(g,.055,.66,.84,0x345765,s*1.413,2.13,dz);
  for(const x of [-.68,.68])box(g,1.09,.69,.06,0x375869,x,2.12,-1.57);
  beam(g,point(.28,.83,-2.94),point(.28,7,-2.77),.084,0x8f7650);
  beam(g,point(.28,5.75,-2.8),point(.24,4.85,.5),.055,0x897450);
  for(const s of [-1,1])beam(g,point(.28,6.61,-2.77),point(s*1.58,.96,1.8),.026,0x554f43);
  const flag=part(g,triangles([.28,6.91,-2.8,.32,6.36,-2.72,.53,6.65,-.95]),mat(0xc65136));
  const buoyMat=mat(0xcc6c41);
  for(let i=0;i<4;i++)part(g,new THREE.SphereGeometry(.25,8,6),buoyMat,.9+(i%2)*.35,1.03,3.1+Math.floor(i/2)*.45);
  g.position.set(boatPosition[0],.6,boatPosition[1]);g.rotation.y=.66;
  return {g,flag};
}
export class CoastalLife{
  constructor(world,reflections,rock){
    this.items=[];this.clock={value:0};const ring=surfRing();
    const foam=new THREE.ShaderMaterial({transparent:true,depthWrite:false,side:THREE.DoubleSide,uniforms:{clock:this.clock},
      vertexShader:'varying vec2 v;varying vec3 w;void main(){v=uv;w=(modelMatrix*vec4(position,1.)).xyz;gl_Position=projectionMatrix*viewMatrix*vec4(w,1.);}',
      fragmentShader:`varying vec2 v;varying vec3 w;uniform float clock;void main(){
        float u=v.x*6.28318,h=sin(13.*u+clock*1.6)+.6*sin(31.*u-clock*1.05)+.38*sin(w.x*.9+w.z*.23+clock*1.9);
        float crest=.36+.23*sin(u*5.+clock*.86)+.08*h;
        float a=exp(-abs(v.y-crest)*8.)*(.40+.32*smoothstep(-.7,1.0,h))*(1.-smoothstep(.70,1.,v.y));
        gl_FragColor=vec4(.71,.86,.85,a);}`});
    for(const [i,data] of seaStacks.entries()){
      const item=skerry(data,i,rock);world.add(item.group);item.group.updateMatrixWorld(true);
      reflections.add(item.group.clone());const wake=part(world,ring,foam,data[0],.3,data[1]);wake.rotation.y=data[5];wake.scale.set(data[2]*1.02,1,data[3]*1.02);
      this.items.push({center:item.group.position,solid:item.stone,radius:Math.max(data[2],data[3])+14});
    }
    const item=boat();this.boat=item.g;this.flag=item.flag;world.add(this.boat);
    this.items.push({center:this.boat.position,solid:this.boat,radius:18});
  }
  update(t){
    this.clock.value=t;this.boat.position.y=.55+.33*Math.sin(t*1.18)+.12*Math.sin(t*1.97);
    this.boat.rotation.z=.047*Math.sin(t*.91+.31);this.boat.rotation.x=.027*Math.sin(t*1.37);
    this.flag.rotation.y=.12*Math.sin(t*5.5);
  }
}

