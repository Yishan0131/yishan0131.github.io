// Petalwake — boot, frame loop, game state, debug hooks.
import * as THREE from 'three';
import { U, World, applyEnv } from './core/ctx.js';
import { Pipeline } from './core/pipeline.js';
import { Terrain, makeNoiseTexture } from './world/terrain.js';
import { Sky } from './world/sky.js';
import { Water } from './world/water.js';
import { CloudBaker } from './world/clouds.js';
import { Meadow } from './world/meadow.js';
import { Input } from './player/input.js';
import { Flight, SPEEDS } from './player/flight.js';
import { Rider } from './player/rider.js';
import { ChaseCamera } from './player/camera.js';
import { Wake } from './fx/wake.js';
import { VortexWake } from './fx/vortex.js';
import { Strip } from './fx/strip.js';
import { WindFX } from './fx/windfx.js';
import { WindRings } from './world/wind-rings.js';
import { Seeds } from './world/seeds.js';
import { River } from './world/river.js';
import { Props } from './world/props.js';
import { Vagar } from './world/vagar.js';
import { Sightline } from './player/sightline.js';
import { Voyage } from './ui/voyage.js';
import { Sound } from './audio/audio.js';

const $ = (id) => document.getElementById(id);
const canvas = $('view');
const params = new URLSearchParams(location.search);

let renderer;
try {
  renderer = new THREE.WebGLRenderer({
    canvas, antialias: false, alpha: false, depth: false, stencil: false,
    powerPreference: 'high-performance', reversedDepthBuffer: true,
  });
} catch(error) {
  $('loadStatus').textContent='无法启动 3D 画面。请使用支持 WebGL 2 的浏览器，并开启图形加速。';
  $('load-back').hidden=Boolean(window.isles);
  throw error;
}
renderer.autoClear = true;
renderer.setClearColor(0x000000, 1);
renderer.toneMapping = THREE.NoToneMapping;
renderer.info.autoReset = false;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFShadowMap;

const camera = new THREE.PerspectiveCamera(64, 1, 0.3, 60000);
const world = new THREE.Scene();
const pipeline = new Pipeline(renderer);
// without a reversed depth buffer (no EXT_clip_control) pull the planes in to keep distant water stable
if (!pipeline.reversed) { camera.near = 1.2; camera.far = 40000; camera.updateProjectionMatrix(); }
const game = {
  renderer, camera, world, pipeline, U, World,
  time: 0, paused: false, ready: false, state: 'title', fov: 64,
};
if(params.has('measure'))window.vagarTest=game;

const maxDpr = 1;
function applyFov() {
  // hold the horizontal field of view on very wide screens instead of letting it balloon
  const baseV = game.fov, hLimit = 122;
  const hFov = 2 * Math.atan(Math.tan((baseV * Math.PI) / 360) * camera.aspect) * 180 / Math.PI;
  camera.fov = hFov > hLimit ? 2 * Math.atan(Math.tan((hLimit * Math.PI) / 360) / camera.aspect) * 180 / Math.PI : baseV;
  camera.updateProjectionMatrix();
}
function resize() {
  const w = window.innerWidth, h = window.innerHeight;
  if (!w || !h) return;
  const dpr = Math.min(window.devicePixelRatio || 1, maxDpr);
  renderer.setPixelRatio(dpr);
  renderer.setSize(w, h, false);
  pipeline.setSize(w, h, dpr);
  camera.aspect = w / h;
  applyFov();
}
game.resize = resize;
window.addEventListener('resize', resize);

function setLoad(frac, msg) {
  $('loadFill').style.width = `${Math.round(frac * 100)}%`;
  if (msg) $('loadStatus').textContent = msg;
}
const tick = () => new Promise((r) => setTimeout(r, 0));

