import * as THREE from 'three';
import { cityConfig } from '../config/city';
import { pedestrianConfig as cfg } from '../config/pedestrians';
import { randomLook } from '../passengers/Passenger';
import { palette } from '../config/palette';
import {
  addCrowdAttributes,
  armGeometry,
  bagGeometry,
  crowdMaterial,
  hairGeometry,
  headGeometry,
  legGeometry,
  outfitOf,
  RIG,
  setCrowdColors,
  slotColors,
  torsoGeometry,
  type BodyKind,
  type HairKind,
} from './personKit';
import type { RoadLayout } from './RoadFeatures';
import type { RoadNet } from './RoadNet';
import type { Blocker, TrafficCar } from './Traffic';

const SW = cityConfig.sidewalkWidth;
/** max distance across a road to the next block's corner */
const MAX_CROSS = cityConfig.roadWidth + SW + 6;

/** The sidewalk ring of a block: corners in the middle of the sidewalk, in curb order. */
interface Ring {
  pts: THREE.Vector2[];
  /** running length at each corner (cum[n] = perimeter) */
  cum: number[];
  perim: number;
  /** unit direction of the side starting at each corner */
  dirs: THREE.Vector2[];
  curb: THREE.Vector2[];
  /** building footprint */
  wall: THREE.Vector2[];
  /** a little outside the footprint: where a diving pedestrian is pushed back to */
  keep: THREE.Vector2[];
}

/** A convex polygon moved inwards by d (sides shifted, neighbours intersected). */
function inset(poly: THREE.Vector2[], d: number) {
  const n = poly.length;
  let area = 0;
  for (let k = 0; k < n; k++) area += poly[k].x * poly[(k + 1) % n].y - poly[(k + 1) % n].x * poly[k].y;
  const sgn = area > 0 ? 1 : -1;
  // inward normal of each side
  const nor = poly.map((p, k) => {
    const q = poly[(k + 1) % n];
    return new THREE.Vector2(-(q.y - p.y), q.x - p.x).normalize().multiplyScalar(sgn);
  });
  return poly.map((p, k) => {
    const kp = (k + n - 1) % n;
    const a = nor[kp];
    const b = nor[k];
    // corner moves along the bisector so that both sides are d away
    const bis = a.clone().add(b);
    const c = 1 + a.dot(b);
    return c < 1e-6 ? p.clone().addScaledVector(b, d) : p.clone().addScaledVector(bis, d / c);
  });
}

function inside(poly: THREE.Vector2[], x: number, z: number) {
  let r = false;
  for (let k = 0, j = poly.length - 1; k < poly.length; j = k++) {
    const a = poly[k];
    const b = poly[j];
    if (a.y > z !== b.y > z && x < ((b.x - a.x) * (z - a.y)) / (b.y - a.y) + a.x) r = !r;
  }
  return r;
}

/** Push a point inside a convex polygon out across its nearest side. */
function pushOut(poly: THREE.Vector2[], pos: THREE.Vector3) {
  if (!inside(poly, pos.x, pos.z)) return;
  let best = Infinity;
  let bx = pos.x;
  let bz = pos.z;
  for (let k = 0; k < poly.length; k++) {
    const a = poly[k];
    const b = poly[(k + 1) % poly.length];
    const ex = b.x - a.x;
    const ez = b.y - a.y;
    const t = Math.max(0, Math.min(1, ((pos.x - a.x) * ex + (pos.z - a.y) * ez) / (ex * ex + ez * ez)));
    const x = a.x + ex * t;
    const z = a.y + ez * t;
    const d = Math.hypot(pos.x - x, pos.z - z);
    if (d < best) {
      best = d;
      bx = x;
      bz = z;
    }
  }
  pos.x = bx;
  pos.z = bz;
}

type Mode = 'walk' | 'wait' | 'cross' | 'dodge' | 'down' | 'getup' | 'angry' | 'return';

