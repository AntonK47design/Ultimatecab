import * as THREE from 'three';
import { ruleConfig, type District } from '../config/districts';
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
  /** tourist: the sight to pass and whether it was touched */
  sight: { pos: THREE.Vector3; radius: number } | null;
  sightSeen: boolean;
  /** grandpa: 1 = deep asleep, 0 = awake */
  sleep: number;
  awake: boolean;
  /** hard crashes during the ride (Brownstones rule) */
  crashes: number;
}

export interface Delivery {
  ride: Ride;
  fare: number;
  timeBonus: number;
  stuntTips: number;
  wishTip: number;
  /** Brownstones: extra for a ride without a hard crash */
  cleanBonus: number;
  total: number;
  extraTime: number;
  wishMet: boolean;
}

export interface PassengerHooks {
  onBoard(ride: Ride): void;
  onDeliver(d: Delivery, at: THREE.Vector3): void;
  onRushLate(ride: Ride): void;
  onSight(ride: Ride): void;
  onWake(ride: Ride): void;
}

const tmp = new THREE.Vector3();
const flatDist = (a: THREE.Vector3, b: THREE.Vector3) => Math.hypot(a.x - b.x, a.z - b.z);

/** Waiting passengers, pickup, the ride with its wish, drop-off and the fare. */
export class PassengerManager {
  waiting: Waiting[] = [];
  ride: Ride | null = null;
  private boarding: { w: Waiting; side: number } | null = null;
  /** side whose rear door we hold open (0: none) and how long it stays open after a drop-off */
  private doorSide = 0;
  private doorHold = 0;
  private doorHoldSide = 0;
  private leaving: Passenger[] = [];
  enabled = true;
  /** district money multiplier (fare, time bonus, wish tips) */
  moneyFactor = 1;
  /** district passengers, ride lengths and rule (null: the defaults in rules.ts) */
  district: District | null = null;
  /** garage vehicle perks: fare factor, stop speed (m/s) and extra seconds per delivery */
  fareFactor = 1;
  stopSpeed = rules.stopSpeed;
  extraTime = 0;

  constructor(
    private scene: THREE.Scene,
    private city: City,
    private hooks: PassengerHooks,
  ) {}

  /**
   * @param easyStart for new players (tutorial not done): the first passenger is a plain one
   *   (no wish) waiting at the curb 40–75 m straight ahead of the taxi, with a short ride
   * @param fwd the taxi's driving direction at the start (needed with easyStart)
   */
  reset(taxiPos: THREE.Vector3, easyStart = false, fwd?: THREE.Vector3) {
    for (const w of this.waiting) w.p.dispose();
    for (const p of this.leaving) p.dispose();
    this.boarding?.w.p.dispose();
    this.waiting = [];
    this.leaving = [];
    this.boarding = null;
    this.ride = null;
    this.easy = null;
    const first = easyStart && fwd ? this.spawnAhead(taxiPos, fwd) : false;
    for (let i = first ? 1 : 0; i < rules.waitingPassengers; i++) this.spawnWaiting(taxiPos);
  }

  /** The easy first passenger (see reset). Returns false if the street ahead has no stop. */
  private spawnAhead(taxiPos: THREE.Vector3, fwd: THREE.Vector3) {
    const pts = this.city.spawnPoints;
    const f = new THREE.Vector2(fwd.x, fwd.z).normalize();
    const score = (p: THREE.Vector3, lo: number, hi: number, side: number) => {
      const dx = p.x - taxiPos.x;
      const dz = p.z - taxiPos.z;
      const along = dx * f.x + dz * f.y;
      const lateral = Math.abs(dx * f.y - dz * f.x);
      if (along < lo || along > hi || lateral > side) return Infinity;
      return Math.abs(along - 60) + lateral * 2;
    };
    let spawn = null;
    // first on this street (curb at road half width + sidewalk), then a bit further or beside it
    for (const [lo, hi, side] of [[40, 75, 12], [35, 110, 16]]) {
      let best = Infinity;
      for (const p of pts) {
        const sc = score(p.pos, lo, hi, side);
        if (sc < best) {
          best = sc;
          spawn = p;
        }
      }
      if (spawn) break;
    }
    if (!spawn) return false;
    const s = spawn;
    // a short ride: 2–3 blocks, ahead rather than back where the taxi came from
    const near = pts.filter((d) => {
      const b = this.city.blocksBetween(s.pos, d.pos);
      return b >= 2 && b <= 3 && (d.block[0] !== s.block[0] || d.block[1] !== s.block[1]);
    });
    if (!near.length) return false;
    const ahead = near.filter((d) => (d.pos.x - s.pos.x) * f.x + (d.pos.z - s.pos.z) * f.y > 0);
    const list = ahead.length ? ahead : near;
    const dest = list[Math.floor(Math.random() * list.length)];
    const p = new Passenger('none', this.city.blocksBetween(s.pos, dest.pos));
    p.place(s.pos, s.out);
    this.scene.add(p.root);
    this.easy = { p, spawn: s, dest };
    this.waiting.push(this.easy);
    return true;
  }