// ---------------------------------------------------------------------------------- boot
async function boot() {

  applyEnv('afternoon');
  const noise = makeNoiseTexture();
  U.uNoiseTex.value = noise.texture;
  game.noise = noise;
  const blank = new THREE.DataTexture(new Uint8Array([0, 0, 0, 0]), 1, 1);
  blank.needsUpdate = true;
  U.uWakeTex.value = blank;
  U.uStripTex.value = blank;
  U.uShadowTex.value = blank;

  setLoad(0.08, '铺开玄武岩海岸…');
  const riderLoad = Rider.load(renderer);
  const propsLoad = Props.load();
  const terrain = (game.terrain = await Terrain.load(renderer));
  terrain.mainView.mesh.renderOrder = 500;
  world.add(terrain.mainView.mesh);
  await tick();

  setLoad(0.4, '播种花坡…');
  const meadow = (game.meadow = new Meadow(terrain, 'medium'));
  world.add(meadow.group);

  const sky = (game.sky = new Sky());
  world.add(sky.mesh);
  const clouds = (game.clouds = new CloudBaker(renderer,2048,512));
  clouds.begin();
  while (!clouds.done) {
    setLoad(0.45 + 0.4 * clouds.step(2), '绘制北海云层…');
    await tick();
  }
  sky.cloudTex.value = clouds.texture;
  sky.cloudOn.value = 1;

  const water = (game.water = new Water(sky));
  water.setupReflection(renderer, terrain);
  world.add(water.mesh);
  const river = (game.river = new River(terrain, terrain.meta, sky));
  world.add(river.group);
  water.material.uniforms.uFallBase.value.set(river.fall.base.x, river.fall.base.z, river.fall.hw * 1.6);

  game.land=await Vagar.load(game);
  const props = (game.props = await propsLoad);
  world.add(props.group);
  if (props.overlay) pipeline.overlay.add(props.overlay);

  setLoad(0.9, '整装御剑…');
  const rider = (game.rider = await riderLoad);
  pipeline.overlay.add(rider.group, rider.lights);
  pipeline.overlay.environment = sky.bakeEnvironment(renderer);
  const vortex = (game.vortex = new VortexWake(terrain));
  vortex.river = river;
  game.wake = new Wake(renderer, vortex);
  game.strip = new Strip(renderer, vortex);
  const fx = (game.fx = new WindFX(terrain, noise, pipeline.uDepth));
  fx.vortex = vortex;
  fx.strip = game.strip;
  pipeline.overlay.add(fx.group);
  const seeds = (game.seeds = new Seeds(terrain, terrain.meta));
  pipeline.overlay.add(seeds.group);
  game.rings = new WindRings(terrain);
  world.add(game.rings.group);

  game.sound = new Sound();
  game.land.sound=game.sound;

  game.input = new Input(canvas);
  const flight = (game.flight = new Flight(terrain));
  flight.river = river;
  flight.props = props;
  fx.river = river;
  game.chase = new ChaseCamera(camera, flight);
  game.chase.sightline=new Sightline(terrain,game.land);
  pipeline.scale=.85;resize();
  $('loading').hidden=true;$('startnav').hidden=false;
  game.voyage=new Voyage(game);game.ready=true;
  requestAnimationFrame(frame);
}

// ---------------------------------------------------------------------------------- loop
let last = 0, firstLandscape = true;
// Adaptive resolution: if the machine cannot hold the frame rate, render fewer pixels rather than
// drop frames; climb back when there is headroom. Steps are coarse and rare (each one reallocates).
const SCALES = [1, 0.85, 0.72, 0.6, 0.5];
const auto = { i: 1, acc: 0, n: 0, hold: 0, good: 0, on: !params.has('noscale') && !params.has('debug') };
function autoScale(rawDt) {
  if (!auto.on || rawDt > 0.25) return;          // ignore hitches (tab switches, loading)
  auto.acc += rawDt; auto.n++;
  if (auto.acc < 1.5) return;
  const avg = auto.acc / auto.n;
  auto.acc = 0; auto.n = 0;
  if (auto.hold > 0) { auto.hold--; return; }
  let next = auto.i;
  if (avg > 1 / 54 && auto.i < SCALES.length - 1) next++;
  else if (avg < 1 / 58 && auto.i > 0 && auto.good++ > 4) next--;
  if (avg >= 1 / 58) auto.good = 0;
  if (next !== auto.i) {
    auto.i = next; auto.hold = 2; auto.good = 0;
    pipeline.scale = SCALES[next];
    resize();
  }
}
game.auto = auto;
let serial=0, lines=[];
function frame(now) {
  requestAnimationFrame(frame);
  const raw=last?(now-last)/1000:1/60;last=now;
  const g=game;
  if(g.state==='paused'||g.state==='finish')return;
  autoScale(raw);
  const elapsed=Math.min(raw,.20);
  if(g.state!=='title') {
    const state=g.state;
    const n=Math.max(1,Math.ceil(elapsed/.04));
    for(let k=0;k<n&&g.state===state;k++)step(elapsed/n);
  } else step(Math.min(elapsed,.05));
  render(Math.min(elapsed,.05));
  g.voyage.afterRender();
  if(firstLandscape){firstLandscape=false;const art=$('loading-art');art.animate([{opacity:1},{opacity:0}],{duration:420,fill:'forwards'}).onfinish=()=>art.remove();}
  if(params.has('measure')){
    const f=g.flight;
    lines.push([++serial,Math.round(raw*1e6),g.voyage.phase,g.state,f.speed.toFixed(2),f.agl.toFixed(1),Number(f.overWater),g.meadow.stats.flowers].join(','));
    if(lines.length>=48||g.state==='finish'){window.isles?.frames(lines.join('\n')+'\n');lines=[];}
  }
}

