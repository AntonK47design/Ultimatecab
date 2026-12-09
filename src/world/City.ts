import RAPIER from '@dimforge/rapier3d-compat';
import * as THREE from 'three';
import { ConvexGeometry } from 'three/examples/jsm/geometries/ConvexGeometry.js';
import { cityConfig as cfg, cityPitch as P } from '../config/city';
import { palette } from '../config/palette';
import { Merger, rng } from './Merger';
import { ParkedCars } from './ParkedCars';
import { CityDecor } from './CityDecor';
import { decorConfig } from '../config/decor';
import { GROUP_STATIC, tagCollider, type ImpactMaterial, type Surface } from './physics';
import { Props } from './Props';

/** Fictional street names – avenues run north–south (constant x), streets east–west (constant z). */
const AVENUES = ['Harbor Ave', 'Maple Ave', 'Liberty Ave', 'Grand Ave', 'Union Ave', 'Park Ave', 'Pine Ave', 'Lexton Ave', 'Bayside Ave', 'River Ave', 'Ferry Ave'];
const STREETS = ['60th St', '56th St', '52nd St', '48th St', '44th St', '40th St', '36th St', '32nd St', '28th St', '24th St', 'Canal St'];

const has = (list: [number, number][], i: number, j: number) => list.some(([a, b]) => a === i && b === j);

export interface SpawnPoint {
  pos: THREE.Vector3; // on the sidewalk
  out: THREE.Vector3; // unit vector towards the road
  block: [number, number];
  address: string;
}

/**
 * Midtown: a New-York-like district of 10 × 10 blocks on a road grid with raised sidewalks.
 * Buildings get taller towards the middle (skyscraper core, billboard crossing in the centre),
 * plus a park, plazas with ramps, building sites with a crane, and an art-deco landmark tower.
 * Static geometry is merged per render chunk, so the frustum skips what is off screen.
 */
export class City {
  readonly spawnPoints: SpawnPoint[] = [];
  readonly props: Props;
  readonly cars: ParkedCars;
  readonly half: number; // half size of the drivable area
  readonly decor: CityDecor;
  /** centre of the Times-Square crossing */
  readonly timesSquare: THREE.Vector3;
  /** centres of building sites (ambience: construction noise) */
  readonly constructionSpots: THREE.Vector3[] = [];
  /** centres of park and plaza blocks (ambience: pigeons) */
  readonly parkSpots: THREE.Vector3[] = [];
  private lot = { cx: 0, cz: 0, ts: false };
  private rand = rng(cfg.seed);
  private staticM = new Merger('none', cfg.chunkSize);
  private buildingM = new Merger('facade', cfg.chunkSize);

  constructor(
    private world: RAPIER.World,
    private scene: THREE.Scene,
  ) {
    this.props = new Props(world, scene);
    this.cars = new ParkedCars(world, scene);
    this.half = (cfg.blocks / 2) * P + cfg.roadWidth / 2;
    this.decor = new CityDecor(rng(cfg.seed + 101), (w, h, d, x, y, z, rotY) => this.boxCollider(w, h, d, x, y, z, 'metal', undefined, rotY), this.staticM);
    const [ti, tj] = decorConfig.timesSquare;
    this.timesSquare = new THREE.Vector3(this.roadCoord(ti), 0, this.roadCoord(tj));
    this.build();
  }

  /** Road centre-line coordinate k (0..blocks). */
  roadCoord(k: number) {
    return k * P - (cfg.blocks / 2) * P;
  }

  blockCenter(i: number) {
    return (i + 0.5) * P - (cfg.blocks / 2) * P;
  }

  /** Ride distance in blocks (Manhattan distance / block pitch). */
  blocksBetween(a: THREE.Vector3, b: THREE.Vector3) {
    return Math.max(1, Math.round((Math.abs(a.x - b.x) + Math.abs(a.z - b.z)) / P));
  }

