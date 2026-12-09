/** Damped harmonic spring x'' = ω²(target − x) − 2ζω x'  (semi-implicit Euler). */
export class Spring {
  x = 0;
  v = 0;
  step(dt: number, target: number, frequency: number, damping: number) {
    const w = 2 * Math.PI * frequency;
    const a = w * w * (target - this.x) - 2 * damping * w * this.v;
    this.v += a * dt;
    this.x += this.v * dt;
  }
  kick(velocity: number) {
    this.v += velocity;
  }
  reset() {
    this.x = 0;
    this.v = 0;
  }
}