const _bl = new THREE.Vector3(), _br = new THREE.Vector3();
const _sp = [0, 0, 0, 0];
function advance(dt, ctl) {
  const t = game.time;
  const { flight, rider, chase, terrain, wake, fx, vortex } = game;
  game.voyage.prev.copy(flight.pos);
  const state=game.state,scenes=game.voyage.scenes;
  if(state==='title'){
    scenes.meadow();
    game.land.update(t,dt,flight);
    U.uRider.value.set(0,-10000,0,0);U.uWake.value.x=1e8;
    pipeline.params.speed=0;return;
  }
  if(state==='entering'||state==='leaving'){
    scenes.move(dt,state);
  }else if(game.voyage.endTime>0){
    scenes.flyPastFalls(game.voyage.endTime+dt);
  }else if(state==='play'){
    flight.update(dt, ctl, t);game.land.avoid(game.voyage.prev,flight);
    if(flight.dashed)game.sound.dash();
  }
  const ring=game.rings.update(dt,t,game.voyage.prev,flight.pos,game.state==='play' && !game.voyage.endTime);
  if(ring){
    flight.accelerate();
    game.sound.dash();
    game.voyage.toast(ring.type==='flower'?'穿过花环　·　借风提速':'穿过海风环　·　借风提速');
  }
  game.land.update(t,dt,flight);
  rider.update(dt, t, flight, terrain);
  if (flight.touchdown > 0) fx.slam(flight, flight.touchdown, rider.sunVis);
  // the wake: step the vortex simulation, then let it blow over the ground field
  vortex.update(dt, flight, t, fx.env.wind);
  wake.update(dt, flight);
  game.strip.update(dt);
  if (!game.freeCam && state!=='leaving') {
    chase.update(dt, t, (x, z) => flight.surfaceAt(x, z, t));
    game.fov = chase.fovOut;
  }
  if(state==='entering'||state==='leaving')scenes.compose(dt,state);
  fx.update(dt, t, flight, camera, rider.sunVis, pipeline.size, pipeline.reversed);
  // trails off the two edges of the bristle head
  rider.group.updateMatrixWorld(true);
  _bl.set(-0.15, .01, 1.1).applyMatrix4(rider.group.matrixWorld);
  _br.set(.15, .01, 1.1).applyMatrix4(rider.group.matrixWorld);
  const trail = THREE.MathUtils.clamp((flight.speed - 34) / 26, 0, 1) * 0.42 + flight.boosting * 0.5;
  fx.updateRibbons(dt, _bl, _br, camera.position, trail);
  game.river.update(dt, fx.sprites, camera.position, fx.sunTint(rider.sunVis));
  // wind seeds
  const got = game.state==='play' && game.seeds.update(dt, flight.pos,game.voyage.prev);
  if(got){
    game.sound.chime(3);flight.power.fill();terrain.splatAt(got.x,got.z,_sp);
    fx.burst(got.x,got.y,got.z,90,_sp[1],.4+.6*rider.sunVis,9);
    game.voyage.toast('拾得流光 · 三格剑息已满');
  }
  U.uRider.value.set(flight.pos.x, flight.pos.y, flight.pos.z, flight.speed);
  U.uRiderVel.value.copy(flight.vel);
  const opticalSpeed=state==='leaving'?Math.exp(-scenes.time*2):1;
  pipeline.params.speed = opticalSpeed*THREE.MathUtils.clamp((flight.speed - 30) / 45, 0, 1);
  game.onStep?.(dt);
}

function step(dt) {
  game.time += dt;
  U.uTime.value = game.time;
  game.input.update(dt);
  advance(dt,game.voyage.ctl(dt));
  applyFov();
  const f = game.flight;
  game.sound.update(dt, { speed: f.speed, boosting: f.boosting, contact: game.fx.contact, surface: game.fx.surface, roll: f.roll, shore: Math.max(shoreNear(dt), (game.river.near || 0) * 1.6), agl: f.agl * (game.river.near > 0.2 ? 0.2 : 1) });
  game.voyage.after(dt);
}

function render(dt) {
  // a window with no size yet (hidden, minimised) has no render targets: wait for one
  if (!pipeline.sceneRT) { resize(); if (!pipeline.sceneRT) return; }
  camera.updateMatrixWorld();
  U.uCamPos.value.copy(camera.position);
  if(game.rider.group.visible)game.rider.renderShadow(pipeline.reversed);
  else U.uShadowOn.value=0;
  game.water.renderReflection(camera, pipeline.size);
  game.terrain.select(game.terrain.mainView, camera);
  game.meadow.update(camera);
  game.water.update(camera);
  renderer.info.reset();
  pipeline.render(world, camera, dt);
  game.stats = { calls: renderer.info.render.calls, tris: renderer.info.render.triangles, nodes: game.terrain.mainView.count, ...game.meadow.stats, flakes: game.fx.flakes.count, sprites: game.fx.sprites.count };
}
game.step = step;
game.renderOnce = (dt = 1 / 60) => render(dt);

let shoreK=0,shoreAcc=0;
/** 0..1: how close the sea is (drives the surf sound). */
function shoreNear(dt) {
  shoreAcc += dt;
  if (shoreAcc > 0.4) {
    shoreAcc = 0;
    const p = game.flight.pos, T = game.terrain;
    let sea = T.heightAt(p.x, p.z) < 0.5 ? 1 : 0;
    for (let i = 0; i < 6 && !sea; i++) { const a = i * 1.047; if (T.heightAt(p.x + Math.cos(a) * 170, p.z + Math.sin(a) * 170) < 0) sea = 0.6; }
    shoreK += (sea - shoreK) * 0.25;
  }
  return shoreK;
}
boot().catch((e) => {
  console.error(e);
  $('loadStatus').textContent = `载入失败： ${e.message}`;
  $('load-back').hidden=Boolean(window.isles);
});