interface Ped {
  block: number;
  /** block the pedestrian is about to leave (to turn back while waiting to cross) */
  prev: number;
  /** ring corner reached after crossing */
  toCorner: number;
  s: number;
  dir: 1 | -1;
  speed: number;
  pos: THREE.Vector3;
  yaw: number;
  pitch: number;
  phase: number;
  scale: number;
  mode: Mode;
  t: number;
  pause: number;
  // crossing
  from: THREE.Vector2;
  to: THREE.Vector2;
  heading: [number, number];
  // dodge
  vel: THREE.Vector2;
  pitchDir: number;
  pitch0: number;
  voicePitch: number;
  // look: which instanced parts draw this pedestrian
  build: number;
  torso: [Part, number];
  hair: [Part, number];
  bag: number;
  /** head turn while waiting / looking around */
  look: number;
}

/** One instanced body part; pedestrians that use it get consecutive instance slots. */
interface Part {
  mesh: THREE.InstancedMesh;
  used: number;
}

/**
 * Pedestrians: walk around the blocks on the sidewalks, sometimes cross at the
 * crosswalks (traffic stops for them), and dive out of the way when the taxi comes
 * at them, then get up and shake a fist. They have no physics body: nobody can get hurt.
 * Drawn as 5 instanced meshes (torso, head, hair, legs, arms) for all of them.
 */
export class Pedestrians {
  readonly peds: Ped[] = [];
  /** pedestrians on the road this frame (for traffic) */
  readonly onRoad: Blocker[] = [];
  onScream: (at: THREE.Vector3, pitch: number) => void = () => {};
  onScold: (at: THREE.Vector3, pitch: number) => void = () => {};
  private legs: Part;
  private arms: Part;
  private heads: Part;
  private bags: Part;
  private blobs: THREE.InstancedMesh;
  private torsos = new Map<BodyKind, Part>();
  private hairs = new Map<HairKind, Part>();
  private parts: Part[] = [];
  private root = new THREE.Matrix4();
  private hipM = new THREE.Matrix4();
  private m = new THREE.Matrix4();
  private tmp = new THREE.Matrix4();
  private v = new THREE.Vector3();
  private e = new THREE.Euler(0, 0, 0, 'YXZ');
  private q = new THREE.Quaternion();
  private one = new THREE.Vector3(1, 1, 1);
  private screamCooldown = 0;
  private rings: Ring[];
  /** crossings: (block, corner, walking direction) → block and corner on the other side */
  private links = new Map<number, [number, number]>();

