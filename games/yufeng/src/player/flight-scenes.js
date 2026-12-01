import * as THREE from 'three';

const smooth = THREE.MathUtils.smoothstep;
const INTRO = 2.65;
const vec = () => new THREE.Vector3();

// Both shots share the live terrain, sword rig, and chase camera with manual flight.
export class FlightScenes {
  constructor(game, firstMarker) {
    this.game = game;
    const spawn = vec().fromArray(game.terrain.meta.spawn);
    this.start = spawn;
    this.heading = firstMarker.clone().sub(spawn).setY(0).normalize();
    this.right = vec().set(-this.heading.z, 0, this.heading.x);
    this.eye = spawn.clone().addScaledVector(this.heading, -58).addScaledVector(this.right, 2.9);
    this.eye.y = this.floor(this.eye) + 1.05;
    this.tmp = vec();
    const target = this.eye.clone().addScaledVector(this.heading, 17);
    target.y = this.floor(target) + 1.75;
    const cam = game.camera;
    cam.position.copy(this.eye);
    cam.lookAt(target);
    this.facing = cam.quaternion.clone();
    this.startVelocity = vec();
    this.levelFacing = new THREE.Quaternion();
    this.fallsEye = vec();
    this.fallsFocus = vec();
    this.fallsPath = new THREE.CubicBezierCurve3();
    this.forward = vec();
    this.outward = vec();
    this.velocity = vec();
    this.exitEye = vec();
    this.exitFacing = new THREE.Quaternion();
    this.retreat = vec();
    this.screenPos = vec();
  }

  floor(p) { return this.game.flight.surfaceAt(p.x, p.z, this.game.time); }

  meadow() {
    const g = this.game;
    g.camera.position.copy(this.eye);
    g.camera.quaternion.copy(this.facing);
    g.fov = 58;
  }

  enter() {
    this.time = 0;
    this.introPoint(0, this.game.flight.pos);
    this.velocity.copy(this.heading).multiplyScalar(33);
    this.orient(0);
    this.meadow();
    this.game.chase.snap();
  }

  introPoint(t, p) {
    const remaining = t - INTRO;
    p.copy(this.start).addScaledVector(this.heading, remaining * 33);
    const side = 1 - smooth(t, .65, INTRO);
    p.addScaledVector(this.right, -1.2 * side);
    p.y = this.floor(p) + 2.6 + .55 * side;
  }

  approachFalls(fall) {
    const f = this.game.flight, sea = fall.dir;
    this.fallsEye.set(fall.base.x + sea.x * 83 - sea.y * 36, fall.top.y + 18, fall.base.z + sea.y * 83 + sea.x * 36);
    this.fallsFocus.set(fall.top.x + sea.y * 12, fall.top.y * .62, fall.top.z - sea.x * 12);
    this.forward.subVectors(this.fallsFocus, this.fallsEye).normalize();
    this.outward.set(-this.forward.z, 0, this.forward.x).normalize();
    const path = this.fallsPath;
    path.v0.copy(f.pos);
    path.v1.copy(f.vel).clampLength(0, 25).multiplyScalar(.62).add(f.pos);
    // Bring the sword back through the mist on the sea side of the falls.
    // Frame the falls centre-left and the rider in the open right of the score screen.
    path.v3.copy(this.fallsEye).addScaledVector(this.forward, 28).addScaledVector(this.outward, 10);
    path.v2.copy(path.v3).addScaledVector(this.outward, -16);
    path.v2.y -= 3;
    this.fallsRoll = f.roll;
    this.fallsBoost = f.boosting;
    f.dashed = false;
    f.touchdown = 0;
  }

  flyPastFalls(seconds) {
    const f = this.game.flight, path = this.fallsPath, t = Math.min(1, seconds / 3.7);
    path.getPoint(t, f.pos);
    f.pos.y = Math.max(f.pos.y, this.floor(f.pos) + 1.3);
    // Derivative of the cubic in metres per second for a moving handoff at the score screen.
    this.velocity.subVectors(path.v1, path.v0).multiplyScalar((1-t)*(1-t));
    this.velocity.addScaledVector(this.tmp.subVectors(path.v2, path.v1), 2*(1-t)*t);
    this.velocity.addScaledVector(this.tmp.subVectors(path.v3, path.v2), t*t).multiplyScalar(3/3.7);
    this.orient(this.fallsRoll*(1-t) - .34*Math.sin(Math.PI*t));
    f.boosting = this.fallsBoost * Math.exp(-seconds * 3);
  }

