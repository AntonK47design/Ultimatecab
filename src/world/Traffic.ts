import RAPIER from '@dimforge/rapier3d-compat';
import * as THREE from 'three';
import { trafficConfig as cfg } from '../config/traffic';
import type { Car } from './ParkedCars';
import { GROUP_PROP, tagCollider } from './physics';
import { roundaboutConfig, type RoadLayout } from './RoadFeatures';
import type { NetEdge, RoadNet } from './RoadNet';
import { cityConfig } from '../config/city';
import { pickVehicle, VEHICLES, VehicleMeshes, type VehicleModel } from './vehicleModels';

/** Something a traffic car must not drive into (taxi, pedestrian on the road). */
export interface Blocker {
  x: number;
  z: number;
  half: number;
}

/**
 * A quadratic Bézier piece of the route (straight pieces use the midpoint as control),
 * or a polyline (`pts`, with running lengths `cum`) for the way round a roundabout.
 */
interface Piece {
  p0: THREE.Vector2;
  c: THREE.Vector2;
  p1: THREE.Vector2;
  len: number;
  turn: boolean;
  pts: THREE.Vector2[] | null;
  cum: number[];
}

export interface TrafficCar extends Car {
  model: VehicleModel;
  slot: number;
  shadow: number;
  /** the road the car is on (or just left, in a crossing) and the node its lane starts at */
  edge: number;
  from: number;
  /** lane of the road after the crossing ahead (chosen on entering the crossing) */
  next: THREE.Vector2[] | null;
  piece: Piece;
  s: number;
  speed: number;
  cruise: number;
  knocked: boolean;
  knockTime: number;
  blocked: number;
  ghost: number;
  inCross: boolean;
  /** taken off the road (see setActive): hidden far below the city, its body disabled */
  parked: boolean;
  honkTimer: number;
  /** road height under the car (overpass ramps) */
  h: number;
  pos: THREE.Vector2;
  fwd: THREE.Vector2;
}

/** right of direction d (x right, z down): (−dz, dx) */
const right = (d: THREE.Vector2, out = new THREE.Vector2()) => out.set(-d.y, d.x);
const v2 = () => new THREE.Vector2();
const cross = (a: THREE.Vector2, b: THREE.Vector2) => a.x * b.y - a.y * b.x;

/**
 * Moving city traffic: kinematic cars that drive in the right lane along the road
 * network, turn at intersections, queue behind each other and stop for the taxi (and honk).
 * A hard hit knocks a car loose (it becomes a dynamic body and can be shoved);
 * it gets recycled somewhere out of sight a few seconds later.
 */
export class Traffic {
  readonly cars: TrafficCar[] = [];
  onHonk: (at: THREE.Vector3) => void = () => {};
  private meshes: VehicleMeshes;
  private q = new THREE.Quaternion();
  private tmp = v2();
  private tmp2 = v2();
  private euler = new THREE.Euler();
  private ta = v2();
  private tb = v2();

  constructor(
    world: RAPIER.World,
    scene: THREE.Scene,
    count: number,
    taxiPos: THREE.Vector3,
    private net: RoadNet,
    private roads: RoadLayout | null = null,
  ) {
    this.meshes = new VehicleMeshes(VEHICLES, count, true);
    for (let k = 0; k < count; k++) {
      const model = pickVehicle(Math.random(), 'trafficWeight');
      const body = world.createRigidBody(RAPIER.RigidBodyDesc.kinematicPositionBased().setLinearDamping(0.8).setAngularDamping(1.5));
      const col = world.createCollider(
        RAPIER.ColliderDesc.cuboid(...model.half)
          .setMass(model.mass)
          .setFriction(0.9)
          .setRestitution(0.1)
          .setCollisionGroups(GROUP_PROP),
        body,
      );
      tagCollider(col, { material: 'metal', isCar: true, isTraffic: true });
      const { slot, shadow } = this.meshes.add(model, model.colors[Math.floor(Math.random() * model.colors.length)]);
      const car: TrafficCar = {
        body,
        halfLength: model.half[2],
        index: k,
        model,
        slot,
        shadow,
        edge: 0,
        from: 0,
        next: null,
        piece: { p0: v2(), c: v2(), p1: v2(), len: 1, turn: false, pts: null, cum: [] },
        s: 0,
        speed: 0,
        cruise: (cfg.cruiseSpeed + (Math.random() * 2 - 1) * cfg.speedVariation) * (model.mass > 4000 ? 0.85 : 1),
        knocked: false,
        knockTime: 0,
        blocked: 0,
        ghost: 0,
        inCross: false,
        parked: false,
        honkTimer: 0,
        h: 0,
        pos: v2(),
        fwd: v2(),
      };
      this.cars.push(car);
      this.respawn(car, taxiPos, 25, cfg.recycleDist);
    }
    this.meshes.addTo(scene);
  }