  private easy: Waiting | null = null;

  /** Where the easy first passenger waits (see reset), while they still wait. */
  easyPassengerPos() {
    const e = this.easy;
    return e && this.waiting.includes(e) ? e.spawn.pos : null;
  }

  private pickWish(): Wish {
    const w = this.district?.wishes ?? rules.wishWeights;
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
        const [lo, hi] = this.district?.rideBlocks ?? [rules.minRideBlocks, rules.maxRideBlocks];
        return b >= lo && b <= hi && (d.block[0] !== spawn.block[0] || d.block[1] !== spawn.block[1]);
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
  /** A hard crash with a passenger aboard; on the Brownstones it costs tip. Returns the $ lost. */
  crash() {
    const r = this.ride;
    if (!r || this.district?.rule !== 'careful') return 0;
    r.crashes++;
    const fee = Math.min(r.stuntTips, Math.round(ruleConfig.carefulCrashFee * this.moneyFactor));
    r.stuntTips -= fee;
    return fee;
  }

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

  /** Sight with the smallest detour on the way (ties broken randomly). */
  private pickSight(from: THREE.Vector3, to: THREE.Vector3) {
    let best: { pos: THREE.Vector3; radius: number } | null = null;
    let bestCost = Infinity;
    for (const s of this.city.sights) {
      if (flatDist(s.pos, from) < s.radius + 10 || flatDist(s.pos, to) < s.radius + 10) continue; // must be a real detour
      const cost = flatDist(from, s.pos) + flatDist(s.pos, to) + Math.random() * 40;
      if (cost < bestCost) {
        bestCost = cost;
        best = s;
      }
    }
    return best ?? this.city.sights[0] ?? null;
  }

  /**
   * The ride goes on in another district (driven through a tunnel gate): a new address
   * a few blocks from the gate, par for the rest of the trip, a new sight for a tourist.
   */
  adoptRide(r: Ride, taxiPos: THREE.Vector3) {
    const pts = this.city.spawnPoints;
    const near = pts.filter((d) => {
      const b = this.city.blocksBetween(taxiPos, d.pos);
      return b >= 3 && b <= 6;
    });
    const dest = near[Math.floor(Math.random() * near.length)] ?? pts[Math.floor(Math.random() * pts.length)];
    const meters = Math.abs(taxiPos.x - dest.pos.x) + Math.abs(taxiPos.z - dest.pos.z);
    const rest = meters / rules.parSpeed + rules.parExtra;
    r.dest = dest;
    r.blocks = Math.max(r.blocks, this.city.blocksBetween(taxiPos, dest.pos));
    r.par = r.elapsed + rest;
    if (r.wish === 'rush' && !r.late) {
      r.rushLeft = Math.max(r.rushLeft, rest * rules.rushParFactor);
      r.rushTotal = Math.max(r.rushTotal, r.rushLeft);
    }
    if (r.wish === 'tourist' && !r.sightSeen) r.sight = this.pickSight(taxiPos, dest.pos);
    this.ride = r;
  }

  /** Grandpa loses sleep (horn, full braking, crashes, hard landings). */
  disturb(amount: number) {
    const r = this.ride;
    if (!r || r.wish !== 'grandpa' || r.awake || this.boarding) return;
    r.sleep = Math.max(0, r.sleep - amount);
    if (r.sleep <= 0) {
      r.awake = true;
      this.hooks.onWake(r);
    }
  }

  update(dt: number, taxi: Taxi, cameraPos: THREE.Vector3, active: boolean) {
    const taxiPos = taxi.renderPos;
    const stopped = taxi.speed < this.stopSpeed && taxi.groundedCount > 0;
    this.updateDoors(dt, taxi, active);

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
        const side = taxi.sideOf(w.p.root.position);
        this.boarding = { w, side };
        const door = taxi.doorPoint(side);
        if (door) w.p.board(door, true);
        else w.p.board(taxiPos);
        const meters = Math.abs(w.spawn.pos.x - w.dest.pos.x) + Math.abs(w.spawn.pos.z - w.dest.pos.z);
        const sight = w.p.wish === 'tourist' ? this.pickSight(w.spawn.pos, w.dest.pos) : null;
        // the detour to the sight is added to par, so the tourist costs no time bonus
        const detour = sight ? Math.max(0, flatDist(w.spawn.pos, sight.pos) + flatDist(sight.pos, w.dest.pos) - flatDist(w.spawn.pos, w.dest.pos)) : 0;
        const par = (meters + detour) / rules.parSpeed + rules.parExtra;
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
          sight,
          sightSeen: false,
          sleep: 1,
          awake: false,
          crashes: 0,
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
      if (r.sight && !r.sightSeen && flatDist(r.sight.pos, taxiPos) < r.sight.radius) {
        r.sightSeen = true;
        this.hooks.onSight(r);
      }
      if (stopped && flatDist(r.dest.pos, taxiPos) < rules.dropRadius) this.deliver(r, taxi);
    }
  }

