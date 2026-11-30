/** Virada visual com aceleração, freio e velocidade limitada, independente do FPS. */
export class AnimalTurnMotion {
  yaw = 0;
  velocity = 0;
  pivotPhase = 0;
  pivoting = false;
  private initialized = false;
  private pivotArc = 1;
  private readonly maxSpeed = Math.PI * 1.8;
  private readonly acceleration = Math.PI * 9;

  update(target: number, seconds: number) {
    if (!this.initialized) { this.yaw = target; this.initialized = true; }
    const distance = Math.abs(Math.atan2(Math.sin(target - this.yaw), Math.cos(target - this.yaw)));
    if (!this.pivoting && distance >= Math.PI * .23) {
      this.pivoting = true;
      this.pivotArc = distance;
      this.pivotPhase = 0;
    }

    // Subpassos mantêm o mesmo arco de giro a 30, 60 ou 144 FPS.
    let remaining = Math.max(0, Math.min(seconds, .1));
    while (remaining > 0) {
      const dt = Math.min(remaining, 1 / 120);
      remaining -= dt;
      const delta = Math.atan2(Math.sin(target - this.yaw), Math.cos(target - this.yaw));
      if (Math.abs(delta) < 1e-6) { this.yaw = target; this.velocity = 0; break; }
      const desired = Math.sign(delta) * Math.min(this.maxSpeed, Math.sqrt(2 * this.acceleration * Math.abs(delta)));
      this.velocity += Math.max(-this.acceleration * dt, Math.min(this.acceleration * dt, desired - this.velocity));
      let step = this.velocity * dt;
      if (Math.sign(step) === Math.sign(delta) && Math.abs(step) >= Math.abs(delta)) {
        step = delta; this.velocity = 0;
      }
      this.yaw += step;
      if (this.pivoting) this.pivotPhase += step / this.pivotArc;
    }
    if (this.pivoting && distance < .09 && Math.abs(this.velocity) < .8) this.pivoting = false;
    return this;
  }
}
