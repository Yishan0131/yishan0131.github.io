import * as THREE from 'three';

// A strip attaches at a fixed stitch and ripples along its free length.
export class Silk {
  constructor(parent, x, y, z, length, width, color, phase) {
    Object.assign(this,{x,y,z,length,width,phase});
    const n=12, g=new THREE.BufferGeometry(), triangles=[];
    this.a=new THREE.Float32BufferAttribute(new Float32Array((n+1)*6),3);
    this.a.setUsage(THREE.DynamicDrawUsage);g.setAttribute('position',this.a);
    for(let i=0;i<n;i++){const v=i*2;triangles.push(v,v+1,v+2,v+1,v+3,v+2);}
    g.setIndex(triangles);
    const uv=[];
    for(let i=0;i<=n;i++)uv.push(0,i/n,1,i/n);
    g.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));
    this.mesh=new THREE.Mesh(g,new THREE.MeshStandardMaterial({color,side:THREE.DoubleSide,roughness:.76}));
    if(width>.06){
      const paint=document.createElement('canvas');paint.width=128;paint.height=384;
      const ctx=paint.getContext('2d');ctx.fillStyle='#fff5d9';ctx.fillRect(0,0,128,384);
      ctx.strokeStyle='#b58d46';ctx.lineWidth=4;
      for(const edge of [10,118]){ctx.beginPath();ctx.moveTo(edge,0);ctx.lineTo(edge,384);ctx.stroke();}
      for(let j=0;j<4;j++){
        const y=32+j*95;ctx.beginPath();ctx.moveTo(16,y+34);
        ctx.bezierCurveTo(40,y+38,60,y-25,95,y+4);
        ctx.bezierCurveTo(116,y+30,61,y+39,72,y+17);ctx.stroke();
      }
      const tex=new THREE.CanvasTexture(paint);tex.colorSpace=THREE.SRGBColorSpace;tex.anisotropy=4;
      this.mesh.material.map=tex;
    }
    this.mesh.frustumCulled=false;parent.add(this.mesh);this.update(0,1,0);
  }
  update(time,speed,turn) {
    const t=time*(6+speed),a=this.a;
    for(let i=0;i<a.count/2;i++){
      const u=i/(a.count/2-1), wave=Math.sin(u*6-t+this.phase), swing=Math.cos(u*4.2-t*.63+this.phase);
      const x=this.x+u*u*(.13*swing-turn*.36)+this.x*u*.7;
      const y=this.y-u*(.59/(speed+.75))+.08*wave*u;
      const z=this.z+this.length*u*(.81+.12*speed);
      const width=this.width*(1-u*.82);
      a.setXYZ(i*2,x-width,y-.03*wave*u,z);
      a.setXYZ(i*2+1,x+width,y+.03*wave*u,z);
    }
    a.needsUpdate=true;this.mesh.geometry.computeVertexNormals();
  }
}
