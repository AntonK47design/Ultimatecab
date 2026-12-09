import RAPIER from '@dimforge/rapier3d-compat';
import * as THREE from 'three';
import { cityConfig, cityPitch as P } from '../config/city';
import { trafficConfig as cfg } from '../config/traffic';
import { Merger } from './Merger';
import { carGeometry, shadowGeometry, shadowMaterial, type Car } from './ParkedCars';
import { GROUP_PROP, tagCollider } from './physics';

const COLORS = [0x8e9bab, 0x6f7f95, 0xb7b2a8, 0x9c6b6b, 0x6f8f7c, 0xd6d2c8, 0x5d6170, 0xa58e6e, 0x7b6f9c, 0x4f7f8f];
/** Grid directions in (x, z). */
const DIRS: [number, number][] = [
  [1, 0],
  [0, 1],
  [-1, 0],
  [0, -1],
];
const M = cityConfig.roadWidth / 2; // intersection half size
const N = cityConfig.blocks;

interface Kind {
  half: [number, number, number];
  y: number;
}
const SEDAN: Kind = { half: [0.86, 0.6, 2.05], y: 0.62 };
const VAN: Kind = { half: [1.0, 1.05, 2.55], y: 1.07 };

/** A quadratic Bézier piece of the route (straight pieces use the midpoint as control). */
interface Piece {
  p0: THREE.Vector2;
  c: THREE.Vector2;
  p1: THREE.Vector2;
  len: number;
  turn: boolean;
}

export interface TrafficCar extends Car {
  kind: Kind;
  van: boolean;
  slot: number;
  node: [number, number];
  dir: number;
  piece: Piece;
  s: number;
  speed: number;
  cruise: number;
  knocked: boolean;
  knockTime: number;
  blocked: number;
  ghost: number;
  inCross: boolean;
  honkTimer: number;
  pos: THREE.Vector2;
  fwd: THREE.Vector2;
}

const right = (d: number, out = new THREE.Vector2()) => out.set(-DIRS[d][1], DIRS[d][0]);
const nodePos = (i: number, j: number, out = new THREE.Vector2()) => out.set(i * P - (N / 2) * P, j * P - (N / 2) * P);
const v2 = () => new THREE.Vector2();

/**
 * Moving city traffic: kinematic cars that drive in the right lane along the road
 * grid, turn at intersections, queue behind each other and stop for the taxi (and honk).
 * A hard hit knocks a car loose (it becomes a dynamic body and can be shoved);
 * it gets recycled somewhere out of sight a few seconds later.
 */
export class Traffic {
  readonly cars: TrafficCar[] = [];
  onHonk: (at: THREE.Vector3) => void = () => {};
  private sedans: THREE.InstancedMesh;
  private vans: THREE.InstancedMesh;
  private shadows: THREE.InstancedMesh;
  private m4 = new THREE.Matrix4();
  private q = new THREE.Quaternion();
  private p3 = new THREE.Vector3();
  private one = new THREE.Vector3(1, 1, 1);
  private up = new THREE.Vector3(0, 1, 0);
  private tmp = v2();
  private tmp2 = v2();

