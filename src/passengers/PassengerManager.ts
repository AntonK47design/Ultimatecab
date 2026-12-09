import * as THREE from 'three';
import { rules, type Wish } from '../config/rules';
import type { Look } from '../ui/icons';
import type { Taxi } from '../vehicle/Taxi';
import type { City, SpawnPoint } from '../world/City';
import { Passenger } from './Passenger';

interface Waiting {
  p: Passenger;
  spawn: SpawnPoint;
  dest: SpawnPoint;
}

export interface Ride {
  look: Look;
  wish: Wish;
  blocks: number;
  from: SpawnPoint;
  dest: SpawnPoint;
  elapsed: number;
  par: number;
  rushTotal: number;
  rushLeft: number;
  late: boolean;
  cakeHealth: number;
  stuntTips: number;
}

export interface Delivery {
  ride: Ride;
  fare: number;
  timeBonus: number;
  stuntTips: number;
  wishTip: number;
  total: number;
  extraTime: number;
  wishMet: boolean;
}

export interface PassengerHooks {
  onBoard(ride: Ride): void;
  onDeliver(d: Delivery, at: THREE.Vector3): void;
  onRushLate(ride: Ride): void;
}

const tmp = new THREE.Vector3();
const flatDist = (a: THREE.Vector3, b: THREE.Vector3) => Math.hypot(a.x - b.x, a.z - b.z);

/** Waiting passengers, pickup, the ride with its wish, drop-off and the fare. */
export class PassengerManager {
  waiting: Waiting[] = [];
  ride: Ride | null = null;
  private boarding: { w: Waiting } | null = null;
  private leaving: Passenger[] = [];
  enabled = true;
  /** district money multiplier (fare, time bonus, wish tips) */
  moneyFactor = 1;

  constructor(
    private scene: THREE.Scene,
    private city: City,
    private hooks: PassengerHooks,
  ) {}

  reset(taxiPos: THREE.Vector3) {
    for (const w of this.waiting) w.p.dispose();
    for (const p of this.leaving) p.dispose();
    this.boarding?.w.p.dispose();
    this.waiting = [];
    this.leaving = [];
    this.boarding = null;
    this.ride = null;
    for (let i = 0; i < rules.waitingPassengers; i++) this.spawnWaiting(taxiPos);
  }

  private pickWish(): Wish {
    const w = rules.wishWeights;
    const total = Object.values(w).reduce((a, b) => a + b, 0);
    let r = Math.random() * total;
    for (const [k, v] of Object.entries(w)) {
      r -= v;
      if (r <= 0) return k as Wish;
    }
    return 'none';
  }

  private spawnWaiting(taxiPos: THREE.Vector3) {
    const pts = this.city.spawnPoints;
    for (let attempt = 0; attempt < 60; attempt++) {
      const spawn = pts[Math.floor(Math.random() * pts.length)];
      const d = flatDist(spawn.pos, taxiPos);
      if (d < 30 || (attempt < 45 && d > rules.waitingMaxDist)) continue;
      if (this.waiting.some((w) => flatDist(w.spawn.pos, spawn.pos) < 40)) continue;
      if (this.ride && flatDist(this.ride.dest.pos, spawn.pos) < 20) continue;
      const dests = pts.filter((d) => {
        const b = this.city.blocksBetween(spawn.pos, d.pos);
        return b >= rules.minRideBlocks && b <= rules.maxRideBlocks && (d.block[0] !== spawn.block[0] || d.block[1] !== spawn.block[1]);
      });
      if (!dests.length) continue;
      const dest = dests[Math.floor(Math.random() * dests.length)];
      const p = new Passenger(this.pickWish(), this.city.blocksBetween(spawn.pos, dest.pos));
      p.place(spawn.pos, spawn.out);
      this.scene.add(p.root);
      this.waiting.push({ p, spawn, dest });
      return;
    }
  }

  /** What the direction arrow should point at. */
  target(taxiPos: THREE.Vector3): { pos: THREE.Vector3; kind: 'passenger' | 'destination' } | null {
    if (this.ride) return { pos: this.ride.dest.pos, kind: 'destination' };
    if (this.boarding) return null;
    let best: Waiting | null = null;
    let bestD = Infinity;
    for (const w of this.waiting) {
      const d = flatDist(w.spawn.pos, taxiPos);
      if (d < bestD) {
        bestD = d;
        best = w;
      }
    }
    return best ? { pos: best.spawn.pos, kind: 'passenger' } : null;
  }

  /** Called for stunts during a ride. Returns the tip actually credited. */
  addStuntTip(amount: number) {
    if (!this.ride) return 0;
    this.ride.stuntTips += amount;
    return amount;
  }