  private blocked: (x: number, z: number) => boolean = () => false;
  constructor(
    scene: THREE.Scene,
    count: number,
    taxiPos: THREE.Vector3,
    net: RoadNet,
    private roads: RoadLayout | null = null,
  ) {
    this.rings = net.blocks.map((b) => {
      const pts = inset(b.poly, SW / 2);
      const cum = [0];
      const dirs = pts.map((p, k) => {
        const q = pts[(k + 1) % pts.length];
        cum.push(cum[k] + p.distanceTo(q));
        return q.clone().sub(p).normalize();
      });
      return { pts, cum, perim: cum[pts.length], dirs, curb: b.poly, wall: inset(b.poly, SW), keep: inset(b.poly, SW - 0.3) };
    });
    // nobody walks across a raised bascule bridge
    const closed = net.edges.filter((e) => e.closed);
    const pt = new THREE.Vector2();
    const dir = new THREE.Vector2();
    this.blocked = (x, z) =>
      closed.some((e) => {
        for (let s = net.nodes[e.a].r; s <= e.len - net.nodes[e.b].r; s += 2) {
          net.at(e, s, pt, dir);
          if (Math.hypot(pt.x - x, pt.y - z) < e.width / 2 + 3) return true;
        }
        return false;
      });
    this.linkCrossings();
    const mat = crowdMaterial();
    const part = (geo: THREE.BufferGeometry, n: number): Part => {
      const mesh = new THREE.InstancedMesh(addCrowdAttributes(geo, n), mat, n);
      mesh.count = 0;
      const p = { mesh, used: 0 };
      this.parts.push(p);
      return p;
    };
    const take = (p: Part, n = 1) => {
      const i = p.used;
      p.used += n;
      p.mesh.count = p.used;
      return i;
    };
    this.legs = part(legGeometry(), count * 2);
    this.arms = part(armGeometry(), count * 2);
    this.heads = part(headGeometry(), count);
    this.bags = part(bagGeometry(), count);
    this.blobs = new THREE.InstancedMesh(
      new THREE.CircleGeometry(0.42, 10).rotateX(-Math.PI / 2),
      new THREE.MeshBasicMaterial({ color: palette.shadow, transparent: true, opacity: 0.28, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 }),
      count,
    );
    this.blobs.userData.noShadow = true;
    for (let i = 0; i < count; i++) {
      const look = randomLook();
      const o = outfitOf(look);
      const cols = slotColors(look);
      if (!this.torsos.has(o.body)) this.torsos.set(o.body, part(torsoGeometry(o.body), count));
      if (!this.hairs.has(o.hair)) this.hairs.set(o.hair, part(hairGeometry(o.hair), count));
      const torso = this.torsos.get(o.body)!;
      const hair = this.hairs.get(o.hair)!;
      const ti = take(torso);
      const hi = take(hair);
      const bi = o.bag ? take(this.bags) : -1;
      take(this.heads);
      take(this.legs, 2);
      take(this.arms, 2);
      setCrowdColors(torso.mesh.geometry, ti, cols);
      setCrowdColors(hair.mesh.geometry, hi, cols);
      setCrowdColors(this.heads.mesh.geometry, i, cols);
      if (bi >= 0) setCrowdColors(this.bags.mesh.geometry, bi, cols);
      for (const k of [0, 1]) {
        setCrowdColors(this.legs.mesh.geometry, i * 2 + k, cols);
        setCrowdColors(this.arms.mesh.geometry, i * 2 + k, cols);
      }
      const p: Ped = {
        block: 0,
        prev: 0,
        toCorner: 0,
        s: 0,
        dir: 1,
        speed: cfg.walkSpeed[0] + Math.random() * (cfg.walkSpeed[1] - cfg.walkSpeed[0]),
        pos: new THREE.Vector3(),
        yaw: 0,
        pitch: 0,
        phase: Math.random() * 10,
        scale: 0.92 + Math.random() * 0.16,
        mode: 'walk',
        t: 0,
        pause: 0,
        from: new THREE.Vector2(),
        to: new THREE.Vector2(),
        heading: [1, 0],
        vel: new THREE.Vector2(),
        pitchDir: 1,
        pitch0: 0,
        voicePitch: look.voicePitch,
        build: o.build,
        torso: [torso, ti],
        hair: [hair, hi],
        bag: bi,
        look: 0,
      };
      this.peds.push(p);
      this.place(p, taxiPos, 8, cfg.spawnMaxDist);
    }
    for (const m of [...this.parts.map((p) => p.mesh), this.blobs]) {
      m.frustumCulled = false;
      m.visible = m.count > 0;
      m.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      scene.add(m);
    }
  }

  // ---------------------------------------------------------------- routes
  /** For every ring corner and walking direction: the corner straight across the road, if any. */
  private linkCrossings() {
    const h = new THREE.Vector2();
    const t = new THREE.Vector2();
    this.rings.forEach((ring, bi) => {
      const n = ring.pts.length;
      for (let k = 0; k < n; k++) {
        for (const dir of [1, -1] as const) {
          // keep walking the way we came: along the side ending here (dir 1) or against the side starting here
          if (dir > 0) h.copy(ring.dirs[(k + n - 1) % n]);
          else h.copy(ring.dirs[k]).negate();
          let best = MAX_CROSS;
          let hit: [number, number] | null = null;
          this.rings.forEach((o, oi) => {
            if (oi === bi) return;
            o.pts.forEach((q, qk) => {
              t.subVectors(q, ring.pts[k]);
              const along = t.dot(h);
              if (along < 2 || along >= best || Math.abs(t.x * h.y - t.y * h.x) > 1) return;
              if (this.blocked((q.x + ring.pts[k].x) / 2, (q.y + ring.pts[k].y) / 2)) return;
              best = along;
              hit = [oi, qk];
            });
          });
          if (hit) this.links.set((bi * 64 + k) * 2 + (dir > 0 ? 1 : 0), hit);
        }
      }
    });
  }