  constructor(
    world: RAPIER.World,
    scene: THREE.Scene,
    count: number,
    taxiPos: THREE.Vector3,
  ) {
    this.sedans = new THREE.InstancedMesh(carGeometry(), new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true }), count);
    this.vans = new THREE.InstancedMesh(vanGeometry(), new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true }), count);
    this.shadows = new THREE.InstancedMesh(shadowGeometry(), shadowMaterial(), count);
    this.shadows.renderOrder = 1;
    for (const m of [this.sedans, this.vans, this.shadows]) {
      m.frustumCulled = false;
      m.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    }
    const color = new THREE.Color();
    let ns = 0;
    let nv = 0;
    for (let k = 0; k < count; k++) {
      const van = Math.random() < cfg.vanChance;
      const kind = van ? VAN : SEDAN;
      const body = world.createRigidBody(RAPIER.RigidBodyDesc.kinematicPositionBased().setLinearDamping(0.8).setAngularDamping(1.5));
      const col = world.createCollider(
        RAPIER.ColliderDesc.cuboid(...kind.half)
          .setMass(van ? 1800 : 1100)
          .setFriction(0.9)
          .setRestitution(0.1)
          .setCollisionGroups(GROUP_PROP),
        body,
      );
      tagCollider(col, { material: 'metal', isCar: true, isTraffic: true });
      const slot = van ? nv++ : ns++;
      (van ? this.vans : this.sedans).setColorAt(slot, color.setHex(COLORS[Math.floor(Math.random() * COLORS.length)]));
      const car: TrafficCar = {
        body,
        halfLength: kind.half[2],
        index: k,
        kind,
        van,
        slot,
        node: [0, 0],
        dir: 0,
        piece: { p0: v2(), c: v2(), p1: v2(), len: 1, turn: false },
        s: 0,
        speed: 0,
        cruise: cfg.cruiseSpeed + (Math.random() * 2 - 1) * cfg.speedVariation,
        knocked: false,
        knockTime: 0,
        blocked: 0,
        ghost: 0,
        inCross: false,
        honkTimer: 0,
        pos: v2(),
        fwd: v2(),
      };
      this.cars.push(car);
      this.respawn(car, taxiPos, 25, cfg.recycleDist);
    }
    this.sedans.count = ns;
    this.vans.count = nv;
    if (this.sedans.instanceColor) this.sedans.instanceColor.needsUpdate = true;
    if (this.vans.instanceColor) this.vans.instanceColor.needsUpdate = true;
    scene.add(this.sedans, this.vans, this.shadows);
  }

  // ------------------------------------------------------------------ route
  private straightPiece(car: TrafficCar) {
    const [i, j] = car.node;
    const d = DIRS[car.dir];
    const a = nodePos(i, j, this.tmp);
    const r = right(car.dir, this.tmp2).multiplyScalar(cfg.laneOffset);
    const pc = car.piece;
    pc.p0.set(a.x + d[0] * M + r.x, a.y + d[1] * M + r.y);
    pc.p1.set(a.x + d[0] * (P - M) + r.x, a.y + d[1] * (P - M) + r.y);
    pc.c.copy(pc.p0).add(pc.p1).multiplyScalar(0.5);
    pc.len = P - 2 * M;
    pc.turn = false;
  }

  /** Turn (or go straight) through the intersection at the end of the current road. */
  private turnPiece(car: TrafficCar) {
    const ni = car.node[0] + DIRS[car.dir][0];
    const nj = car.node[1] + DIRS[car.dir][1];
    const options: number[] = [];
    for (let d2 = 0; d2 < 4; d2++) {
      if (d2 === (car.dir + 2) % 4) continue;
      const ti = ni + DIRS[d2][0];
      const tj = nj + DIRS[d2][1];
      if (ti < 0 || tj < 0 || ti > N || tj > N) continue;
      options.push(d2);
    }
    let d2: number;
    if (!options.length) d2 = (car.dir + 2) % 4; // corner dead end: U-turn
    else if (options.includes(car.dir) && Math.random() < cfg.straightChance) d2 = car.dir;
    else {
      const turns = options.filter((o) => o !== car.dir);
      d2 = turns.length ? turns[Math.floor(Math.random() * turns.length)] : car.dir;
    }
    const n = nodePos(ni, nj, this.tmp);
    const d = DIRS[car.dir];
    const e = DIRS[d2];
    const r1 = right(car.dir, v2()).multiplyScalar(cfg.laneOffset);
    const r2 = right(d2, v2()).multiplyScalar(cfg.laneOffset);
    const pc = car.piece;
    pc.p0.set(n.x - d[0] * M + r1.x, n.y - d[1] * M + r1.y);
    pc.p1.set(n.x + e[0] * M + r2.x, n.y + e[1] * M + r2.y);
    if (d2 === car.dir) pc.c.copy(pc.p0).add(pc.p1).multiplyScalar(0.5);
    else if (d2 === (car.dir + 2) % 4) pc.c.set(n.x + d[0] * M, n.y + d[1] * M);
    else pc.c.set(n.x + r1.x + r2.x, n.y + r1.y + r2.y);
    // approximate arc length
    let len = 0;
    const prev = v2().copy(pc.p0);
    const cur = v2();
    for (let k = 1; k <= 8; k++) {
      this.evalPiece(pc, k / 8, cur);
      len += cur.distanceTo(prev);
      prev.copy(cur);
    }
    pc.len = len;
    pc.turn = d2 !== car.dir;
    car.node = [ni, nj];
    car.dir = d2;
  }

  private evalPiece(pc: Piece, t: number, out: THREE.Vector2) {
    const u = 1 - t;
    return out.set(u * u * pc.p0.x + 2 * u * t * pc.c.x + t * t * pc.p1.x, u * u * pc.p0.y + 2 * u * t * pc.c.y + t * t * pc.p1.y);
  }

  private tangent(pc: Piece, t: number, out: THREE.Vector2) {
    const u = 1 - t;
    out.set(2 * u * (pc.c.x - pc.p0.x) + 2 * t * (pc.p1.x - pc.c.x), 2 * u * (pc.c.y - pc.p0.y) + 2 * t * (pc.p1.y - pc.c.y));
    if (out.lengthSq() < 1e-8) out.set(pc.p1.x - pc.p0.x, pc.p1.y - pc.p0.y);
    return out.normalize();
  }

  /** Put a car on a random road piece away from the taxi and from other cars. */
  /** Could the player see a car at (x, z)? Down the street ahead of the taxi counts as visible. */
  private visible(x: number, z: number, taxiPos: THREE.Vector3, fwd: THREE.Vector3) {
    const dx = x - taxiPos.x;
    const dz = z - taxiPos.z;
    const d = Math.hypot(dx, dz);
    if (d < 25) return true;
    if (d > cfg.hazeDist) return false; // far down the street, in the haze: popping in is not noticeable
    const along = (dx * fwd.x + dz * fwd.z) / d;
    const lateral = Math.abs(dx * fwd.z - dz * fwd.x);
    return along > 0.3 && lateral < 14;
  }

  private respawn(car: TrafficCar, taxiPos: THREE.Vector3, minDist: number, maxDist = Infinity, fwd?: THREE.Vector3) {
    for (let attempt = 0; attempt < 80; attempt++) {
      const dir = Math.floor(Math.random() * 4);
      const i = Math.floor(Math.random() * (N + 1));
      const j = Math.floor(Math.random() * (N + 1));
      const ti = i + DIRS[dir][0];
      const tj = j + DIRS[dir][1];
      if (ti < 0 || tj < 0 || ti > N || tj > N) continue;
      car.node = [i, j];
      car.dir = dir;
      this.straightPiece(car);
      car.s = Math.random() * car.piece.len;
      this.evalPiece(car.piece, car.s / car.piece.len, car.pos);
      const dist = Math.hypot(car.pos.x - taxiPos.x, car.pos.y - taxiPos.z);
      if ((dist < minDist || dist > maxDist) && attempt < 70) continue;
      if (fwd && this.visible(car.pos.x, car.pos.y, taxiPos, fwd) && attempt < 70) continue;
      if (this.cars.some((o) => o !== car && o.pos.distanceTo(car.pos) < 14) && attempt < 70) continue;
      break;
    }
    this.tangent(car.piece, car.s / car.piece.len, car.fwd);
    car.speed = car.cruise * 0.6;
    car.knocked = false;
    car.blocked = 0;
    car.ghost = 0;
    car.inCross = false;
    car.body.setBodyType(RAPIER.RigidBodyType.KinematicPositionBased, true);
    const yaw = Math.atan2(-car.fwd.x, -car.fwd.y);
    this.q.setFromAxisAngle(this.up, yaw);
    car.body.setTranslation({ x: car.pos.x, y: car.kind.y, z: car.pos.y }, true);
    car.body.setRotation({ x: this.q.x, y: this.q.y, z: this.q.z, w: this.q.w }, true);
    car.body.setNextKinematicTranslation({ x: car.pos.x, y: car.kind.y, z: car.pos.y });
    car.body.setNextKinematicRotation({ x: this.q.x, y: this.q.y, z: this.q.z, w: this.q.w });
  }

  // ------------------------------------------------------------- behaviour
  /** The taxi hit this body hard: let it go dynamic so it can be shoved around. */
  hit(bodyHandle: number, deltaV: number) {
    if (deltaV < cfg.knockMinDeltaV) return;
    const car = this.cars.find((c) => c.body.handle === bodyHandle);
    if (!car || car.knocked) return;
    car.knocked = true;
    car.knockTime = 0;
    car.body.setBodyType(RAPIER.RigidBodyType.Dynamic, true);
    car.body.setLinvel({ x: car.fwd.x * car.speed, y: 0, z: car.fwd.y * car.speed }, true);
    car.speed = 0;
  }

  /**
   * @param obstacles parked cars that might stand in the lane after being shoved
   */
  step(dt: number, taxiPos: THREE.Vector3, taxiFwd: THREE.Vector3, obstacles: Car[]) {
    for (const car of this.cars) {
      // keep the traffic around the player: recycle cars that drove far away (out of sight)
      if (!car.knocked && Math.hypot(car.pos.x - taxiPos.x, car.pos.y - taxiPos.z) > cfg.recycleDist && !this.visible(car.pos.x, car.pos.y, taxiPos, taxiFwd)) {
        this.respawn(car, taxiPos, cfg.respawnMinDist, cfg.respawnMaxDist, taxiFwd);
        continue;
      }
      if (car.knocked) {
        car.knockTime += dt;
        const t = car.body.translation();
        car.pos.set(t.x, t.z);
        const far = Math.hypot(t.x - taxiPos.x, t.z - taxiPos.z) > 45;
        if ((car.knockTime > cfg.knockedTime && far) || t.y < -5) this.respawn(car, taxiPos, cfg.respawnMinDist, cfg.respawnMaxDist, taxiFwd);
        continue;
      }

      // obstacle ahead → target speed
      const rx = -car.fwd.y;
      const ry = car.fwd.x;
      let limit = car.inCross && car.piece.turn ? cfg.turnSpeed : car.cruise;
      // slow down before a turn
      if (!car.inCross) {
        const toEnd = car.piece.len - car.s;
        if (toEnd < 12) limit = Math.min(limit, cfg.turnSpeed + toEnd * 0.4);
      }
      let byTaxi = false;
      let blocked = false;
      const check = (x: number, z: number, isTaxi: boolean, sameWay: boolean) => {
        const dx = x - car.pos.x;
        const dz = z - car.pos.y;
        const f = dx * car.fwd.x + dz * car.fwd.y;
        if (f <= 0.5 || f > cfg.lookAhead) return;
        const lat = Math.abs(dx * rx + dz * ry);
        if (lat > cfg.laneHalfWidth + (isTaxi ? 0.4 : 0)) return;
        // cross traffic far ahead does not stop us (avoids intersection gridlock)
        if (!sameWay && !isTaxi && f > 8) return;
        const v = Math.max(0, (f - cfg.stopGap) * 1.3);
        if (v < limit) {
          limit = v;
          if (v < 1) {
            blocked = true;
            byTaxi ||= isTaxi;
          }
        }
      };
      if (car.ghost > 0) car.ghost -= dt;
      else {
        check(taxiPos.x, taxiPos.z, true, false);
        for (const o of this.cars) {
          if (o === car) continue;
          check(o.pos.x, o.pos.y, false, o.knocked || o.fwd.dot(car.fwd) > 0.5);
        }
        for (const o of obstacles) {
          if (o.body.isSleeping()) continue; // still parked at the curb
          const t = o.body.translation();
          check(t.x, t.z, false, true);
        }
      }

      car.blocked = blocked ? car.blocked + dt : 0;
      if (blocked && byTaxi) {
        car.honkTimer -= dt;
        if (car.blocked > cfg.honkAfter && car.honkTimer <= 0) {
          car.honkTimer = 2.2 + Math.random() * 1.5;
          this.onHonk(new THREE.Vector3(car.pos.x, 1, car.pos.y));
        }
      } else car.honkTimer = 0;
      // gridlock breaker between traffic cars
      if (blocked && !byTaxi && car.blocked > 4) {
        car.ghost = 2;
        car.blocked = 0;
      }

      const a = limit > car.speed ? cfg.accel : -cfg.brake;
      car.speed += a * dt;
      if ((a > 0 && car.speed > limit) || (a < 0 && car.speed < limit)) car.speed = limit;
      car.speed = Math.max(0, car.speed);

      car.s += car.speed * dt;
      while (car.s >= car.piece.len) {
        car.s -= car.piece.len;
        if (car.inCross) this.straightPiece(car);
        else this.turnPiece(car);
        car.inCross = !car.inCross;
      }
      const t = car.s / car.piece.len;
      this.evalPiece(car.piece, t, car.pos);
      this.tangent(car.piece, t, car.fwd);
      const yaw = Math.atan2(-car.fwd.x, -car.fwd.y);
      this.q.setFromAxisAngle(this.up, yaw);
      car.body.setNextKinematicTranslation({ x: car.pos.x, y: car.kind.y, z: car.pos.y });
      car.body.setNextKinematicRotation({ x: this.q.x, y: this.q.y, z: this.q.z, w: this.q.w });
    }
  }

  sync() {
    let si = 0;
    for (const car of this.cars) {
      const t = car.body.translation();
      const r = car.body.rotation();
      this.q.set(r.x, r.y, r.z, r.w);
      this.p3.set(t.x, t.y, t.z);
      this.m4.compose(this.p3, this.q, this.one);
      (car.van ? this.vans : this.sedans).setMatrixAt(car.slot, this.m4);
      const yaw = 2 * Math.atan2(r.y, r.w);
      this.q.setFromAxisAngle(this.up, yaw);
      this.p3.set(t.x, 0.03, t.z);
      this.m4.compose(this.p3, this.q, this.p3Scale(car));
      this.shadows.setMatrixAt(si++, this.m4);
    }
    this.shadows.count = si;
    this.sedans.instanceMatrix.needsUpdate = true;
    this.vans.instanceMatrix.needsUpdate = true;
    this.shadows.instanceMatrix.needsUpdate = true;
  }

  private shadowScale = new THREE.Vector3();
  private p3Scale(car: TrafficCar) {
    return car.van ? this.shadowScale.set(1.15, 1, 1.25) : this.shadowScale.set(1, 1, 1);
  }
}