  damageCake(amount: number) {
    if (!this.ride || this.ride.wish !== 'cake' || this.ride.cakeHealth <= 0) return 0;
    const before = this.ride.cakeHealth;
    this.ride.cakeHealth = Math.max(0, before - amount);
    return before - this.ride.cakeHealth;
  }

  update(dt: number, taxi: Taxi, cameraPos: THREE.Vector3, active: boolean) {
    const taxiPos = taxi.renderPos;
    const stopped = taxi.speed < rules.stopSpeed && taxi.groundedCount > 0;

    for (const w of this.waiting) w.p.update(dt, cameraPos, flatDist(w.spawn.pos, taxiPos));
    for (const p of this.leaving) p.update(dt, cameraPos, 999);
    this.leaving = this.leaving.filter((p) => {
      if (p.done) p.dispose();
      return !p.done;
    });

    if (this.boarding) {
      const b = this.boarding;
      b.w.p.update(dt, cameraPos, 0);
      if (b.w.p.done) {
        b.w.p.dispose();
        this.boarding = null;
      }
    }

    if (!active) return;

    // the city is big: passengers left far behind wave somewhere closer instead
    const far = this.waiting.findIndex((w) => flatDist(w.spawn.pos, taxiPos) > rules.waitingMaxDist * 1.6);
    if (far >= 0) {
      const w = this.waiting.splice(far, 1)[0];
      this.scene.remove(w.p.root);
      w.p.dispose();
      this.spawnWaiting(taxiPos);
    }

    // pickup
    if (!this.ride && !this.boarding && stopped) {
      const idx = this.waiting.findIndex((w) => flatDist(w.spawn.pos, taxiPos) < rules.pickupRadius);
      if (idx >= 0) {
        const w = this.waiting.splice(idx, 1)[0];
        this.boarding = { w };
        w.p.board(taxiPos);
        const meters = Math.abs(w.spawn.pos.x - w.dest.pos.x) + Math.abs(w.spawn.pos.z - w.dest.pos.z);
        const par = meters / rules.parSpeed + rules.parExtra;
        this.ride = {
          look: w.p.look,
          wish: w.p.wish,
          blocks: w.p.blocks,
          from: w.spawn,
          dest: w.dest,
          elapsed: 0,
          par,
          rushTotal: par * rules.rushParFactor,
          rushLeft: par * rules.rushParFactor,
          late: false,
          cakeHealth: 1,
          stuntTips: 0,
        };
        this.hooks.onBoard(this.ride);
        this.spawnWaiting(taxiPos);
      }
    }

    // ride
    const r = this.ride;
    if (r && !this.boarding) {
      r.elapsed += dt;
      if (r.wish === 'rush' && !r.late) {
        r.rushLeft -= dt;
        if (r.rushLeft <= 0) {
          r.rushLeft = 0;
          r.late = true;
          this.hooks.onRushLate(r);
        }
      }
      if (stopped && flatDist(r.dest.pos, taxiPos) < rules.dropRadius) this.deliver(r, taxi);
    }
  }

  private deliver(r: Ride, taxi: Taxi) {
    const m = this.moneyFactor;
    let fare = Math.round((rules.fareBase + rules.farePerBlock * r.blocks) * m);
    const timeBonus = Math.round(Math.max(0, r.par - r.elapsed) * rules.timeBonusPerSecond * m);
    let wishTip = 0;
    let wishMet = false;
    let stuntTips = Math.round(r.stuntTips);
    switch (r.wish) {
      case 'rush':
        if (!r.late) {
          wishTip = Math.round(rules.rushTip * 2 * m) + stuntTips; // stunt tips doubled
          wishMet = true;
        } else fare = Math.round(fare * 0.5);
        break;
      case 'cake':
        if (r.cakeHealth > 0.05) {
          wishTip = Math.round(rules.cakeTip * r.cakeHealth * m);
          wishMet = r.cakeHealth > 0.75;
        }
        break;
      case 'party':
        wishMet = stuntTips > 0;
        break;
    }
    const extraTime = Math.min(rules.deliveryTimeMax, rules.deliveryTimeBase + rules.deliveryTimePerBlock * r.blocks);
    const total = fare + timeBonus + stuntTips + wishTip;
    // passenger hops out on the sidewalk side and cheers
    const p = new Passenger(r.wish, r.blocks, r.look);
    tmp.copy(r.dest.pos);
    p.cheer(tmp, r.dest.out.clone().negate());
    this.scene.add(p.root);
    this.leaving.push(p);
    this.ride = null;
    this.hooks.onDeliver({ ride: r, fare, timeBonus, stuntTips, wishTip, total, extraTime, wishMet }, taxi.renderPos.clone());
  }
}
