import * as THREE from 'three';

const TAU = 2 * Math.PI;
// x, z, height above the surface, inner radius and local direction of travel.
const sites = [
  ['flower', 1362, 1421, 6, 8, -28, -10],
  ['flower', 1055, 1314, 7, 9, -35, -13],
  ['flower',  640, 1169, 7, 9, -31, -11],
  ['sea', 221, 1003, 9, 12, -38, -18],
  ['sea', -240, 630, 16, 13, -22, -30],
  ['sea', -635, 185, 10, 12, 15, -40],
  ['sea', -582, -97, 9, 12, -6, -38],
  ['sea', -820, -1371, 12, 14, -18, -33],
];
const ribbonVertex = `
  attribute vec3 flow;
  uniform float clock, radius, gust;
  varying vec3 strip;
  void main(){
    float a=position.x, side=position.y, strand=flow.x, seed=flow.y;
    float t=clock*(.61+.11*strand)+seed;
    float r=radius + (.15+.13*strand)*sin(3.*a+t)+.19*sin(7.*a-t)
            + strand*.28 + side*(.11+.09*strand) + gust*1.9;
    vec3 p=vec3(r*cos(a),r*sin(a),.45*sin(2.*a+t)+.38*strand+.32*cos(4.*a-t));
    strip=vec3(a,side,t); gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.);
  }`;
const ribbonFragment = `
  uniform vec3 tint;
  uniform float gust;
  varying vec3 strip;
  void main(){
    float edge=1.-smoothstep(.15,1.,abs(strip.y));
    float wisps=smoothstep(-.68,.58,sin(strip.x*2.-strip.z*1.7)+.38*sin(strip.x*5.+strip.z));
    gl_FragColor=vec4(tint,edge*(.12+.65*wisps)*(1.-gust*.72));
    #include <colorspace_fragment>
  }`;
function ribbons(){
  const pos=[], flow=[], ids=[];
  for(let lane=0;lane<3;lane++){
    for(let j=0;j<=100;j++){
      const index=pos.length/3, a=j/100*TAU;
      for(const side of [-1,1]){pos.push(a,side,0);flow.push(lane,lane*2.31,0);}
      if(j<100)ids.push(index,index+1,index+2,index+1,index+3,index+2);
    }
  }
  const g=new THREE.BufferGeometry();g.setAttribute('position',new THREE.Float32BufferAttribute(pos,3));
  g.setAttribute('flow',new THREE.Float32BufferAttribute(flow,3));g.setIndex(ids);return g;
}
// Small travelling rosettes with individual depth, size and flutter; the gaps let the meadow show through.
function blossoms(){
  const pos=[], data=[], ids=[];
  for(let j=0;j<173;j++){
    const i=pos.length/3, a=j*2.399963, seed=(j*.754877666)%1;
    for(const [x,y] of [[-1,-1],[1,-1],[-1,1],[1,1]]){
      pos.push(x,y,0);data.push(a,seed,(j*.569840291)%1);
    } ids.push(i,i+1,i+2,i+1,i+3,i+2);
  }
  const g=new THREE.BufferGeometry();g.setAttribute('position',new THREE.Float32BufferAttribute(pos,3));
  g.setAttribute('flower',new THREE.Float32BufferAttribute(data,3));g.setIndex(ids);return g;
}
const flowerVertex=`
  attribute vec3 flower;
  uniform float clock,radius,gust;
  varying vec2 petal; varying float hue;
  void main(){
    float a=flower.x+clock*(.34+.12*flower.y), t=clock*1.3+flower.x;
    float r=radius+.32*sin(3.*a+t*.32)+1.55*(flower.y-.5)+gust*(1.+2.*flower.y);
    vec3 p=vec3(r*cos(a),r*sin(a),1.5*(flower.z-.5)+.47*sin(a*3.+clock)+gust*2.);
    vec4 eye=modelViewMatrix*vec4(p,1.);
    float twist=a+.8*sin(t),c=cos(twist),s=sin(twist);
    eye.xy+=mat2(c,s,-s,c)*vec2(position.x,position.y*(.76+.24*cos(t)))*(.17+.48*flower.z);
    petal=position.xy;hue=flower.y;gl_Position=projectionMatrix*eye;
  }`;
const flowerFragment=`
  varying vec2 petal; varying float hue;
  uniform float gust;
  void main(){
    float d=length(petal), a=atan(petal.y,petal.x);
    float edge=.64+.23*cos(5.*a);
    float mask=1.-smoothstep(edge-.09,edge,d);
    if(mask<.04)discard;
    vec3 petalColor=mix(vec3(.88,.23,.49),vec3(1.,.74,.88),hue);
    if(hue>.74)petalColor=mix(vec3(.67,.48,.88),vec3(.99,.90,.86),hue);
    vec3 color=mix(vec3(1.,.69,.23),petalColor,smoothstep(.08,.22,d));
    gl_FragColor=vec4(color,mask*(1.-gust*.65));
    #include <colorspace_fragment>
  }`;

export class WindRings {
  constructor(terrain){
    this.group=new THREE.Group();
    const strands=ribbons(), petals=blossoms(), forward=new THREE.Vector3(0,0,1);
    this.items=sites.map(([type,x,z,height,radius,dx,dz])=>{
      const center=new THREE.Vector3(x,Math.max(terrain.heightAt(x,z),0)+height,z);
      const normal=new THREE.Vector3(dx,0,dz).normalize();
      const mount=new THREE.Group();mount.position.copy(center);
      mount.quaternion.setFromUnitVectors(forward,normal);this.group.add(mount);
      const uniforms={clock:{value:0},radius:{value:radius},gust:{value:0},
        tint:{value:new THREE.Color(type==='sea'?0xf2fbff:0xf0bdcd)}};
      function layer(geom,vertexShader,fragmentShader){
        const mat=new THREE.ShaderMaterial({uniforms,vertexShader,fragmentShader,transparent:true,
          depthWrite:false,side:THREE.DoubleSide});
        const mesh=new THREE.Mesh(geom,mat);mesh.frustumCulled=false;mount.add(mesh);
      }
      layer(strands,ribbonVertex,ribbonFragment);
      if(type==='flower')layer(petals,flowerVertex,flowerFragment);
      return {type,center,normal,radius,mount,uniforms,armed:true,energy:0};
    });
    this.crossing=new THREE.Vector3();
    this.reset();
  }
  reset(){
    this.count=0;
    for(const ring of this.items){ring.armed=true;ring.energy=0;}
  }
  update(dt,time,from,to,playing){
    let hit=null;
    for(const ring of this.items){
      const {center,normal,radius,uniforms}=ring;
      const distance=to.distanceToSquared(center);
      ring.mount.visible=distance<850*850;
      ring.energy=Math.max(0,ring.energy-dt*1.45);
      uniforms.clock.value=time;uniforms.gust.value=ring.energy;
      if(!playing)continue;
      const end=(to.x-center.x)*normal.x+(to.z-center.z)*normal.z;
      if(!ring.armed){if(Math.abs(end)>radius*.65||distance>(radius+4)**2)ring.armed=true;continue;}
      const start=(from.x-center.x)*normal.x+(from.z-center.z)*normal.z;
      if(start===end||start*end>0)continue;
      this.crossing.lerpVectors(from,to,start/(start-end));
      if(this.crossing.distanceToSquared(center)>radius*radius)continue;
      ring.energy=1;ring.armed=false;this.count++;hit=ring;
    }
    return hit;
  }
}
