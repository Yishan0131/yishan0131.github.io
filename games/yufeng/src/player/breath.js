// One pulse per press. Only time spent in flight advances recharge.
export class SwordBreath {
  constructor() { this.reset(); }
  reset() { this.fill(); this.held = false; this.pulse = 0; }
  fill() { this.charges = 3; this.elapsed = 0; }
  advance(dt, pressed) {
    if (this.charges < 3) {
      this.elapsed += dt;
      while (this.elapsed >= 5 - 1e-9 && this.charges < 3) {
        this.charges++;
        this.elapsed = Math.max(0, this.elapsed - 5);
      }
      if (this.charges === 3) this.elapsed = 0;
    }
    this.pulse = Math.max(0, this.pulse - dt);
    const fired = pressed && !this.held && this.charges > 0;
    if (fired) { this.charges--; this.pulse = 0.82; }
    this.held = !!pressed;
    return fired;
  }
}