  depart() {
    const g = this.game, f = g.flight, cam = g.camera;
    this.time = 0;
    this.outOfFrame = 0;
    this.exitEye.copy(cam.position);
    this.exitFacing.copy(cam.quaternion);
    this.exitFov = g.fov;
    this.startVelocity.copy(f.vel).clampLength(0, 60);
    this.velocity.copy(f.vel);
    this.forward.set(0, 0, -1).applyQuaternion(cam.quaternion);
    this.tmp.copy(this.forward);
    this.tmp.y = THREE.MathUtils.clamp(this.tmp.y, -.13, .33);
    this.tmp.normalize().add(cam.position);
    cam.lookAt(this.tmp);
    this.levelFacing.copy(cam.quaternion);
    cam.quaternion.copy(this.exitFacing);
    this.forward.setY(0).normalize();
    this.outward.set(1, 0, 0).applyQuaternion(cam.quaternion).setY(0).normalize();
    // Start along the current tangent, even when paused halfway through a loop.
    this.exitPitch = f.pitch;
    this.exitRoll = f.roll;
    this.exitYaw = f.yaw;
    this.retreat.copy(this.forward).multiplyScalar(-13).addScaledVector(this.outward, -4);
    this.retreat.y = 6.2;
    f.looping = false;
    f.dashed = false;
    f.touchdown = 0;
    f.bump = 0;
  }

  orient(bank) {
    const f = this.game.flight;
    f.speed = this.velocity.length();
    f.vel.copy(this.velocity);
    if (f.speed > .01) f.fwd.copy(f.vel).divideScalar(f.speed);
    f.yaw = Math.atan2(f.fwd.x, -f.fwd.z);
    f.pitch = Math.asin(THREE.MathUtils.clamp(f.fwd.y, -1, 1));
    f.roll = bank;
    f.surfaceY = this.floor(f.pos);
    f.agl = f.pos.y - f.surfaceY;
    f.overWater = this.game.terrain.heightAt(f.pos.x, f.pos.z) < .4;
  }

  move(dt, state) {
    const f = this.game.flight;
    this.time += dt;
    const t = this.time;
    if (state === 'entering') {
      this.introPoint(Math.min(INTRO, t), f.pos);
      this.introPoint(Math.min(INTRO, t) + .015, this.tmp);
      this.velocity.subVectors(this.tmp, f.pos).divideScalar(.015);
      this.orient(-.095 * Math.sin(Math.PI * Math.min(1, t / INTRO)));
    } else {
      const bank = smooth(t, 0, 2.0);
      this.tmp.copy(this.forward).multiplyScalar(13).addScaledVector(this.outward, 50);
      this.tmp.y = 15 + 9 * bank;
      this.velocity.lerp(this.tmp, 1 - Math.exp(-dt * (1 + bank)));
      f.pos.addScaledVector(this.velocity, dt);
      const ground = this.floor(f.pos);
      f.pos.y = Math.max(ground + 1.3, f.pos.y);
      this.orient(.26 * Math.sin(Math.PI * bank));
      // Keep the rider's pose continuous as an inverted or steeply banked flight unwinds.
      const pose = smooth(t, 0, .75);
      for (const [field, start] of [['yaw',this.exitYaw],['pitch',this.exitPitch],['roll',this.exitRoll]]) {
        const delta = f[field] - start;
        f[field] = start + pose * Math.atan2(Math.sin(delta), Math.cos(delta));
      }
      f.boosting *= Math.exp(-dt * 3);
    }
  }

  compose(dt, state) {
    const g = this.game, cam = g.camera, t = this.time;
    if (state === 'entering') {
      const follow = smooth(t, .99, INTRO);
      cam.position.lerp(this.eye, 1 - follow);
      cam.position.y = Math.max(this.floor(cam.position) + .38, cam.position.y);
      cam.quaternion.slerp(this.facing, 1 - follow);
      g.fov = THREE.MathUtils.lerp(58, g.chase.fovOut, follow);
    } else {
      const pull = smooth(t, 0, 3.3);
      cam.position.copy(this.exitEye).addScaledVector(this.startVelocity, .78 * t * Math.exp(-t * 1.5));
      cam.position.addScaledVector(this.retreat, pull);
      const floor = this.floor(cam.position) + .38 + 4.8 * pull;
      cam.position.y = Math.max(floor, cam.position.y);
      cam.quaternion.copy(this.exitFacing).slerp(this.levelFacing, pull * .9);
      g.fov = this.exitFov + 4 * pull;
      cam.updateMatrixWorld();
      this.screenPos.copy(g.flight.pos).project(cam);
      const p = this.screenPos;
      // Leave room for the sword, cloth, and a short hold on the empty landscape.
      const beyond = p.z < -1 || p.z > 1 || Math.abs(p.x) > 1.15 || Math.abs(p.y) > 1.15;
      this.outOfFrame = beyond ? this.outOfFrame + dt : 0;
    }
  }

  get arrived() { return this.time >= INTRO; }
  get departed() { return this.time >= 3.3 && this.outOfFrame >= .65; }
}