  /**
   * Rear door on the passenger's side: opens when the taxi slows down next to a waiting passenger,
   * stays open while they get in, opens again at the drop-off. The taxi closes it when driving off.
   */
  private updateDoors(dt: number, taxi: Taxi, active: boolean) {
    if (!taxi.hasDoors) return;
    this.doorHold = Math.max(0, this.doorHold - dt);
    const taxiPos = taxi.renderPos;
    let want = 0;
    if (this.boarding && !this.boarding.w.p.done) want = this.boarding.side;
    else if (this.doorHold > 0) want = this.doorHoldSide;
    else if (active && !this.ride && taxi.speed < this.stopSpeed * 1.6) {
      let best = rules.pickupRadius + 3;
      for (const w of this.waiting) {
        const d = flatDist(w.spawn.pos, taxiPos);
        if (d < best) {
          best = d;
          want = taxi.sideOf(w.p.root.position);
        }
      }
    }
    if (want !== this.doorSide && this.doorSide) taxi.setDoor(this.doorSide, false);
    if (want) taxi.setDoor(want, true);
    this.doorSide = want;
  }

  private deliver(r: Ride, taxi: Taxi) {
    const m = this.moneyFactor * this.fareFactor;
    let fare = Math.round((rules.fareBase + rules.farePerBlock * r.blocks) * m);
    const rule = this.district?.rule;
    const timeBonus = Math.round(Math.max(0, r.par - r.elapsed) * rules.timeBonusPerSecond * m * (rule === 'express' ? ruleConfig.expressTimeBonus : 1));
    let wishTip = 0;
    let wishMet = false;
    let stuntTips = Math.round(r.stuntTips);
    switch (r.wish) {
      case 'rush':
        if (!r.late) {
          wishTip = Math.round(rules.rushTip * 2 * m * (rule === 'rushHour' ? ruleConfig.rushHourTip : 1)) + stuntTips; // stunt tips doubled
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
      case 'tourist':
        if (r.sightSeen) {
          wishTip = Math.round(rules.touristTip * m);
          wishMet = true;
        }
        break;
      case 'grandpa':
        if (!r.awake) {
          wishTip = Math.round(rules.grandpaTip * m);
          wishMet = true;
        }
        break;
    }
    const extraTime = Math.min(rules.deliveryTimeMax, rules.deliveryTimeBase + rules.deliveryTimePerBlock * r.blocks) + this.extraTime;
    const cleanBonus = rule === 'careful' && r.crashes === 0 ? Math.round(fare * ruleConfig.carefulCleanBonus) : 0;
    const total = fare + timeBonus + stuntTips + wishTip + cleanBonus;
    // passenger gets out on the sidewalk side (through the rear door if there is one) and cheers
    const p = new Passenger(r.wish, r.blocks, r.look);
    const side = taxi.sideOf(r.dest.pos);
    if (taxi.doorPoint(side, tmp)) {
      this.doorHold = 1.3;
      this.doorHoldSide = side;
      taxi.setDoor(side, true);
    } else tmp.copy(r.dest.pos);
    p.cheer(tmp, r.dest.out.clone().negate());
    this.scene.add(p.root);
    this.leaving.push(p);
    this.ride = null;
    this.hooks.onDeliver({ ride: r, fare, timeBonus, stuntTips, wishTip, cleanBonus, total, extraTime, wishMet }, taxi.renderPos.clone());
  }
}