/** Boxy delivery van; white parts get tinted by the instance colour. */
function vanGeometry() {
  const m = new Merger();
  const white = 0xffffff;
  const dark = 0x2d3346;
  m.box(1.96, 1.7, 3.6, 0, 0.05, 0.7, white); // cargo box
  m.box(1.9, 1.0, 1.5, 0, -0.3, -1.85, white); // cab
  m.box(1.84, 0.55, 0.9, 0, 0.42, -1.7, dark); // windscreen block
  m.box(1.98, 0.14, 0.12, 0, -0.55, 2.52, 0xc94a4a);
  m.box(1.8, 0.14, 0.08, 0, -0.45, -2.6, 0xfff2c8);
  m.box(2.0, 0.08, 3.6, 0, 0.92, 0.7, 0xe9e2d0); // roof stripe
  for (const [x, z] of [[-0.9, -1.7], [0.9, -1.7], [-0.9, 1.6], [0.9, 1.6]]) {
    const g = new THREE.CylinderGeometry(0.42, 0.42, 0.28, 7);
    g.rotateZ(Math.PI / 2);
    m.add(g, 0x26242b, new THREE.Matrix4().makeTranslation(x, -0.65, z));
  }
  return m.build(new THREE.MeshBasicMaterial())!.geometry;
}