  private corner(ring: Ring, s: number) {
    s = ((s % ring.perim) + ring.perim) % ring.perim;
    let k = 0;
    while (k < ring.pts.length - 1 && ring.cum[k + 1] <= s) k++;
    return k;
  }

  private ringPoint(p: Ped, out: THREE.Vector3) {
    const ring = this.rings[p.block];
    const s = ((p.s % ring.perim) + ring.perim) % ring.perim;
    const k = this.corner(ring, s);
    const f = s - ring.cum[k];
    const c = ring.pts[k];
    const e = ring.dirs[k];
    out.set(c.x + e.x * f, cityConfig.sidewalkHeight, c.y + e.y * f);
    return [e.x * p.dir, e.y * p.dir] as [number, number];
  }

  private place(p: Ped, taxiPos: THREE.Vector3, minDist: number, maxDist: number) {
    for (let attempt = 0; attempt < 40; attempt++) {
      p.block = Math.floor(Math.random() * this.rings.length);
      p.s = Math.random() * this.rings[p.block].perim;
      this.ringPoint(p, p.pos);
      const d = Math.hypot(p.pos.x - taxiPos.x, p.pos.z - taxiPos.z);
      if (d >= minDist && d <= maxDist) break;
    }
    p.dir = Math.random() < 0.5 ? 1 : -1;
    p.mode = 'walk';
    p.pitch = 0;
  }

  /** Arrived at a corner: maybe cross the road straight ahead to the next block. */
  private atCorner(p: Ped, corner: number) {
    const link = this.links.get((p.block * 64 + corner) * 2 + (p.dir > 0 ? 1 : 0));
    if (!link || Math.random() > cfg.crossChance) return;
    const from = this.rings[p.block].pts[corner];
    const to = this.rings[link[0]].pts[link[1]];
    const hx = to.x - from.x;
    const hz = to.y - from.y;
    const hl = Math.hypot(hx, hz);
    // never across an overpass ramp (the road crossed runs across the walking direction)
    if (this.roads?.onOverpass((from.x + to.x) / 2, (from.y + to.y) / 2, Math.abs(hz) > Math.abs(hx) ? 'x' : 'z')) return;
    p.from.copy(from);
    p.to.copy(to);
    p.heading = [hx / hl, hz / hl];
    p.prev = p.block;
    p.block = link[0];
    p.toCorner = link[1];
    p.mode = 'wait';
    p.t = 0;
  }

  /** Finished crossing: continue on the new block's ring in the same direction. */
  private arrive(p: Ped) {
    const ring = this.rings[p.block];
    const k = p.toCorner;
    const e = ring.dirs[k];
    if (e.x * p.heading[0] + e.y * p.heading[1] > 0.7) {
      p.s = ring.cum[k] + 0.01;
      p.dir = 1;
    } else {
      p.s = ring.cum[k] - 0.01;
      p.dir = -1;
    }
    p.mode = 'walk';
  }

  private carNear(x: number, z: number, cars: TrafficCar[]) {
    for (const c of cars) if (Math.hypot(c.pos.x - x, c.pos.y - z) < cfg.waitForCarDist + c.halfLength) return true;
    return false;
  }

