import * as THREE from 'three';

// Keep the eye on the rider's side of a cliff when the ideal chase position cuts a corner.
export class Sightline {
  constructor(terrain,land){
    this.terrain=terrain;this.land=land;this.anchor=new THREE.Vector3();this.direction=new THREE.Vector3();
    this.outward=new THREE.Vector3();this.alternate=new THREE.Vector3();this.saved=new THREE.Vector3();
  }
  reach(eye,surface){
    const a=this.anchor,d=this.direction.subVectors(eye,a),len=d.length();
    if(len<.01)return len;d.divideScalar(len);
    let reach=len;
    const hit=this.land.intersect(a,eye,.38);if(hit)reach=Math.min(reach,Math.max(.18,hit.distance-.48));
    for(let s=.48;s<reach;s+=.55){
      const x=a.x+d.x*s,z=a.z+d.z*s;
      if(a.y+d.y*s<surface(x,z)+.48){reach=Math.max(.2,s-.60);break;}
    }
    return reach;
  }
  correct(eye,f,surface){
    this.anchor.copy(f.pos);this.anchor.y+=.84;
    const distance=eye.distanceTo(this.anchor);let reach=this.reach(eye,surface);
    if(reach>=distance-.03){eye.y=Math.max(eye.y,surface(eye.x,eye.z)+.55);return;}
    this.saved.copy(this.direction);
    this.terrain.normalAt(f.pos.x,f.pos.z,this.outward,2.4);this.outward.y=0;
    if(this.outward.lengthSq()>.02){
      this.outward.normalize();
      this.alternate.copy(eye).addScaledVector(this.outward,Math.min(8,distance*.8));this.alternate.y+=1.0;
      const alt=this.reach(this.alternate,surface);
      if(alt>reach+1.2){reach=alt;this.saved.copy(this.direction);}
    }
    eye.copy(this.anchor).addScaledVector(this.saved,reach);
    eye.y=Math.max(eye.y,surface(eye.x,eye.z)+.55);
  }
}
