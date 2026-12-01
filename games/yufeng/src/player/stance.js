import * as THREE from 'three';

const v=(x,y,z)=>new THREE.Vector3(x,y,z);
function pivot(parent,position,mesh){
  const joint=new THREE.Group();joint.position.copy(position);parent.add(joint);
  if(mesh){joint.add(mesh);mesh.position.copy(position).multiplyScalar(-1);}
  return joint;
}
function segment(mesh,a,b){
  return {mesh,a,dir:b.clone().sub(a).normalize(),target:v(0,0,0),offset:v(0,0,0)};
}
function fit(segment,start,end){
  const {mesh,a,dir,target,offset}=segment;
  mesh.quaternion.setFromUnitVectors(dir,target.subVectors(end,start).normalize());
  mesh.position.copy(start).sub(offset.copy(a).applyQuaternion(mesh.quaternion));
}

// The knees are solved from planted feet. The upper body and arms move around the same hips.
export class Stance{
  constructor(model){
    const take=n=>model.getObjectByName(n);
    this.torso=pivot(model,v(0,.92,0),take('Coat'));
    const head=take('Head');
    this.head=pivot(this.torso,v(0,.56,-.06),null);
    this.head.add(head);head.position.set(0,-1.48,.06);
    this.attachments=new THREE.Group();this.torso.add(this.attachments);this.attachments.position.y=-.92;
    this.legs=[];this.arms=[];
    for(const s of [-1,1]){
      const side=s<0?'L':'R',x=s<0?-.096:.094,z=s<0?-.37:.34;
      const ankle=v(x,.19,z+.04),knee=v(x+s*.079,.60,z-.105),hip=v(s*.115,.94,.02);
      this.legs.push({s,ankle,baseHip:hip,hip:hip.clone(),knee:knee.clone(),upper:hip.distanceTo(knee),lower:ankle.distanceTo(knee),
        shin:segment(take('Shin'+side),ankle,knee),thigh:segment(take('Thigh'+side),hip,knee),
        axis:v(0,0,0),pole:v(0,0,0),basePole:knee.clone().sub(ankle)});
      const sh=v(s*.235,1.395,-.046),el=v(s*.366,1.165,s===1?.028:-.17);
      const arm=pivot(this.torso,sh.clone().sub(v(0,.92,0)),null),upper=take('Sleeve'+side);arm.add(upper);upper.position.copy(sh).multiplyScalar(-1);
      const elbow=pivot(arm,el.clone().sub(sh),null),cuff=take('Cuff'+side);elbow.add(cuff);cuff.position.copy(el).multiplyScalar(-1);
      this.arms.push({s,arm,elbow});
    }
    this.load=0;this.bank=0;this.lunge=0;
  }
  update(dt,f){
    const elevation=Math.asin(f.fwd.y);
    const down=Math.max(0,-elevation),climb=Math.max(0,elevation);
    this.lunge=Math.max(0,(f.dashed?1.75:this.lunge)-dt);
    const attack=THREE.MathUtils.smoothstep(this.lunge,0,.50);
    const sea=f.overWater?THREE.MathUtils.clamp((10-f.agl)/8,0,1):0;
    this.load=THREE.MathUtils.damp(this.load,Math.min(1,attack*.9+down*.76+Math.abs(f.roll)*.32+sea*.33),9,dt);
    this.bank=THREE.MathUtils.damp(this.bank,f.roll,5,dt);
    const q=this.load,b=this.bank;
    this.torso.position.set(-b*.065,.92-q*.255,.005-q*.135);
    this.torso.rotation.set(-.05-.65*q+.24*climb,-.25-b*.24,.19*b);
    this.head.rotation.set(.09+.26*q,-.07-b*.25,-b*.09);
    for(const a of this.arms){
      a.arm.rotation.set((a.s<0?1.02:-.90)*attack+(a.s>0?.28:-.22)*climb,.18*b,a.s*(.34+.61*Math.abs(b)+.34*sea)+b*.26);
      a.elbow.rotation.set(-.12+(a.s<0?.9:-.52)*attack,a.s*(.06+.28*q),a.s*b*.1);
    }
    for(const l of this.legs){
      l.hip.copy(l.baseHip);l.hip.x-=b*.065;l.hip.y-=q*.255;l.hip.z-=q*.135;
      const axis=l.axis.subVectors(l.hip,l.ankle),dist=axis.length();axis.divideScalar(dist);
      const along=(l.lower*l.lower-l.upper*l.upper+dist*dist)/(2*dist);
      const pole=l.pole.copy(l.basePole);pole.addScaledVector(axis,-pole.dot(axis)).normalize();
      l.knee.copy(l.ankle).addScaledVector(axis,along).addScaledVector(pole,Math.sqrt(Math.max(0,l.lower*l.lower-along*along)));
      fit(l.shin,l.ankle,l.knee);fit(l.thigh,l.hip,l.knee);
    }
  }
}