  // ---------------------------------------------------------------- update
  update(dt: number, taxiPos: THREE.Vector3, taxiVel: THREE.Vector3, cars: TrafficCar[], camPos: THREE.Vector3) {
    this.onRoad.length = 0;
    this.screamCooldown -= dt;
    const tvx = taxiVel.x;
    const tvz = taxiVel.z;
    const tSpeed2 = tvx * tvx + tvz * tvz;
    for (const p of this.peds) {
      const dx = p.pos.x - taxiPos.x;
      const dz = p.pos.z - taxiPos.z;
      const dist = Math.hypot(dx, dz);

      // recycle far away pedestrians closer to the taxi
      if (dist > cfg.recycleDist && (p.mode === 'walk' || p.mode === 'wait')) {
        this.place(p, taxiPos, cfg.spawnMinDist, cfg.spawnMaxDist);
        continue;
      }

      // danger: is the taxi about to run them over?
      if (p.mode !== 'dodge' && p.mode !== 'down' && tSpeed2 > cfg.dodgeMinSpeed ** 2 && dist < 45) {
        const tc = -(dx * -tvx + dz * -tvz) / tSpeed2; // time to closest approach
        const cx = dx - tvx * tc;
        const cz = dz - tvz * tc;
        const miss = Math.hypot(cx, cz);
        if ((tc > 0 && tc < cfg.dodgeLookahead && miss < cfg.dodgeRadius) || dist < 2.6) this.dodge(p, cx, cz, tvx, tvz, tc, miss, camPos);
      }

      p.t += dt;
      switch (p.mode) {
        case 'walk':
        case 'return': {
          // a parked taxi in the way: wait, then turn around
          const ahead = this.ringPoint(p, this.v);
          if (dist < 3 && (dx * -ahead[0] + dz * -ahead[1]) > 0 && tSpeed2 < 4) {
            p.pause += dt;
            if (p.pause > 2) {
              p.dir = p.dir > 0 ? -1 : 1;
              p.pause = 0;
            }
            p.phase = 0;
            break;
          }
          p.pause = 0;
          if (p.mode === 'return') {
            // walk back onto the sidewalk ring
            this.ringPoint(p, this.v);
            const rx = this.v.x - p.pos.x;
            const rz = this.v.z - p.pos.z;
            const rd = Math.hypot(rx, rz);
            if (rd < 0.15) p.mode = 'walk';
            else {
              const st = Math.min(rd, p.speed * dt);
              p.pos.x += (rx / rd) * st;
              p.pos.z += (rz / rd) * st;
              p.yaw = Math.atan2(rx, rz);
              p.pos.y = this.groundY(p);
            }
            p.phase += dt * p.speed * 4.2;
            break;
          }
          const ring = this.rings[p.block];
          const before = this.corner(ring, p.s);
          p.s += p.dir * p.speed * dt;
          const after = this.corner(ring, p.s);
          const dir = this.ringPoint(p, p.pos);
          p.yaw = Math.atan2(dir[0], dir[1]);
          p.phase += dt * p.speed * 4.2;
          if (before !== after) this.atCorner(p, p.dir > 0 ? after : before);
          break;
        }
        case 'wait': {
          p.phase = 0;
          p.yaw = Math.atan2(p.heading[0], p.heading[1]);
          const mx = (p.from.x + p.to.x) / 2;
          const mz = (p.from.y + p.to.y) / 2;
          if (!this.carNear(mx, mz, cars) && Math.hypot(mx - taxiPos.x, mz - taxiPos.z) > 9) {
            p.mode = 'cross';
            p.t = 0;
          } else if (p.t > 7) {
            // give up and walk back the other way
            p.block = p.prev;
            p.dir = p.dir > 0 ? -1 : 1;
            p.mode = 'walk';
          }
          break;
        }
        case 'cross': {
          const k = Math.min(1, (p.t * cfg.crossSpeed) / p.from.distanceTo(p.to));
          p.pos.set(p.from.x + (p.to.x - p.from.x) * k, k > 0.08 && k < 0.92 ? 0 : cityConfig.sidewalkHeight, p.from.y + (p.to.y - p.from.y) * k);
          p.phase += dt * cfg.crossSpeed * 4;
          this.onRoad.push({ x: p.pos.x, z: p.pos.z, half: 0.6 });
          if (k >= 1) this.arrive(p);
          break;
        }
        case 'dodge': {
          const k = Math.min(1, p.t / cfg.dodgeTime);
          p.pos.x += p.vel.x * dt;
          p.pos.z += p.vel.y * dt;
          this.keepOutOfBuildings(p);
          p.pos.y = p.pitch0 + Math.sin(k * Math.PI) * cfg.dodgeHeight;
          p.pitch = p.pitchDir * k * 1.35;
          if (k >= 1) {
            p.mode = 'down';
            p.t = 0;
            p.pos.y = this.groundY(p);
          }
          break;
        }
        case 'down':
          p.pitch = p.pitchDir * 1.45;
          if (p.t > 0.55) {
            p.mode = 'getup';
            p.t = 0;
          }
          break;
        case 'getup': {
          const k = Math.min(1, p.t / 0.45);
          p.pitch = p.pitchDir * 1.45 * (1 - k);
          if (k >= 1) {
            p.mode = 'angry';
            p.t = 0;
            // face where the taxi went
            p.yaw = Math.atan2(taxiPos.x - p.pos.x, taxiPos.z - p.pos.z);
            if (Math.random() < 0.7 && camPos.distanceTo(p.pos) < 30) this.onScold(p.pos, p.voicePitch);
          }
          break;
        }
        case 'angry':
          if (p.t > 1.2) {
            p.mode = 'return';
            p.t = 0;
          }
          break;
      }
      if (p.mode !== 'cross' && p.mode !== 'wait' && this.onRoadArea(p)) this.onRoad.push({ x: p.pos.x, z: p.pos.z, half: 0.6 });
    }
    this.render();
  }

