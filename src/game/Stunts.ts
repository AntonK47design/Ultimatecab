import * as THREE from 'three';
import { rules } from '../config/rules';
import type { Taxi } from '../vehicle/Taxi';
import type { Car } from '../world/ParkedCars';

export type StuntKind = 'jump' | 'drift' | 'nearMiss';

export interface StuntEvent {
  kind: StuntKind;
  /** Base tip before combo / party multipliers. */
  tip: number;
  /** Airtime or drift time in seconds (0 for near misses). */
  value: number;
  at: THREE.Vector3;
}

const TAXI_R = 0.95;
const TAXI_OFF = 1.3;
const CAR_R = 0.86;
const CAR_OFF = 1.15;

/**
 * Detects tip-worthy driving: jumps (airtime), drifts (duration) and near misses
 * against parked cars (each car and the taxi approximated by three circles along
 * their long axis). A near miss pays when the taxi leaves the car without touching it.
 */
export class Stunts {
  onStunt: (e: StuntEvent) => void = () => {};
  private wasDrifting = false;
  private lastDriftTime = 0;
  /** body handle → contact state while the taxi is close to that car */
  private close = new Map<number, { touched: boolean; minGap: number; fast: boolean }>();
  private touchedRecently = new Map<number, number>();
  private time = 0;
  private a = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
  private b = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
  private q = new THREE.Quaternion();
  private axis = new THREE.Vector3();

  constructor(private cars: Car[]) {}

  reset() {
    this.wasDrifting = false;
    this.close.clear();
    this.touchedRecently.clear();
  }

  /** The taxi touched a car body: no near-miss tip for it. */
  carTouched(bodyHandle: number) {
    this.touchedRecently.set(bodyHandle, this.time);
    const c = this.close.get(bodyHandle);
    if (c) c.touched = true;
  }

  landing(airTime: number, taxi: Taxi) {
    if (airTime < rules.jumpMinAir) return;
    this.onStunt({
      kind: 'jump',
      tip: rules.jumpTipBase + rules.jumpTipPerSecond * airTime,
      value: airTime,
      at: taxi.renderPos.clone(),
    });
  }

  step(dt: number, taxi: Taxi) {
    this.time += dt;
    // drift ends → tip by duration
    if (taxi.drifting) this.lastDriftTime = taxi.driftTime;
    if (this.wasDrifting && !taxi.drifting && this.lastDriftTime >= rules.driftMinTime) {
      this.onStunt({
        kind: 'drift',
        tip: rules.driftTipBase + rules.driftTipPerSecond * this.lastDriftTime,
        value: this.lastDriftTime,
        at: taxi.renderPos.clone(),
      });
    }
    this.wasDrifting = taxi.drifting;

    // near misses
    const p = taxi.position;
    const f = taxi.forward;
    for (let i = 0; i < 3; i++) this.a[i].copy(p).addScaledVector(f, (i - 1) * TAXI_OFF);
    for (const car of this.cars) {
      const t = car.body.translation();
      const dx = t.x - p.x;
      const dz = t.z - p.z;
      const h = car.body.handle;
      if (dx * dx + dz * dz > 64) {
        this.close.delete(h);
        continue;
      }
      const r = car.body.rotation();
      this.q.set(r.x, r.y, r.z, r.w);
      this.axis.set(0, 0, 1).applyQuaternion(this.q);
      for (let i = 0; i < 3; i++) this.b[i].set(t.x, t.y, t.z).addScaledVector(this.axis, (i - 1) * CAR_OFF);
      let min = Infinity;
      for (const ai of this.a)
        for (const bi of this.b) {
          const d = Math.hypot(ai.x - bi.x, ai.z - bi.z);
          if (d < min) min = d;
        }
      const gap = min - TAXI_R - CAR_R;
      let c = this.close.get(h);
      if (gap < rules.nearMissDistance) {
        if (!c) {
          const recent = this.time - (this.touchedRecently.get(h) ?? -99) < 1.5;
          c = { touched: recent, minGap: gap, fast: false };
          this.close.set(h, c);
        }
        c.minGap = Math.min(c.minGap, gap);
        if (taxi.speed >= rules.nearMissMinSpeed) c.fast = true;
      } else if (c && gap > rules.nearMissDistance + 0.8) {
        this.close.delete(h);
        if (!c.touched && c.fast && c.minGap > -0.05) {
          this.onStunt({ kind: 'nearMiss', tip: rules.nearMissTip, value: 0, at: new THREE.Vector3(t.x, t.y + 1, t.z) });
        }
      }
    }
  }
}