  // ---------------------------------------------------------------- helpers
  private staticBody(x: number, y: number, z: number, rotY = 0) {
    const q = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), rotY);
    return this.world.createRigidBody(
      RAPIER.RigidBodyDesc.fixed().setTranslation(x, y, z).setRotation({ x: q.x, y: q.y, z: q.z, w: q.w }),
    );
  }

  private boxCollider(w: number, h: number, d: number, x: number, y: number, z: number, material: ImpactMaterial, surface?: Surface, rotY = 0) {
    const c = this.world.createCollider(
      RAPIER.ColliderDesc.cuboid(w / 2, h / 2, d / 2).setCollisionGroups(GROUP_STATIC).setFriction(0.7),
      this.staticBody(x, y, z, rotY),
    );
    tagCollider(c, { material, surface });
  }

  private ramp(x: number, z: number, y0: number, width: number, length: number, height: number, rotY: number, color: number) {
    const hw = width / 2;
    const hl = length / 2;
    const pts = [
      [-hw, 0, hl], [hw, 0, hl], [-hw, 0, -hl], [hw, 0, -hl], [-hw, height, -hl], [hw, height, -hl],
    ].map(([a, b, c]) => new THREE.Vector3(a, b, c));
    const m = new THREE.Matrix4().compose(
      new THREE.Vector3(x, y0, z),
      new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), rotY),
      new THREE.Vector3(1, 1, 1),
    );
    this.staticM.add(new ConvexGeometry(pts), color, m);
    const lip = new THREE.Matrix4().multiplyMatrices(
      m,
      new THREE.Matrix4().compose(new THREE.Vector3(0, height + 0.01, -hl + 0.2), new THREE.Quaternion().setFromEuler(new THREE.Euler(Math.atan2(height, length), 0, 0)), new THREE.Vector3(1, 1, 1)),
    );
    this.staticM.add(new THREE.BoxGeometry(width, 0.05, 0.4), palette.accent, lip);
    const body = this.staticBody(x, y0, z, rotY);
    const flat = new Float32Array(pts.flatMap((p) => [p.x, p.y, p.z]));
    const c = this.world.createCollider(RAPIER.ColliderDesc.convexHull(flat)!.setCollisionGroups(GROUP_STATIC).setFriction(0.7), body);
    tagCollider(c, { material: 'concrete', surface: 'asphalt' });
  }

  private building(x0: number, x1: number, z0: number, z1: number, h: number, color: number) {
    const w = x1 - x0;
    const d = z1 - z0;
    const cx = (x0 + x1) / 2;
    const cz = (z0 + z1) / 2;
    const y0 = cfg.sidewalkHeight;
    this.buildingM.box(w, h, d, cx, y0 + h / 2, cz, color);
    // roof rim + optional setback tier for a skyline silhouette
    const roof = new THREE.Color(color).multiplyScalar(0.8);
    this.staticM.box(w + 0.3, 0.5, d + 0.3, cx, y0 + h + 0.1, cz, roof);
    if (h > 22 && this.rand() < 0.6) {
      const s = 0.55 + this.rand() * 0.2;
      const th = 4 + this.rand() * 10;
      this.buildingM.box(w * s, th, d * s, cx, y0 + h + th / 2, cz, color);
      this.staticM.box(w * s + 0.3, 0.4, d * s + 0.3, cx, y0 + h + th + 0.1, cz, roof);
    }
    // ground-floor awning in a muted accent on some shops
    if (h < 26 && this.rand() < 0.5) {
      const side = this.rand() < 0.5 ? -1 : 1;
      this.staticM.box(w * 0.7, 0.15, 1.2, cx, y0 + 3.4, cz + side * (d / 2 + 0.6), this.rand() < 0.5 ? 0x9c5a6a : 0x4f7a78);
    }
    this.boxCollider(w, h, d, cx, y0 + h / 2, cz, 'concrete');

    // facades on the block perimeter face a street: dress them up
    const edge = cfg.blockSize / 2 - cfg.sidewalkWidth - 0.05;
    const glass = color === palette.glass;
    const ts = this.lot.ts ? { x: this.timesSquare.x, z: this.timesSquare.z } : null;
    if (x1 >= this.lot.cx + edge) this.decor.facade({ n: [1, 0], c: x1, t0: z0, t1: z1, y0, h, glass }, ts);
    if (x0 <= this.lot.cx - edge) this.decor.facade({ n: [-1, 0], c: x0, t0: z0, t1: z1, y0, h, glass }, ts);
    if (z1 >= this.lot.cz + edge) this.decor.facade({ n: [0, 1], c: z1, t0: x0, t1: x1, y0, h, glass }, ts);
    if (z0 <= this.lot.cz - edge) this.decor.facade({ n: [0, -1], c: z0, t0: x0, t1: x1, y0, h, glass }, ts);
  }

  private pickBuildingColor() {
    const r = this.rand();
    if (r < 0.34) return palette.buildingLight;
    if (r < 0.62) return palette.buildingDark;
    if (r < 0.85) return palette.glass;
    return 0xd9c9b8;
  }

  // ---------------------------------------------------------------- layout
  private build() {
    const n = cfg.blocks;
    const half = this.half;
    const sw = cfg.sidewalkWidth;
    const sh = cfg.sidewalkHeight;
    const B = cfg.blockSize;

    // ground (asphalt) – covers city plus backdrop ring
    const G = half * 2 + 120;
    const flat = new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true });
    const ground = new Merger();
    ground.box(G, 1, G, 0, -0.5, 0, palette.asphalt);
    this.scene.add(ground.build(flat)!);
    this.boxCollider(G, 1, G, 0, -0.5, 0, 'concrete', 'asphalt');

    // road markings: dashed centre lines and crosswalks
    for (let k = 0; k <= n; k++) {
      const c = this.roadCoord(k);
      for (let i = 0; i < n; i++) {
        const a = this.roadCoord(i) + cfg.roadWidth / 2 + 4;
        const b = this.roadCoord(i + 1) - cfg.roadWidth / 2 - 4;
        for (let t = a; t < b; t += 6) {
          this.staticM.box(0.2, 0.02, 3, c, 0.01, t + 1.5, palette.line);
          this.staticM.box(3, 0.02, 0.2, t + 1.5, 0.01, c, palette.line);
        }
      }
      // crosswalk stripes on every approach to the intersections
      for (let j = 0; j <= n; j++) {
        const o = this.roadCoord(j);
        for (let s = -5; s <= 5; s += 1.4) {
          for (const side of [-1, 1]) {
            const d = cfg.roadWidth / 2 + 1.4;
            this.staticM.box(0.7, 0.02, 2.2, c + s, 0.012, o + side * d, palette.line);
            this.staticM.box(2.2, 0.02, 0.7, o + side * d, 0.012, c + s, palette.line);
          }
        }
      }
    }

    // blocks
    for (let i = 0; i < n; i++) {
      for (let j = 0; j < n; j++) {
        const cx = this.blockCenter(i);
        const cz = this.blockCenter(j);
        const isPark = has(cfg.parkBlocks, i, j);
        const isPlaza = has(cfg.plazaBlocks, i, j);
        const isSite = has(cfg.constructionBlocks, i, j);
        const surface: Surface = isPark ? 'grass' : 'cobble';
        const slabColor = isPark ? palette.grass : isPlaza ? 0xcbbba5 : 0xb9b2aa;
        if (isPark || isPlaza) this.parkSpots.push(new THREE.Vector3(cx, 0, cz));
        if (isSite) this.constructionSpots.push(new THREE.Vector3(cx, 0, cz));
        // sidewalk slab = curb
        this.staticM.box(B, sh, B, cx, sh / 2, cz, slabColor);
        if (isPark) {
          // paved rim around the park
          for (const [w, d, ox, oz] of [[B, sw, 0, -(B - sw) / 2], [B, sw, 0, (B - sw) / 2], [sw, B, -(B - sw) / 2, 0], [sw, B, (B - sw) / 2, 0]]) {
            this.staticM.box(w, 0.02, d, cx + ox, sh + 0.01, cz + oz, 0xb9b2aa);
          }
        }
        this.boxCollider(B, sh, B, cx, sh / 2, cz, 'concrete', surface);

        if (isPark) this.buildPark(cx, cz);
        else if (isPlaza) this.buildPlaza(cx, cz);
        else if (isSite) this.buildSite(cx, cz);
        else if (i === cfg.landmarkBlock[0] && j === cfg.landmarkBlock[1]) this.buildLandmark(cx, cz);
        else this.buildLot(cx, cz);

        this.addSpawnPoints(i, j, cx, cz);
        this.addStreetFurniture(cx, cz, isPark);
      }
    }

    // parked cars along the curbs
    for (let k = 0; k <= n; k++) {
      const c = this.roadCoord(k);
      for (let i = 0; i < n; i++) {
        const a = this.roadCoord(i) + cfg.roadWidth / 2 + 7;
        const b = this.roadCoord(i + 1) - cfg.roadWidth / 2 - 7;
        for (let t = a; t < b; t += 6.5) {
          for (const side of [-1, 1]) {
            const off = side * (cfg.roadWidth / 2 - 1.15);
            if (this.rand() < cfg.parkedCarChance) this.cars.add(c + off, t, side > 0 ? Math.PI : 0, this.rand());
            if (this.rand() < cfg.parkedCarChance) this.cars.add(t, c + off, side > 0 ? Math.PI / 2 : -Math.PI / 2, this.rand());
          }
        }
      }
    }

    // backdrop ring of buildings (also the city boundary)
    const ring = half + 2;
    for (let t = -half - 20; t < half + 20; t += 14 + this.rand() * 8) {
      const w = 12 + this.rand() * 6;
      for (const [x, z, ww, dd] of [[t, -ring - 9, w, 18], [t, ring + 9, w, 18], [-ring - 9, t, 18, w], [ring + 9, t, 18, w]]) {
        const h = 18 + this.rand() * 40;
        this.buildingM.box(ww, h, dd, x, h / 2, z, this.pickBuildingColor());
      }
    }
    for (const [w, d, x, z] of [[G, 2, 0, -ring - 1], [G, 2, 0, ring + 1], [2, G, -ring - 1, 0], [2, G, ring + 1, 0]]) {
      this.boxCollider(w, 30, d, x, 15, z, 'concrete');
    }

    // build meshes (one per render chunk and material)
    this.decor.build(this.scene); // before the static layer: decor adds its metal parts to it
    this.scene.add(this.staticM.buildChunks(flat));
    const facade = new THREE.MeshLambertMaterial({ vertexColors: true, map: windowTexture() });
    this.scene.add(this.buildingM.buildChunks(facade));
    this.cars.finish();
  }

  private buildLot(cx: number, cz: number) {
    const inner = cfg.blockSize / 2 - cfg.sidewalkWidth;
    const gap = 0.4;
    const pattern = this.rand();
    const ts = Math.abs(cx - this.timesSquare.x) < P && Math.abs(cz - this.timesSquare.z) < P;
    this.lot = { cx, cz, ts };
    // skyscraper core: taller towards the middle of the district
    const centre = Math.max(0, 1 - Math.hypot(cx, cz) / (this.half * 0.95));
    const H = () =>
      Math.max(
        ts ? decorConfig.timesSquareMinHeight : 0,
        cfg.minBuildingHeight + Math.pow(this.rand(), 1.4) * (cfg.maxBuildingHeight - cfg.minBuildingHeight) + centre * centre * cfg.centreHeightBoost * (0.4 + this.rand() * 0.6),
      );
    const x0 = cx - inner;
    const x1 = cx + inner;
    const z0 = cz - inner;
    const z1 = cz + inner;
    if (pattern < 0.2) {
      this.building(x0, x1, z0, z1, H() + 10, this.pickBuildingColor());
    } else if (pattern < 0.55) {
      const split = cx + (this.rand() - 0.5) * inner * 0.6;
      this.building(x0, split - gap, z0, z1, H(), this.pickBuildingColor());
      this.building(split + gap, x1, z0, z1, H(), this.pickBuildingColor());
    } else {
      const sx = cx + (this.rand() - 0.5) * inner * 0.5;
      const sz = cz + (this.rand() - 0.5) * inner * 0.5;
      this.building(x0, sx - gap, z0, sz - gap, H(), this.pickBuildingColor());
      this.building(sx + gap, x1, z0, sz - gap, H(), this.pickBuildingColor());
      this.building(x0, sx - gap, sz + gap, z1, H(), this.pickBuildingColor());
      this.building(sx + gap, x1, sz + gap, z1, H(), this.pickBuildingColor());
    }
  }

  /** Art-deco landmark: stepped tower with setbacks, crown rings and a needle spire (fictional). */
  private buildLandmark(cx: number, cz: number) {
    const inner = cfg.blockSize / 2 - cfg.sidewalkWidth;
    this.lot = { cx, cz, ts: false };
    const stone = 0xdcc6a2;
    const trim = 0x8c7a5f;
    // base podium = a regular building (facade decor, collider)
    this.building(cx - inner, cx + inner, cz - inner, cz + inner, 30, stone);
    let y = cfg.sidewalkHeight + 30;
    const tiers: [number, number][] = [
      [0.78, 34],
      [0.6, 26],
      [0.46, 18],
      [0.34, 12],
    ];
    for (const [s, h] of tiers) {
      const w = inner * 2 * s;
      this.buildingM.box(w, h, w, cx, y + h / 2, cz, stone);
      this.staticM.box(w + 0.6, 0.7, w + 0.6, cx, y + h, cz, trim);
      // vertical piers on each face
      for (const k of [-1, 1]) {
        for (const [ox, oz, pw, pd] of [[k * w * 0.25, w / 2, 0.8, 0.5], [k * w * 0.25, -w / 2, 0.8, 0.5], [w / 2, k * w * 0.25, 0.5, 0.8], [-w / 2, k * w * 0.25, 0.5, 0.8]]) {
          this.staticM.box(pw, h, pd, cx + ox, y + h / 2, cz + oz, 0xeadbc0);
        }
      }
      y += h;
    }
    // crown: stacked rings in gold and a needle
    for (let k = 0; k < 4; k++) {
      const r = 4.2 - k * 0.9;
      this.staticM.add(new THREE.CylinderGeometry(r * 0.85, r, 2.4, 8), k % 2 ? 0xf2c14e : 0xd9a63a, new THREE.Matrix4().makeTranslation(cx, y + 1.2 + k * 2.4, cz));
    }
    y += 9.6;
    this.staticM.add(new THREE.CylinderGeometry(0.15, 0.9, 22, 6), 0xc9cfd6, new THREE.Matrix4().makeTranslation(cx, y + 11, cz));
  }

  /** Building site: dirt ground with jump ramps, fence, stacked materials and a tower crane. */
  private buildSite(cx: number, cz: number) {
    const y = cfg.sidewalkHeight;
    const inner = cfg.blockSize / 2 - cfg.sidewalkWidth;
    const dirt = 0x9b7a55;
    this.staticM.box(inner * 2, 0.04, inner * 2, cx, y + 0.02, cz, dirt);
    // dirt ramps: drive in through the gaps in the fence and jump
    this.ramp(cx - 5, cz, y, 7, 8, 1.8, Math.PI / 2, 0x8a6b48);
    this.ramp(cx + 6, cz + 5, y, 6, 6, 1.2, -Math.PI / 2, 0x8a6b48);
    this.ramp(cx + 2, cz - 8, y, 6, 5, 1, 0, 0x8a6b48);
    // plywood fence with entrance gaps in the middle of each side
    const fence = 0xc9a66b;
    const fh = 2.4;
    const seg = inner - 4.5;
    for (const k of [-1, 1]) {
      for (const side of [-1, 1]) {
        const t = side * (4.5 + seg / 2);
        this.staticM.box(seg, fh, 0.15, cx + t, y + fh / 2, cz + k * inner, fence);
        this.boxCollider(seg, fh, 0.15, cx + t, y + fh / 2, cz + k * inner, 'wood');
        this.staticM.box(0.15, fh, seg, cx + k * inner, y + fh / 2, cz + t, fence);
        this.boxCollider(0.15, fh, seg, cx + k * inner, y + fh / 2, cz + t, 'wood');
        // orange-white stripe at the gaps
        this.staticM.box(0.3, fh + 0.2, 0.3, cx + side * 4.5, y + (fh + 0.2) / 2, cz + k * inner, palette.accent);
        this.staticM.box(0.3, fh + 0.2, 0.3, cx + k * inner, y + (fh + 0.2) / 2, cz + side * 4.5, palette.accent);
      }
    }
    // stacked pallets and pipes
    for (let k = 0; k < 5; k++) {
      const px = cx - 10 + this.rand() * 5;
      const pz = cz + 8 + this.rand() * 4;
      this.props.crate(px, y + 0.5 + (k % 2) * 1.0, pz);
    }
    for (let k = 0; k < 4; k++) this.props.cone(cx - 2 + k * 1.4, cz + 10, y);
    for (let k = 0; k < 3; k++) {
      this.staticM.add(new THREE.CylinderGeometry(0.35, 0.35, 8, 6), 0x5f6670, new THREE.Matrix4().compose(new THREE.Vector3(cx + 9, y + 0.35 + k * 0.7, cz - 4 + k * 0.2), new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), Math.PI / 2), new THREE.Vector3(1, 1, 1)));
    }
    this.boxCollider(2.2, 2.2, 8, cx + 9, y + 1.1, cz - 4, 'metal');
    // tower crane: lattice-ish mast, jib, counter jib, counterweight, cab, hook
    const yellow = 0xf2b01e;
    const mx = cx + 10;
    const mz = cz + 10;
    const mastH = 62;
    this.staticM.box(3, 1, 3, mx, y + 0.5, mz, palette.concrete);
    for (const [ox, oz] of [[-0.9, -0.9], [0.9, -0.9], [-0.9, 0.9], [0.9, 0.9]]) this.staticM.box(0.25, mastH, 0.25, mx + ox, y + mastH / 2, mz + oz, yellow);
    for (let h = 3; h < mastH; h += 3) {
      this.staticM.box(2, 0.15, 0.15, mx, y + h, mz - 0.9, yellow);
      this.staticM.box(2, 0.15, 0.15, mx, y + h, mz + 0.9, yellow);
      this.staticM.box(0.15, 0.15, 2, mx - 0.9, y + h, mz, yellow);
      this.staticM.box(0.15, 0.15, 2, mx + 0.9, y + h, mz, yellow);
    }
    this.boxCollider(2, mastH, 2, mx, y + mastH / 2, mz, 'metal');
    const top = y + mastH;
    const yaw = -Math.PI * 0.75;
    const along = (d: number) => [mx + Math.cos(yaw) * d, mz - Math.sin(yaw) * d] as const;
    const jib = (d0: number, d1: number, h: number, w: number, yy: number, col: number) => {
      const [x, z] = along((d0 + d1) / 2);
      this.staticM.box(d1 - d0, h, w, x, yy, z, col, yaw);
    };
    jib(-12, 40, 1.2, 1.2, top + 1, yellow); // jib + counter jib
    jib(-12, -6, 2.4, 2.6, top - 0.4, palette.concrete); // counterweight
    this.staticM.box(2, 2, 2, mx, top - 1, mz, 0x3c4a57); // cab
    this.staticM.box(0.8, 5, 0.8, mx, top + 3.5, mz, yellow); // tower head
    const [hx, hz] = along(26);
    this.staticM.box(0.08, 34, 0.08, hx, top - 17, hz, 0x333333); // cable
    this.staticM.box(1.2, 0.8, 0.6, hx, top - 34, hz, 0xe05a2a); // hook block
    // a steel beam hanging from the hook
    this.staticM.box(7, 0.5, 0.5, hx, top - 35.2, hz, 0xb5654a, 0.6);
  }

  private buildPark(cx: number, cz: number) {
    const y = cfg.sidewalkHeight;
    // grass hump to jump over, crossing the park
    this.ramp(cx, cz + 2.5, y, 8, 5, 1.1, 0, 0x5aa64b);
    this.ramp(cx, cz - 2.5, y, 8, 5, 1.1, Math.PI, 0x5aa64b);
    // trees
    const inner = cfg.blockSize / 2 - cfg.sidewalkWidth - 2;
    for (let k = 0; k < 14; k++) {
      const x = cx + (this.rand() * 2 - 1) * inner;
      const z = cz + (this.rand() * 2 - 1) * inner;
      if (Math.abs(x - cx) < 6 && Math.abs(z - cz) < 7) continue; // keep the hump clear
      const s = 0.8 + this.rand() * 0.5;
      const at = (h: number) => new THREE.Matrix4().makeTranslation(x, y + h, z);
      this.staticM.add(new THREE.CylinderGeometry(0.2 * s, 0.28 * s, 1.6 * s, 5), 0x7a5a3e, at(0.8 * s));
      this.staticM.add(new THREE.ConeGeometry(1.6 * s, 3.2 * s, 6), 0x4f9a48, at(2.9 * s));
      this.staticM.add(new THREE.ConeGeometry(1.2 * s, 2.4 * s, 6), 0x5fae52, at(4.1 * s));
      const c = this.world.createCollider(RAPIER.ColliderDesc.cylinder(0.9 * s, 0.3 * s).setCollisionGroups(GROUP_STATIC), this.staticBody(x, y + 0.9 * s, z));
      tagCollider(c, { material: 'wood' });
    }
  }

  private buildPlaza(cx: number, cz: number) {
    const y = cfg.sidewalkHeight;
    this.ramp(cx - 6, cz + 6, y, 6, 7, 1.4, 0, palette.buildingLight);
    this.ramp(cx + 6, cz - 6, y, 6, 7, 1.4, Math.PI, palette.buildingLight);
    this.ramp(cx + 7, cz + 7, y, 5, 4, 0.8, Math.PI / 2, palette.concrete);
    // central planter
    this.staticM.add(new THREE.CylinderGeometry(2, 2.2, 0.6, 8), palette.concrete, new THREE.Matrix4().makeTranslation(cx, y + 0.3, cz));
    this.staticM.add(new THREE.ConeGeometry(1.6, 2.6, 6), 0x4f9a48, new THREE.Matrix4().makeTranslation(cx, y + 1.9, cz));
    const c = this.world.createCollider(RAPIER.ColliderDesc.cylinder(0.3, 2.1).setCollisionGroups(GROUP_STATIC), this.staticBody(cx, y + 0.3, cz));
    tagCollider(c, { material: 'concrete' });
    for (let k = 0; k < 6; k++) this.props.cone(cx - 10 + k * 1.2, cz - 12, y);
  }

  private addSpawnPoints(i: number, j: number, cx: number, cz: number) {
    const edge = cfg.blockSize / 2 - 1.4;
    const sides: [number, number][] = [
      [1, 0],
      [-1, 0],
      [0, 1],
      [0, -1],
    ];
    for (const [ox, oz] of sides) {
      for (const along of [-9, 9]) {
        const pos = new THREE.Vector3(cx + ox * edge + (oz !== 0 ? along : 0), cfg.sidewalkHeight, cz + oz * edge + (ox !== 0 ? along : 0));
        const out = new THREE.Vector3(ox, 0, oz);
        // street this side faces + nearest cross street
        let address: string;
        if (ox !== 0) {
          const ave = AVENUES[i + (ox > 0 ? 1 : 0)];
          const street = STREETS[Math.round((pos.z + (cfg.blocks / 2) * P) / P)];
          address = `${ave} & ${street}`;
        } else {
          const street = STREETS[j + (oz > 0 ? 1 : 0)];
          const ave = AVENUES[Math.round((pos.x + (cfg.blocks / 2) * P) / P)];
          address = `${street} & ${ave}`;
        }
        this.spawnPoints.push({ pos, out, block: [i, j], address });
      }
    }
  }

  private addStreetFurniture(cx: number, cz: number, isPark: boolean) {
    const edge = cfg.blockSize / 2 - 0.7;
    const y = cfg.sidewalkHeight;
    if (this.rand() < 0.5) this.props.hydrant(cx + edge, cz + (this.rand() - 0.5) * 20, y);
    if (!isPark && this.rand() < 0.4) this.props.trashCan(cx - (this.rand() - 0.5) * 20, cz - edge, y);
  }
}

/** One window cell (3.2 m × 3.6 m): plain wall margin, window pane with a light/dark split. */
function windowTexture() {
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const g = c.getContext('2d')!;
  g.fillStyle = '#ffffff';
  g.fillRect(0, 0, 64, 64);
  g.fillStyle = '#5d6577';
  g.fillRect(12, 14, 40, 36);
  g.fillStyle = '#8f9bb0';
  g.fillRect(12, 14, 40, 12);
  g.fillStyle = '#e9e4dc';
  g.fillRect(10, 50, 44, 4);
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.magFilter = THREE.NearestFilter;
  tex.anisotropy = 4;
  return tex;
}