  private groundY(p: Ped) {
    return this.onRoadArea(p) ? 0 : cityConfig.sidewalkHeight;
  }

  private onRoadArea(p: Ped) {
    return !inside(this.rings[p.block].curb, p.pos.x, p.pos.z);
  }

  private keepOutOfBuildings(p: Ped) {
    pushOut(this.rings[p.block].keep, p.pos);
  }

  /** Dive sideways out of the taxi's path. (cx, cz) = offset from the taxi's line to the ped. */
  private dodge(p: Ped, cx: number, cz: number, tvx: number, tvz: number, tc: number, miss: number, camPos: THREE.Vector3) {
    const sp = Math.hypot(tvx, tvz) || 1;
    // perpendicular to the taxi's motion, away from its line
    let nx = -tvz / sp;
    let nz = tvx / sp;
    if (nx * cx + nz * cz < 0) {
      nx = -nx;
      nz = -nz;
    }
    // don't jump into a wall: if that side is a building, take the other side
    if (inside(this.rings[p.block].wall, p.pos.x + nx * 3, p.pos.z + nz * 3)) {
      nx = -nx;
      nz = -nz;
    }
    // fast enough to be clear of the taxi's line before it arrives (last-moment dive)
    const need = Math.max(0, cfg.dodgeClear - miss);
    const v = Math.min(cfg.dodgeMaxSpeed, Math.max(cfg.dodgeSpeed, need / Math.max(0.2, tc)));
    p.vel.set(nx * v, nz * v);
    p.mode = 'dodge';
    p.t = 0;
    p.pitch0 = p.pos.y;
    p.yaw = Math.atan2(nx, nz);
    p.pitchDir = 1;
    if (this.screamCooldown <= 0 && camPos.distanceTo(p.pos) < 35) {
      this.screamCooldown = 0.7;
      this.onScream(p.pos, p.voicePitch);
    }
  }

