import * as THREE from 'three';
import { cityConfig, cityPitch as P } from '../config/city';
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
import type { Blocker, TrafficCar } from './Traffic';

const N = cityConfig.blocks;
const B = cityConfig.blockSize;
/** Ring the pedestrians walk on: middle of the sidewalk, relative to the block centre. */
const R = B / 2 - cityConfig.sidewalkWidth / 2;
const PERIM = 8 * R;
/** Building footprint half size (pedestrians never end up inside it). */
const WALL = B / 2 - cityConfig.sidewalkWidth;
const CROSS = 2 * (B / 2 - R) + cityConfig.roadWidth;
/** Ring corners (s = k · 2R) and edge directions, counter-clockwise seen from above. */
const CORNERS: [number, number][] = [
  [-R, -R],
  [R, -R],
  [R, R],
  [-R, R],
];
const EDGES: [number, number][] = [
  [1, 0],
  [0, 1],
  [-1, 0],
  [0, -1],
];

type Mode = 'walk' | 'wait' | 'cross' | 'dodge' | 'down' | 'getup' | 'angry' | 'return';

interface Ped {
  block: [number, number];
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

const blockCenter = (i: number) => (i + 0.5) * P - (N / 2) * P;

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

  constructor(scene: THREE.Scene, count: number, taxiPos: THREE.Vector3, private roads: RoadLayout | null = null) {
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
        block: [0, 0],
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
      m.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      scene.add(m);
    }
  }

  // ---------------------------------------------------------------- routes
  private ringPoint(p: Ped, out: THREE.Vector3) {
    const s = ((p.s % PERIM) + PERIM) % PERIM;
    const k = Math.floor(s / (2 * R));
    const f = s - k * 2 * R;
    const [cx, cz] = CORNERS[k];
    const [ex, ez] = EDGES[k];
    out.set(blockCenter(p.block[0]) + cx + ex * f, cityConfig.sidewalkHeight, blockCenter(p.block[1]) + cz + ez * f);
    if (this.roads) {
      // follow the curb where a bend moved it (side n, e, s, w for edges 0..3)
      const lx = cx + ex * f;
      const lz = cz + ez * f;
      const side = (['n', 'e', 's', 'w'] as const)[k];
      const fr = k === 0 || k === 2 ? (lx + B / 2) / B : (lz + B / 2) / B;
      const e = this.roads.edgeOffset(p.block[0], p.block[1], side, fr);
      if (e !== 0) {
        if (k === 0) out.z -= e;
        else if (k === 1) out.x += e;
        else if (k === 2) out.z += e;
        else out.x -= e;
      }
    }
    return [ex * p.dir, ez * p.dir] as [number, number];
  }

  private place(p: Ped, taxiPos: THREE.Vector3, minDist: number, maxDist: number) {
    for (let attempt = 0; attempt < 40; attempt++) {
      p.block = [Math.floor(Math.random() * N), Math.floor(Math.random() * N)];
      p.s = Math.random() * PERIM;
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
    const [hx, hz] = p.dir > 0 ? EDGES[(corner + 3) % 4] : [-EDGES[corner][0], -EDGES[corner][1]];
    const ni = p.block[0] + hx;
    const nj = p.block[1] + hz;
    if (ni < 0 || nj < 0 || ni >= N || nj >= N || Math.random() > cfg.crossChance) return;
    const [cx, cz] = CORNERS[corner];
    const fx = blockCenter(p.block[0]) + cx;
    const fz = blockCenter(p.block[1]) + cz;
    // never across an overpass ramp (the road crossed runs along x when walking along z)
    if (this.roads?.onOverpass(fx + hx * CROSS * 0.5, fz + hz * CROSS * 0.5, hz !== 0 ? 'x' : 'z')) return;
    p.from.set(fx, fz);
    p.to.set(p.from.x + hx * CROSS, p.from.y + hz * CROSS);
    p.heading = [hx, hz];
    p.block = [ni, nj];
    p.mode = 'wait';
    p.t = 0;
  }

  /** Finished crossing: continue on the new block's ring in the same direction. */
  private arrive(p: Ped) {
    const lx = p.to.x - blockCenter(p.block[0]);
    const lz = p.to.y - blockCenter(p.block[1]);
    const k = CORNERS.findIndex(([cx, cz]) => Math.abs(cx - lx) < 0.5 && Math.abs(cz - lz) < 0.5);
    const [hx, hz] = p.heading;
    if (k >= 0) {
      if (EDGES[k][0] === hx && EDGES[k][1] === hz) {
        p.s = k * 2 * R + 0.01;
        p.dir = 1;
      } else {
        p.s = k * 2 * R - 0.01;
        p.dir = -1;
      }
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
          const before = Math.floor((((p.s % PERIM) + PERIM) % PERIM) / (2 * R));
          p.s += p.dir * p.speed * dt;
          const after = Math.floor((((p.s % PERIM) + PERIM) % PERIM) / (2 * R));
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
            p.block = [p.block[0] - p.heading[0], p.block[1] - p.heading[1]];
            p.dir = p.dir > 0 ? -1 : 1;
            p.mode = 'walk';
          }
          break;
        }
        case 'cross': {
          const k = Math.min(1, (p.t * cfg.crossSpeed) / CROSS);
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
    const lx = p.pos.x - blockCenter(p.block[0]);
    const lz = p.pos.z - blockCenter(p.block[1]);
    return Math.abs(lx) > B / 2 || Math.abs(lz) > B / 2;
  }

  private keepOutOfBuildings(p: Ped) {
    const cx = blockCenter(p.block[0]);
    const cz = blockCenter(p.block[1]);
    const lx = p.pos.x - cx;
    const lz = p.pos.z - cz;
    const w = WALL + 0.3;
    if (Math.abs(lx) < w && Math.abs(lz) < w) {
      if (w - Math.abs(lx) < w - Math.abs(lz)) p.pos.x = cx + Math.sign(lx) * w;
      else p.pos.z = cz + Math.sign(lz) * w;
    }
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
    const cxB = blockCenter(p.block[0]);
    const czB = blockCenter(p.block[1]);
    const tx = p.pos.x + nx * 3 - cxB;
    const tz = p.pos.z + nz * 3 - czB;
    if (Math.abs(tx) < WALL && Math.abs(tz) < WALL) {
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
