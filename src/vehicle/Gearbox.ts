import { vehicleConfig as cfg } from '../config/vehicle';

/**
 * Simulated 4-speed automatic. Drives the engine sound (rpm) and briefly cuts
 * drive force while shifting, which also makes the body nod.
 */
export class Gearbox {
  gear = 1; // 1..4, 0 = reverse
  rpm = cfg.idleRpm;
  shifting = 0; // remaining shift time
  /** Set for one frame when a shift happened (+1 up, -1 down). */
  shiftEvent = 0;

  get driveFactor() {
    return this.shifting > 0 ? cfg.shiftDriveFactor : 1;
  }

  get label() {
    return this.gear === 0 ? 'R' : String(this.gear);
  }

  update(dt: number, forwardSpeed: number, throttle: number, airborne: boolean, wheelspin: number) {
    this.shiftEvent = 0;
    const tops = cfg.gearTopSpeeds;
    const speed = Math.abs(forwardSpeed);

    if (forwardSpeed < -0.5) {
      this.gear = 0;
    } else if (this.gear === 0 && forwardSpeed > -0.1) {
      this.gear = 1;
    }

    if (this.shifting > 0) this.shifting -= dt;
    else if (this.gear >= 1) {
      if (this.gear < tops.length && speed > tops[this.gear - 1] * 0.96 && throttle > 0.1) {
        this.gear++;
        this.shifting = cfg.shiftTime;
        this.shiftEvent = 1;
      } else if (this.gear > 1 && speed < tops[this.gear - 2] * 0.6) {
        this.gear--;
        this.shiftEvent = -1;
      }
    }

    const range = cfg.redlineRpm - cfg.idleRpm;
    const top = this.gear === 0 ? cfg.maxReverseSpeed : tops[this.gear - 1];
    let target = cfg.idleRpm + range * Math.min(1, speed / top);
    // Torque-converter flare: revs rise before the car really moves.
    if (this.gear <= 1) target = Math.max(target, cfg.idleRpm + throttle * (cfg.stallRpm - cfg.idleRpm));
    // Free revving in the air / wheelspin while drifting.
    const free = airborne ? 1 : Math.min(1, wheelspin);
    if (free > 0 && throttle > 0) {
      const freeRpm = cfg.idleRpm + throttle * range * 0.95;
      target = target + (Math.max(target, freeRpm) - target) * free;
    }
    if (this.shifting > 0) target *= 0.86; // short dip while the clutch slips

    const rate = this.shifting > 0 ? 30 : target > this.rpm ? 9 : 14;
    this.rpm += (target - this.rpm) * Math.min(1, dt * rate);
    this.rpm = Math.min(this.rpm, cfg.redlineRpm * 1.02);
  }
}
