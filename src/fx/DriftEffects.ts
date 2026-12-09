import * as THREE from 'three';
import { fxConfig as cfg } from '../config/fx';
import type { Taxi } from '../vehicle/Taxi';
import { SkidMarks } from './SkidMarks';
import { TireSmoke } from './TireSmoke';

/** Drives skid marks and tyre smoke from the taxi's per-wheel slip each frame. */
export class DriftEffects {
  private skids: SkidMarks;
  private smoke: TireSmoke;
  private time = 0;

  constructor(scene: THREE.Scene, wheelCount: number) {
    this.skids = new SkidMarks(scene, wheelCount);
    this.smoke = new TireSmoke(scene);
  }

  update(dt: number, taxi: Taxi, camera: THREE.PerspectiveCamera, viewportHeightPx: number) {
    this.time += dt;
    const speed = taxi.speed;
    const speedFactor = Math.min(1, speed / 18);
    taxi.wheels.forEach((w, i) => {
      // marks get darker with more slip and with more speed
      const slip = w.grounded ? w.slip : 0;
      if (slip > cfg.skidMinSlip && speed > cfg.skidMinSpeed) {
        const intensity = Math.min(1, slip * (0.55 + 0.6 * speedFactor) + (taxi.drifting && !w.front ? 0.15 : 0));
        this.skids.mark(i, w.contact, w.normal, intensity, w.surface, this.time);
      } else {
        this.skids.lift(i);
      }
      if (slip > cfg.smokeMinSlip && speed > cfg.smokeMinSpeed) {
        const intensity = Math.min(1, slip * (0.5 + 0.7 * speedFactor));
        this.smoke.emit(i, w.front, dt, w.contact, taxi.velocity, intensity, speed, w.surface);
      }
    });
    this.skids.update(this.time);
    this.smoke.update(dt, camera, viewportHeightPx);
  }
}