  // ------------------------------------------------------------------ route
  private setPolyline(pc: Piece, pts: THREE.Vector2[]) {
    pc.pts = pts;
    pc.p0.copy(pts[0]);
    pc.p1.copy(pts[pts.length - 1]);
    pc.cum = [0];
    for (let q = 1; q < pts.length; q++) pc.cum.push(pc.cum[q - 1] + pts[q].distanceTo(pts[q - 1]));
    pc.len = Math.max(0.1, pc.cum[pc.cum.length - 1]);
  }

  /** The right-hand lane of a road leaving node `from` (wider roads: further out). */
  private lane(e: NetEdge, from: number) {
    return this.net.lane(e, from, cfg.laneOffset * (e.width / cityConfig.roadWidth));
  }

  /** Drive down the lane of the car's road (from `car.from` to the other end). */
  private straightPiece(car: TrafficCar) {
    const lane = car.next ?? this.lane(this.net.edges[car.edge], car.from);
    car.next = null;
    this.setPolyline(car.piece, lane);
    car.piece.turn = false;
  }

  /** Turn (or go straight) through the node at the end of the current road. */
  private turnPiece(car: TrafficCar) {
    const net = this.net;
    const edge = net.edges[car.edge];
    const node = net.nodes[net.other(edge, car.from)];
    const pc = car.piece;
    const pts = pc.pts!;
    const p0 = v2().copy(pts[pts.length - 1]);
    const d = v2().subVectors(pts[pts.length - 1], pts[pts.length - 2]).normalize();
    // the ways on, each with its lane and the direction it leaves in
    // no traffic onto a raised bascule bridge or out onto a pier (a dead end)
    const open = (id: number) => {
      const o = net.edges[id];
      return !o.closed && net.nodes[net.other(o, node.id)].kind !== 'end';
    };
    const ways = node.edges
      .filter((id) => id !== edge.id && open(id))
      .map((id) => {
        const lane = this.lane(net.edges[id], node.id);
        return { id, lane, e: v2().subVectors(lane[1], lane[0]).normalize() };
      });
    let way: (typeof ways)[number];
    if (!ways.length) {
      // dead end: U-turn back down the same road
      const lane = this.lane(edge, node.id);
      way = { id: edge.id, lane, e: v2().subVectors(lane[1], lane[0]).normalize() };
    } else {
      const straight = ways.reduce((m, w) => (w.e.dot(d) > m.e.dot(d) ? w : m));
      const hasStraight = straight.e.dot(d) > 0.7;
      if (node.kind === 'overpass' || (hasStraight && Math.random() < cfg.straightChance)) way = straight;
      else {
        const turns = hasStraight ? ways.filter((w) => w !== straight) : ways;
        way = turns.length ? turns[Math.floor(Math.random() * turns.length)] : straight;
      }
    }
    const e = way.e;
    const p1 = way.lane[0];
    const n = new THREE.Vector2(node.x, node.z);
    // shape of the way through: straight on only when really in line, U-turn only when really back
    const isStraight = e.dot(d) > 0.98;
    const isRight = e.dot(right(d, this.tmp)) > 0.7;
    const isBack = e.dot(d) < -0.98;
    pc.p0.copy(p0);
    pc.p1.copy(p1);
    if (node.kind === 'roundabout') {
      // straight on, left or back: round the island; right: a wide curve past it
      const r1 = right(d, v2()).multiplyScalar(cfg.laneOffset);
      const r2 = right(e, v2()).multiplyScalar(cfg.laneOffset);
      this.roundaboutPath(pc, n, d, e, isRight ? n.clone().addScaledVector(r1.add(r2), 1.55) : null);
    } else {
      pc.pts = null;
      if (isStraight) pc.c.copy(p0).add(p1).multiplyScalar(0.5);
      else if (isBack) pc.c.copy(n).addScaledVector(d, node.r);
      else {
        // control point: where the incoming and outgoing lane lines meet
        const gap = p0.distanceTo(p1);
        const t = cross(this.tmp2.subVectors(p1, p0), e) / cross(d, e);
        const meet = this.tmp.copy(p0).addScaledVector(d, t);
        const back = v2().subVectors(p1, meet).dot(e); // the meeting point lies before p1 on the outgoing line
        if (t > 0.5 && t < gap * 1.5 && back > 0.5) pc.c.copy(meet);
        else {
          // sharp turn (the lines meet behind us): a cubic curve with the lanes' own directions at both ends
          const k = gap * 0.5;
          const a = v2().copy(p0).addScaledVector(d, k);
          const b = v2().copy(p1).addScaledVector(e, -k);
          const pts: THREE.Vector2[] = [];
          for (let q = 0; q <= 16; q++) {
            const f = q / 16;
            const g = 1 - f;
            pts.push(
              new THREE.Vector2(
                g * g * g * p0.x + 3 * g * g * f * a.x + 3 * g * f * f * b.x + f * f * f * p1.x,
                g * g * g * p0.y + 3 * g * g * f * a.y + 3 * g * f * f * b.y + f * f * f * p1.y,
              ),
            );
          }
          this.setPolyline(pc, pts);
        }
      }
      if (!pc.pts) {
        let len = 0;
        const prev = v2().copy(pc.p0);
        const cur = v2();
        for (let k = 1; k <= 8; k++) {
          this.evalPiece(pc, k / 8, cur);
          len += cur.distanceTo(prev);
          prev.copy(cur);
        }
        pc.len = Math.max(0.1, len);
      }
    }
    pc.turn = !isStraight || node.kind === 'roundabout';
    car.edge = way.id;
    car.from = node.id;
    car.next = way.lane;
  }

