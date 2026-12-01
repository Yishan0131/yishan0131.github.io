import * as THREE from 'three';
import { eastPoint, birdSound } from '../world/sea-course.js';
import { FlightScenes } from '../player/flight-scenes.js';
const $=id=>document.getElementById(id);
const clamp=THREE.MathUtils.clamp;
const legs=[
 ['维卡尔花坡','沿花带御剑，穿过风卷花环可免费提速。长按 S 向后翻一圈。',85],
 ['大西洋潮线','压低剑尖至离海五米以内，切出双股水痕。',65],
 ['Drangarnir · 海拱','对准岩洞的亮处穿过。Shift 冲刺，空格减速。',15],
 ['Tindhólmur · 五峰','向五座尖峰的草坡转弯，沿岛缘掠过。',83],
 ['海鸟湾','循北侧海鸟转入海峡。金色微光能补满剑息。',78],
 ['Múlafossur · 海崖瀑布','向瀑布下半段收近，穿过水雾。',23]
];
const fmt=s=>Math.floor(s/60)+' 分 '+String(Math.floor(s%60)).padStart(2,'0')+' 秒';
function read(key){
  try{
    const value=JSON.parse(localStorage.getItem('vagar.'+key));
    return value&&typeof value==='object'&&!Array.isArray(value)?value:{};
  }catch{return {};}
}
function save(key,obj){try{localStorage.setItem('vagar.'+key,JSON.stringify(obj));}catch{}}
export class Voyage {
  constructor(g){
    this.g=g;this.phase=0;this.elapsed=0;this.screen='home';this.mode='voyage';this.timer=0;this.hudTime=0;this.homeTime=0;
    this.auto=false;this.best=read('record');this.pref=read('options');this.stack=[];
    this.target=new THREE.Vector3();this.projected=new THREE.Vector3();this.prev=new THREE.Vector3();this.startSide=0;
    this.music=new Audio('./assets/race_the_sun.ogg');this.music.loop=true;this.music.volume=.29;
    this.pilot={turn:0,pitch:0,boost:false,brake:false};this.route=g.terrain.meta.route.map(v=>new THREE.Vector3().fromArray(v));
    this.scenes=new FlightScenes(g,this.route[0]);
    const fall=g.river.fall;
    this.route[5].copy(fall.base).lerp(fall.top,.42);
    const axis=new THREE.Vector3().subVectors(fall.base,fall.top);axis.y=0;axis.normalize();
    this.route[5].addScaledVector(axis,5);
    this.route[1].set(261,2,916);
    this.archApproach=new THREE.Vector3(131,20,944);this.archAligned=false;
    this.inlets={3:eastPoint.map(v=>new THREE.Vector3(...v)),4:birdSound.map(v=>new THREE.Vector3(...v))};
    for(const phase of [3,4])this.route[phase].copy(this.inlets[phase].at(-1));
    this.pass=0;this.impactCooldown=0;
    const shoulder=new THREE.Vector3(-599,0,-966),trough=new THREE.Vector3(-811,3.2,-1155);
    shoulder.y=Math.max(g.terrain.heightAt(shoulder.x,shoulder.z),0)+7;
    this.coastLine=[shoulder,trough,this.route[5]];
    this.coastNames=['海肩 · 循崖抬剑','浪谷 · 顺风俯冲','Múlafossur · 海崖瀑布'];
    this.coastPart=0;this.skimTime=0;
    this.start=()=>this.launch('voyage');
    $('launch').onclick=this.start;$('roam').onclick=()=>this.launch('free');
    $('again').onclick=this.start;$('retry').onclick=()=>this.launch(this.mode);
    $('resume').onclick=()=>this.resume();$('stay').onclick=()=>{this.mode='free';this.auto=false;this.resume();};
    const desktop=Boolean(window.isles);
    if(!desktop){
      $('quit').textContent='返回作品页';$('photo-key').textContent='K';
      const credits=document.createElement('a');credits.href='./legal/CREDITS.txt';
      credits.target='_blank';credits.rel='noopener';credits.textContent='完整署名与许可';
      $('legal-note').replaceChildren(credits);
      document.addEventListener('fullscreenchange',()=>this.options());
    }
    $('quit').onclick=()=>desktop?window.isles.close():location.assign('../../#works');
    document.querySelectorAll('[data-open]').forEach(b=>b.onclick=()=>{this.stack.push(this.screen);this.show(b.dataset.open);});
    document.querySelectorAll('[data-back]').forEach(b=>b.onclick=()=>this.back());
    document.querySelectorAll('[data-home]').forEach(b=>b.onclick=()=>this.returnToTitle());
    $('volume').onclick=()=>{this.pref.mute=!this.pref.mute;this.options();};
    $('gentle').onclick=()=>{this.pref.gentle=!this.pref.gentle;this.options();};
    $('full').onclick=async()=>{
      if(desktop){
        this.pref.full=!this.pref.full;window.isles.fullscreen(this.pref.full);this.options();
      }else{
        try{
          if(document.fullscreenElement)await document.exitFullscreen();
          else await document.documentElement.requestFullscreen();
        }catch{this.toast('当前窗口无法全屏');}
      }
    };
    window.addEventListener('keydown',e=>this.menuKey(e),true);
    window.addEventListener('blur',()=>{if(!this.screen&&g.state==='play')this.pause();});
    this.options();if(this.pref.full)window.isles?.fullscreen(true);
    this.title();
  }
  options(){
    this.g.chase.gentle=this.pref.gentle===true;
    this.g.pipeline.params.blur=this.pref.gentle?.32:.72;
    this.music.muted=this.pref.mute===true;
    if(this.g.sound.muted!==this.music.muted)this.g.sound.toggleMute();
    $('gentle').textContent='镜头动态　'+(this.pref.gentle?'柔和':'标准');
    $('volume').textContent='声音　'+(this.pref.mute?'关闭':'开启');
    $('full').textContent='全屏　'+((window.isles?this.pref.full:document.fullscreenElement)?'开启':'关闭');save('options',this.pref);
  }
  show(name){
    this.screen=name;const panel=$('panel');panel.hidden=!name;panel.inert=false;panel.style.opacity='';
    $('hud').hidden=!!name;
    if(name){$('place').classList.remove('show');$('toast').classList.remove('show');}
    document.querySelectorAll('.sheet').forEach(el=>el.hidden=el.id!==name);
    this.g.input.enabled=!name;
    if(name){document.exitPointerLock?.();document.querySelector('#'+name+' nav button')?.focus({preventScroll:true});}
  }
  menuKey(e){
    if(!this.g.ready)return;
    if(e.repeat){if(['Enter','NumpadEnter','Space'].includes(e.code)&&this.screen)e.preventDefault();return;}
    if(e.code==='F12'&&window.isles){e.preventDefault();window.isles.photograph().then(()=>this.toast('旅途照片已保存'));return;}
    if(e.code==='KeyK'&&!window.isles&&!this.screen&&this.g.state==='play'){
      e.preventDefault();this.g.renderOnce();
      $('view').toBlob(blob=>{
        if(!blob)return;
        const url=URL.createObjectURL(blob),a=document.createElement('a');
        a.href=url;a.download='御风而行-'+Date.now()+'.jpg';a.click();
        setTimeout(()=>URL.revokeObjectURL(url),30000);
      },'image/jpeg',.92);return;
    }
    if(e.code==='Enter'&&document.activeElement?.tagName==='A')return;
    if(this.g.state==='entering'||this.g.state==='leaving'){
      if(['Escape','Enter','NumpadEnter','Space','Tab','ArrowUp','ArrowDown'].includes(e.code))e.preventDefault();
      return;
    }
    if(e.code==='Escape'){
      e.preventDefault();e.stopImmediatePropagation();
      if(!this.screen)this.pause();else if(this.screen==='pause')this.resume();else if(['settings','credits'].includes(this.screen))this.back();
      return;
    }
    if(!this.screen)return;
    if(e.code==='Enter'||e.code==='NumpadEnter'){
      e.preventDefault();e.stopImmediatePropagation();
      const sheet=$(this.screen),active=document.activeElement;
      (sheet.contains(active)&&active.tagName==='BUTTON'?active:sheet.querySelector('nav button'))?.click();return;
    }
    if(['ArrowUp','ArrowDown'].includes(e.code)){
      e.preventDefault();e.stopImmediatePropagation();
      const bs=Array.from(document.querySelectorAll('#'+this.screen+' nav button')),i=bs.indexOf(document.activeElement);
      bs[(i+(e.code==='ArrowUp'?-1:1)+bs.length)%bs.length]?.focus();
    }
  }
  back(){this.show(this.stack.pop()||'home');}
  pose(p,to,agl){
    const g=this.g,heading=Math.atan2(to.x-p.x,p.z-to.z)*180/Math.PI;
    g.flight.place(p.x,p.z,agl,heading);g.chase.orbit=0;g.chase.orbitPitch=0;g.chase.snap();
    g.vortex.reset();g.wake.reset();g.fx.flakes.count=0;g.fx.sprites.count=0;
    for(const ribbon of g.fx.ribbons)ribbon.reset();g.pipeline.hasPrev=false;
  }
  title(){
    const g=this.g;g.state='title';this.stack=[];this.auto=false;this.homeTime=0;
    this.pose(this.scenes.start,this.route[0],2.6);g.rider.group.visible=false;g.fx.group.visible=false;
    g.strip.reset();this.scenes.meadow();this.show('home');this.music.pause();g.sound.ctx?.suspend();
  }
  launch(mode){
    const g=this.g;this.coastPart=0;this.skimTime=0;this.taughtDash=false;this.taughtSpark=false;this.mode=mode;this.phase=0;this.elapsed=0;this.top=0;this.auto=false;this.departure=0;this.endTime=0;
    const fromTitle=g.state==='title';
    this.pass=0;this.archAligned=false;this.impactCooldown=0;g.chase.mode=0;this.pose(this.scenes.start,this.route[0],2.6);
    g.rider.group.visible=true;g.fx.group.visible=true;
    g.flight.power.reset();g.seeds.reset();g.rings.reset();g.strip.reset();this.music.currentTime=0;
    if(fromTitle){
      this.scenes.enter();this.cinematic('entering');
      this.music.volume=0;this.startAudio();
    }else{this.resume();this.departureNotice();}
  }
  departureNotice(){
    this.announce(this.mode==='free'?'瓦加尔 · 自由御剑':legs[0][0]);
    this.toast('W / S 俯冲与爬升　·　A / D 转向　·　Shift 冲刺');
  }
  cinematic(state){
    const g=this.g;g.state=state;this.stack=[];this.auto=false;this.screen='';
    const panel=$('panel');this.panelOpacity=Number(getComputedStyle(panel).opacity);
    panel.getAnimations().forEach(a=>a.cancel());panel.style.opacity=String(this.panelOpacity);
    panel.inert=true;$('hud').hidden=true;document.activeElement?.blur();document.exitPointerLock?.();
    $('toast').classList.remove('show');$('place').classList.remove('show');
    this.resetInput();g.input.enabled=false;
  }
  returnToTitle(){
    if(!['paused','finish'].includes(this.g.state))return;
    this.scenes.depart();this.cinematic('leaving');this.startAudio();
  }
  transition(dt){
    const g=this.g,s=this.scenes,enter=g.state==='entering';
    if(!$('panel').hidden){
      const fade=THREE.MathUtils.smoothstep(s.time,0,.38);
      $('panel').style.opacity=String(this.panelOpacity*(1-fade));if(fade===1)$('panel').hidden=true;
    }
    this.music.volume=enter ? .29*THREE.MathUtils.smoothstep(s.time,0,1.6) :
      THREE.MathUtils.damp(this.music.volume,0,1.1,dt);
    if(!enter&&g.sound.ctx){
      g.sound.master.gain.setTargetAtTime(this.pref.mute?0:.82*(1-THREE.MathUtils.smoothstep(s.time,.8,3.4)),g.sound.ctx.currentTime,.12);
    }
    if(enter&&s.arrived){
      g.state='play';g.input.pressed.clear();this.show('');this.departureNotice();
    }
  }
  afterRender(){
    if(this.g.state!=='leaving'||!this.scenes.departed)return;
    const layer=$('dissolve'),view=$('view');
    layer.width=view.width;layer.height=view.height;
    layer.getContext('2d',{alpha:false}).drawImage(view,0,0);
    layer.getAnimations().forEach(anim=>anim.cancel());layer.hidden=false;
    this.title();
    layer.animate([{opacity:1},{opacity:0}],{duration:850,easing:'ease-in-out',fill:'forwards'}).onfinish=()=>{layer.hidden=true;};
    $('panel').animate([{opacity:0},{opacity:1}],{duration:900,easing:'ease-in-out'});
  }
  resetInput(){
    const i=this.g.input;i.keys.clear();i.pressed.clear();i.stickX=0;i.stickY=0;i.mouseBoost=false;i.mouseBrake=false;
  }
  resume(){
    const g=this.g;g.state='play';this.stack=[];this.resetInput();this.show('');this.startAudio();
  }
  startAudio(){
    const g=this.g;g.sound.start();g.sound.ctx?.resume();this.options();
    if(g.sound.ctx)g.sound.master.gain.setTargetAtTime(this.pref.mute?0:.82,g.sound.ctx.currentTime,.08);
    this.music.play().catch(()=>{});
  }
  pause(){if(this.screen||this.g.state!=='play')return;this.g.state='paused';this.show('pause');this.music.pause();this.g.sound.ctx?.suspend();}
  toast(s){$('toast').textContent=s;$('toast').classList.add('show');this.timer=3.5;}
  announce(s){$('place').textContent=s;$('place').classList.add('show');this.placeTime=2;}
  waypoint(){
    if(this.inlets[this.phase])return this.inlets[this.phase][this.pass];
    return this.phase===5?this.coastLine[this.coastPart]:this.route[this.phase];
  }
  ctl(dt){
    const g=this.g,f=g.flight,i=g.input;
    if(g.state!=='play'){this.homeTime+=dt;this.pilot.turn=0;this.pilot.pitch=0;this.pilot.boost=false;this.pilot.brake=false;return this.pilot;}
    if(this.mode==='voyage'&&i.take('KeyF')){this.auto=!this.auto;i.stickX=i.stickY=0;this.toast(this.auto?'自动引航已接手　·　转向或俯仰可接管':'已切回手动御剑');}
    if(i.take('KeyC')){g.chase.next();this.toast(['追剑镜头','低位镜头','远景镜头'][g.chase.mode]);}
    if(i.take('KeyI')){i.invert=!i.invert;this.toast(i.invert?'俯仰已反转':'俯仰已复原');}
    if(i.take('KeyP'))$('hud').classList.toggle('quiet');
    if(i.take('KeyM')){this.pref.mute=!this.pref.mute;this.options();}
    if(this.auto&&(Math.abs(i.turn)>.16||Math.abs(i.pitch)>.16)){this.auto=false;this.toast('手动御剑');}
    if(this.endTime>0)return {turn:0,pitch:.16,boost:false,brake:true};
    if(!this.auto)return i;
    if(this.phase===2&&(f.pos.distanceTo(this.archApproach)<41||f.pos.x<86))this.archAligned=true;
    const p=this.phase===2&&!this.archAligned?this.archApproach:this.waypoint();
    const dx=p.x-f.pos.x,dz=p.z-f.pos.z,d=Math.hypot(dx,dz);
    const err=Math.atan2(dx,-dz)-f.yaw,turn=Math.atan2(Math.sin(err),Math.cos(err));
    const look=Math.min(d,Math.max(36,f.speed*1.65)),u=look/Math.max(d,1);
    let y=f.pos.y+(p.y-f.pos.y)*u;
    const surf=f.surfaceAt(f.pos.x+dx*u,f.pos.z+dz*u,g.time);
    if(this.phase===0)y=surf+2;
    if((this.phase===1&&d<220)||(this.phase===5&&this.coastPart===1&&d<165))y=surf+1.7;
    y=Math.max(y,surf+(this.phase===0||this.phase===1?1.6:2.7));
    const angle=clamp(Math.atan2(y-f.pos.y,Math.max(look,1)),-.94,.80);
    this.pilot.turn=clamp(turn*2.2,-1,1);this.pilot.pitch=clamp((angle-f.pitch)*2.8,-1,1);
    this.pilot.boost=i.boost;this.pilot.brake=i.brake||Math.abs(turn)>1.0;return this.pilot;
  }
  after(dt){
    const g=this.g,f=g.flight,p=f.pos;
    if(this.timer>0&&(this.timer-=dt)<=0)$('toast').classList.remove('show');
    if(this.placeTime>0&&(this.placeTime-=dt)<=0)$('place').classList.remove('show');
    if(g.state==='entering'||g.state==='leaving'){this.transition(dt);return;}
    if(g.state!=='play')return;
    const musicLevel=this.endTime>0 ? .38 : (f.boosting>.45 ? .25 : .33);
    this.music.volume=THREE.MathUtils.damp(this.music.volume,musicLevel,1.9,dt);
    this.elapsed+=dt;this.top=Math.max(this.top,f.speed*3.6);
    this.impactCooldown=Math.max(0,this.impactCooldown-dt);
    if(f.bump>.88&&this.impactCooldown===0&&this.endTime===0){
      this.impactCooldown=5;this.toast('擦过岩壁　·　收剑减速');
    }
    if(f.dashed&&!this.taughtDash){this.taughtDash=true;this.toast('冲刺耗一格剑息　·　每五秒回复一格');}
    if(!this.taughtSpark){
      const mote=g.seeds.nearest(p);
      if(mote&&mote.dist<110&&Math.abs(mote.seed.y-p.y)<32){
        this.taughtSpark=true;this.toast('靠近金色流光　·　补满三格剑息');
      }
    }
    if(this.mode==='voyage'){
      const t=this.route[this.phase],dist=p.distanceTo(t),radius=legs[this.phase][2];
      let crossed=dist<radius;
      const passage=this.inlets[this.phase];
      if(passage&&this.pass<passage.length-1){
        const a=passage[this.pass],b=passage[this.pass+1];
        const along=(p.x-a.x)*(b.x-a.x)+(p.z-a.z)*(b.z-a.z);
        if(p.distanceTo(a)<67||along>0)this.pass++;
      }
      if(this.phase===0)crossed=Math.hypot(p.x-t.x,p.z-t.z)<radius&&f.agl<14;
      if(this.phase===1){
        // The skim is an action in the sound. A player heading directly for the visible arch can complete it.
        const from=this.route[1],to=this.route[2],dx=to.x-from.x,dz=to.z-from.z;
        const u=clamp(((p.x-from.x)*dx+(p.z-from.z)*dz)/(dx*dx+dz*dz),0,1);
        const inSound=Math.hypot(p.x-from.x-u*dx,p.z-from.z-u*dz)<280;
        this.skimTime=inSound&&f.overWater&&f.agl<5?this.skimTime+dt:0;
        crossed=this.skimTime>.48;
      }
      if(this.phase===5&&this.coastPart<2){
        const active=this.coastLine[this.coastPart],next=this.coastLine[this.coastPart+1];
        const along=(p.x-active.x)*(next.x-active.x)+(p.z-active.z)*(next.z-active.z);
        if(p.distanceTo(active)<73||along>0){
          this.coastPart++;this.announce(this.coastNames[this.coastPart]);
        }
      }
      if(this.phase===2){
        const arch=g.land.arch,cur=arch.worldToLocal(this.target.copy(p)),side=cur.z;
        crossed=this.startSide*side<=0&&Math.abs(cur.x)<32&&cur.y>1&&cur.y<40&&dist<46;
        this.startSide=side;
      }
      if(this.endTime>0){
        this.endTime+=dt;
        const t=clamp(this.endTime/3.4,0,1),k=t*t*(3-2*t);
        const camera=g.camera;
        camera.position.lerpVectors(this.endEye,this.scenes.fallsEye,k);camera.up.set(0,1,0);
        camera.lookAt(this.scenes.fallsFocus);
        camera.quaternion.slerp(this.endFacing,1-k);camera.updateMatrixWorld();
        if(this.endTime>3.7)this.finish();
      } else if(crossed){
        this.departure=this.elapsed;
        if(this.phase===5){this.scenes.approachFalls(g.river.fall);this.endEye=g.camera.position.clone();this.endFacing=g.camera.quaternion.clone();this.endTime=.001;this.auto=false;this.endScore=this.elapsed;g.chase.mode=2;this.announce('Múlafossur');g.sound.chime(4);}
        else{this.phase++;this.pass=0;this.startSide=g.land.arch.worldToLocal(this.target.copy(p)).z;this.announce(legs[this.phase][0]);g.sound.chime(this.phase%3);}
      }
    }
    this.hudTime+=dt;if(this.hudTime<.055)return;this.hudTime=0;
    $('chapter').textContent=this.mode==='free'?'自 由 御 剑':'海 岬 巡 游　'+(this.phase+1)+' / 6';
    $('location').textContent=this.mode==='free'?'瓦加尔海岸':this.phase===5?this.coastNames[this.coastPart]:legs[this.phase][0];
    $('pilot').textContent=this.mode==='free'?'自由飞行':this.auto?'自动引航 · 转向可接管':'手动御剑 · F 引航';
    $('speed').textContent=Math.round(f.speed*3.6);$('alt').textContent=(f.overWater?'离海面 ':'离地面 ')+Math.max(0,Math.round(f.agl))+' m';
    [...$('pips').children].forEach((el,j)=>el.classList.toggle('empty',j>=f.power.charges));
    $('restore').style.width=(f.power.charges===3?0:f.power.elapsed/5*100)+'%';
    $('hint').textContent=this.mode==='voyage'&&this.elapsed-this.departure<12?(this.phase===5&&this.coastPart<2?'循海肩抬剑，越过草尖后向浪谷俯冲。':legs[this.phase][1]):'';
    if(this.mode==='voyage'&&this.phase===1&&!f.overWater)$('hint').textContent='顺着花坡飞出崖缘，见到海水再压剑。';
    $('marker').hidden=this.mode==='free'||this.endTime>0;
    if(!$('marker').hidden){
      const t=this.waypoint(),d=p.distanceTo(t),dy=t.y-p.y,screen=this.projected.copy(t).project(g.camera);
      const rel=Math.atan2(t.x-p.x,p.z-t.z)-f.yaw,bearing=Math.atan2(Math.sin(rel),Math.cos(rel));
      const behind=Math.abs(bearing)>Math.PI*.51;
      const x=behind?(bearing>0?.78:-.78):clamp(screen.x,-.78,.78),y=behind?0:clamp(screen.y,-.65,.67);
      $('marker').style.left=(50+x*50)+'%';$('marker').style.top=(50-y*50)+'%';
      $('range').textContent=(behind?(bearing>0?'右转　':'左转　'):'')+Math.round(d)+' m'+(Math.abs(dy)>12?(dy>0?'　目标高 ':'　目标低 ')+Math.round(Math.abs(dy))+' m':'');
    }
  }
  finish(){
    this.g.state='finish';this.endTime=0;this.g.chase.orbit=0;this.g.chase.orbitPitch=0;
    const elapsed=this.endScore,prior=this.best.time;
    if(!Number.isFinite(prior)||prior<=0||elapsed<prior)this.best.time=elapsed;
    this.best.top=Math.max(Number(this.best.top)||0,this.top);save('record',this.best);
    $('score').textContent=fmt(elapsed)+'　·　峰值 '+Math.round(this.top)+' km/h　·　拾光 '+this.g.seeds.count+'/3';
    $('best').textContent='航路最佳　'+fmt(this.best.time);this.show('finish');
  }
}