  // ---------------------------------------------------------------- render
  private render() {
    const pi = Math.PI;
    this.peds.forEach((p, i) => {
      // root: feet position, yaw, pitch about the hips (dives)
      this.e.set(p.pitch, p.yaw, 0, 'YXZ');
      this.q.setFromEuler(this.e);
      this.v.set(p.scale, p.scale, p.scale);
      this.root.compose(this.tmpPos(p.pos.x, p.pos.y + 0.9 * p.scale, p.pos.z), this.q, this.v);
      this.root.multiply(this.tmp.makeTranslation(0, -0.9, 0));

      const walking = p.mode === 'walk' || p.mode === 'cross' || p.mode === 'return';
      const sw = walking ? Math.sin(p.phase) * 0.55 : 0;
      const bob = walking ? Math.abs(Math.cos(p.phase)) * 0.045 : 0;
      // hips: forward lean when walking, a little counter-twist to the stride
      let lean = walking ? 0.06 : 0;
      let twist = sw * 0.14;
      let roll = 0;
      let headX = 0;
      let headY = 0;
      let legL = sw;
      let legR = -sw;
      let armL = -sw * 0.8;
      let armR = sw * 0.8;
      let raiseL = -0.07;
      let raiseR = 0.07;
      if (p.mode === 'dodge' || p.mode === 'down') {
        armL = armR = -pi * 0.9; // arms forward, superhero dive
        raiseL = -0.25;
        raiseR = 0.25;
        legL = 0.25;
        legR = 0.45;
        headX = -0.5;
      } else if (p.mode === 'getup') {
        armL = armR = -0.6;
        legL = -0.4;
      } else if (p.mode === 'angry') {
        armR = -pi * 0.85 + Math.sin(p.t * 22) * 0.25; // shaking fist
        raiseR = 0.2;
        armL = -0.3;
        raiseL = -0.45; // other hand on the hip
        lean = -0.08;
        headX = -0.12;
        roll = Math.sin(p.t * 22) * 0.03;
      } else if (p.mode === 'wait') {
        // at the curb: weight on one leg, looking left and right
        const sway = Math.sin(p.t * 1.4 + p.phase);
        roll = 0.04 * sway;
        headY = Math.sin(p.t * 1.6 + p.phase) * 0.7;
        raiseL = -0.04;
        raiseR = 0.04;
      }
      // hips pivot
      this.e.set(lean, twist, roll, 'XYZ');
      this.q.setFromEuler(this.e);
      this.hipM.compose(this._t2.set(0, RIG.hip + bob, 0), this.q, this.one).premultiply(this.root);
      const w = p.build;
      this.scaled(p.torso[0].mesh, p.torso[1], this.hipM, w);
      if (p.bag >= 0) this.scaled(this.bags.mesh, p.bag, this.hipM, w);
      // head rides on the hips
      this.at(this.heads.mesh, i, this.hipM, 0, RIG.neckY, 0, headX, headY, 0);
      this.at(p.hair[0].mesh, p.hair[1], this.hipM, 0, RIG.neckY, 0, headX, headY, 0);
      this.at(this.arms.mesh, i * 2, this.hipM, -RIG.shoulderX * w, RIG.shoulderY, 0, armL, 0, raiseL);
      this.at(this.arms.mesh, i * 2 + 1, this.hipM, RIG.shoulderX * w, RIG.shoulderY, 0, armR, 0, raiseR);
      this.at(this.legs.mesh, i * 2, this.root, -RIG.legX, RIG.hip + bob, 0, legL, 0, 0);
      this.at(this.legs.mesh, i * 2 + 1, this.root, RIG.legX, RIG.hip + bob, 0, legR, 0, 0);
      // blob shadow stays on the ground under the body
      const gy = this.groundY(p) + 0.025;
      const s = p.scale * (p.mode === 'dodge' ? 1 - Math.min(0.4, (p.pos.y - gy) * 0.4) : 1);
      this.m.makeScale(s, 1, s).setPosition(p.pos.x, gy, p.pos.z);
      this.blobs.setMatrixAt(i, this.m);
    });
    for (const p of this.parts) p.mesh.instanceMatrix.needsUpdate = true;
    this.blobs.instanceMatrix.needsUpdate = true;
  }

  private scaled(mesh: THREE.InstancedMesh, idx: number, parent: THREE.Matrix4, w: number) {
    this.m.makeScale(w, 1, w).premultiply(parent);
    mesh.setMatrixAt(idx, this.m);
  }

  private _p = new THREE.Vector3();
  private tmpPos(x: number, y: number, z: number) {
    return this._p.set(x, y, z);
  }

  private _e2 = new THREE.Euler();
  private _q2 = new THREE.Quaternion();
  private _t2 = new THREE.Vector3();
  /** part matrix = parent · T(x, y, z) · R(rx, ry, rz) */
  private at(mesh: THREE.InstancedMesh, idx: number, parent: THREE.Matrix4, x: number, y: number, z: number, rx: number, ry: number, rz: number) {
    this._e2.set(rx, ry, rz, 'YXZ');
    this._q2.setFromEuler(this._e2);
    this.m.compose(this._t2.set(x, y, z), this._q2, this.one);
    this.m.premultiply(parent);
    mesh.setMatrixAt(idx, this.m);
  }
}