  /**
   * Counter-clockwise round the island (right-hand traffic): in along the lane, onto the ring,
   * off again at the exit, then smoothed. Angles are measured as atan2(x, z) round the centre.
   */
  private roundaboutPath(pc: Piece, n: THREE.Vector2, d: THREE.Vector2, e: THREE.Vector2, corner: THREE.Vector2 | null) {
    const R = roundaboutConfig.ring;
    const ang = (p: THREE.Vector2) => Math.atan2(p.x - n.x, p.y - n.y);
    // a roundabout in a wide crossing: drive straight in along the lane until close to the ring (and out the same way)
    const lead0 = pc.p0.distanceTo(n) - (R + 3);
    const lead1 = pc.p1.distanceTo(n) - (R + 3);
    const e0 = lead0 > 0 ? pc.p0.clone().addScaledVector(d, lead0) : pc.p0.clone();
    const x1 = lead1 > 0 ? pc.p1.clone().addScaledVector(e, -lead1) : pc.p1.clone();
    const a0 = ang(e0);
    let span = ang(x1) - a0;
    while (span <= 0.05) span += Math.PI * 2;
    while (span > Math.PI * 2 + 0.05) span -= Math.PI * 2;
    const m = Math.min(0.45, span * 0.3);
    let pts: THREE.Vector2[] = [pc.p0.clone(), ...(lead0 > 0 ? [e0] : []), new THREE.Vector2(e0.x + d.x * 1.2, e0.y + d.y * 1.2)];
    const steps = corner ? -1 : Math.max(1, Math.ceil((span - 2 * m) / 0.3));
    if (corner) pts.push(corner);
    for (let k = 0; k <= steps; k++) {
      const a = a0 + m + ((span - 2 * m) * k) / steps;
      pts.push(new THREE.Vector2(n.x + Math.sin(a) * R, n.y + Math.cos(a) * R));
    }
    pts.push(new THREE.Vector2(x1.x - e.x * 1.2, x1.y - e.y * 1.2), ...(lead1 > 0 ? [x1] : []), pc.p1.clone());
    // Chaikin smoothing, ends kept
    for (let it = 0; it < 3; it++) {
      const s: THREE.Vector2[] = [pts[0]];
      for (let k = 0; k < pts.length - 1; k++) {
        const a = pts[k];
        const b = pts[k + 1];
        s.push(a.clone().lerp(b, 0.25), a.clone().lerp(b, 0.75));
      }
      s.push(pts[pts.length - 1]);
      pts = s;
    }
    this.setPolyline(pc, pts);
  }

  /** Segment k of a polyline piece and the fraction f along it at parameter t. */
  private seg(pc: Piece, t: number): [number, number] {
    const target = t * pc.len;
    const cum = pc.cum;
    let k = 0;
    while (k < cum.length - 2 && cum[k + 1] < target) k++;
    const l = cum[k + 1] - cum[k];
    return [k, l > 1e-6 ? Math.min(1, Math.max(0, (target - cum[k]) / l)) : 0];
  }

  private evalPiece(pc: Piece, t: number, out: THREE.Vector2) {
    if (pc.pts) {
      const [k, f] = this.seg(pc, t);
      return out.copy(pc.pts[k]).lerp(pc.pts[k + 1], f);
    }
    const u = 1 - t;
    return out.set(u * u * pc.p0.x + 2 * u * t * pc.c.x + t * t * pc.p1.x, u * u * pc.p0.y + 2 * u * t * pc.c.y + t * t * pc.p1.y);
  }

  private tangent(pc: Piece, t: number, out: THREE.Vector2) {
    if (pc.pts) {
      // chord over ±0.5 m of the path: smooth heading, no twitch at the polyline joints
      // (past the ends the path carries straight on, so the heading matches the next piece)
      const at = (u: number, o: THREE.Vector2) => {
        const p = pc.pts!;
        const L = pc.len;
        if (u < 0) return o.subVectors(p[1], p[0]).setLength(u * L).add(p[0]);
        if (u > 1) return o.subVectors(p[p.length - 1], p[p.length - 2]).setLength((u - 1) * L).add(p[p.length - 1]);
        return this.evalPiece(pc, u, o);
      };
      const dt = 0.5 / pc.len;
      const a = at(t - dt, this.ta);
      const b = at(t + dt, this.tb);
      return out.subVectors(b, a).normalize();
    }
    const u = 1 - t;
    out.set(2 * u * (pc.c.x - pc.p0.x) + 2 * t * (pc.p1.x - pc.c.x), 2 * u * (pc.c.y - pc.p0.y) + 2 * t * (pc.p1.y - pc.c.y));
    if (out.lengthSq() < 1e-8) out.set(pc.p1.x - pc.p0.x, pc.p1.y - pc.p0.y);
    return out.normalize();
  }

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

  /**
   * How many cars drive (the rest are parked out of the world). New players start a round on an
   * empty road and the traffic fills in out of sight. Returns the number now driving.
   */
  setActive(n: number, taxiPos: THREE.Vector3, taxiFwd: THREE.Vector3) {
    n = Math.max(0, Math.min(this.cars.length, Math.floor(n)));
    for (const car of this.cars) {
      const want = car.index < n;
      if (want && car.parked) {
        car.parked = false;
        car.body.setEnabled(true);
        this.respawn(car, taxiPos, cfg.respawnMinDist, cfg.respawnMaxDist, taxiFwd);
      } else if (!want && !car.parked) {
        car.parked = true;
        car.knocked = false;
        car.speed = 0;
        car.body.setBodyType(RAPIER.RigidBodyType.KinematicPositionBased, true);
        // far away: other cars, pedestrians and the near-miss check never see it
        car.pos.set(1e5 + car.index * 50, 1e5);
        car.body.setTranslation({ x: car.pos.x, y: -500, z: car.pos.y }, false);
        car.body.setEnabled(false);
      }
    }
    return n;
  }

  /** Put a car on a random road piece away from the taxi and from other cars. */
  private respawn(car: TrafficCar, taxiPos: THREE.Vector3, minDist: number, maxDist = Infinity, fwd?: THREE.Vector3) {
    for (let attempt = 0; attempt < 80; attempt++) {
      const e = this.net.edges[Math.floor(Math.random() * this.net.edges.length)];
      if (e.closed || this.net.nodes[e.a].kind === 'end' || this.net.nodes[e.b].kind === 'end') continue;
      car.edge = e.id;
      car.from = Math.random() < 0.5 ? e.a : e.b;
      car.next = null;
      this.straightPiece(car);
      car.s = Math.random() * car.piece.len;
      this.evalPiece(car.piece, car.s / car.piece.len, car.pos);
      const dist = Math.hypot(car.pos.x - taxiPos.x, car.pos.y - taxiPos.z);
      if ((dist < minDist || dist > maxDist) && attempt < 70) continue;
      if (fwd && this.visible(car.pos.x, car.pos.y, taxiPos, fwd) && attempt < 70) continue;
      if (this.cars.some((o) => o !== car && o.pos.distanceTo(car.pos) < 10 + o.halfLength + car.halfLength) && attempt < 70) continue;
      break;
    }
    this.tangent(car.piece, car.s / car.piece.len, car.fwd);
    car.speed = car.cruise * 0.6;
    car.knocked = false;
    car.blocked = 0;
    car.ghost = 0;
    car.inCross = false;
    car.body.setBodyType(RAPIER.RigidBodyType.KinematicPositionBased, true);
    this.pose(car, true);
  }

  /** Height and nose pitch on the road (overpass ramps), then the kinematic target (or a teleport). */
  private pose(car: TrafficCar, teleport = false) {
    const alongX = Math.abs(car.fwd.x) > Math.abs(car.fwd.y);
    const R = this.roads;
    let pitch = 0;
    car.h = 0;
    if (R) {
      car.h = R.height(car.pos.x, car.pos.y, alongX);
      const ahead = R.height(car.pos.x + car.fwd.x * 1.2, car.pos.y + car.fwd.y * 1.2, alongX);
      const behind = R.height(car.pos.x - car.fwd.x * 1.2, car.pos.y - car.fwd.y * 1.2, alongX);
      pitch = Math.atan2(ahead - behind, 2.4);
    }
    const yaw = Math.atan2(-car.fwd.x, -car.fwd.y);
    this.q.setFromEuler(this.euler.set(pitch, yaw, 0, 'YXZ'));
    const p = { x: car.pos.x, y: car.model.y + car.h, z: car.pos.y };
    const r = { x: this.q.x, y: this.q.y, z: this.q.z, w: this.q.w };
    if (teleport) {
      car.body.setTranslation(p, true);
      car.body.setRotation(r, true);
    }
    car.body.setNextKinematicTranslation(p);
    car.body.setNextKinematicRotation(r);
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
   * @param walkers pedestrians crossing the road: always stopped for
   */
  step(dt: number, taxiPos: THREE.Vector3, taxiFwd: THREE.Vector3, obstacles: Car[], walkers: Blocker[] = []) {
    for (const car of this.cars) {
      if (car.parked) continue;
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
      // wide roads (expressways) are driven faster
      const wide = !car.inCross && this.net.edges[car.edge].width > cityConfig.roadWidth;
      let limit = car.inCross && car.piece.turn ? cfg.turnSpeed : car.cruise * (wide ? 1.35 : 1);
      // slow down before a turn
      if (!car.inCross) {
        const toEnd = car.piece.len - car.s;
        if (toEnd < 12) limit = Math.min(limit, cfg.turnSpeed + toEnd * 0.4);
      }
      let byTaxi = false;
      let blocked = false;
      const check = (x: number, z: number, isTaxi: boolean, sameWay: boolean, half: number, y = 0) => {
        if (Math.abs(y - car.h) > 2.5) return; // on the bridge above or the road below
        const dx = x - car.pos.x;
        const dz = z - car.pos.y;
        const f = dx * car.fwd.x + dz * car.fwd.y;
        if (f <= 0.5 || f > cfg.lookAhead + car.halfLength + half) return;
        const lat = Math.abs(dx * rx + dz * ry);
        if (lat > cfg.laneHalfWidth + (isTaxi ? 0.4 : 0)) return;
        const gap = f - car.halfLength - half;
        // cross traffic far ahead does not stop us (avoids intersection gridlock)
        if (!sameWay && !isTaxi && gap > 4) return;
        const v = Math.max(0, (gap - cfg.stopMargin) * 1.3);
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
        check(taxiPos.x, taxiPos.z, true, false, 2.25, taxiPos.y - 0.8);
        for (const o of this.cars) {
          if (o === car) continue;
          check(o.pos.x, o.pos.y, false, o.knocked || o.fwd.dot(car.fwd) > 0.5, o.halfLength, o.knocked ? o.body.translation().y - o.model.y : o.h);
        }
        for (const o of obstacles) {
          if (o.body.isSleeping()) continue; // still parked at the curb
          const t = o.body.translation();
          check(t.x, t.z, false, true, o.halfLength);
        }
      }
      // pedestrians on the crosswalk: never ghosted through
      for (const w of walkers) check(w.x, w.z, true, true, w.half);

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
      this.pose(car);
    }
  }

  /** before rendering: level of detail and view culling */
  cull(camera: THREE.Camera) {
    this.meshes.cull(camera);
  }

  sync() {
    for (const car of this.cars) this.meshes.write(car.model, car.slot, car.shadow, car.body.translation(), car.body.rotation());
    this.meshes.flag();
  }
}
