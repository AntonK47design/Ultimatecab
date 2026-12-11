import RAPIER from '@dimforge/rapier3d-compat';
import * as THREE from 'three';
import { rules } from '../config/rules';
import { ConvexGeometry } from 'three/examples/jsm/geometries/ConvexGeometry.js';
import { cityConfig as cfg, cityPitch as P } from '../config/city';
import { palette } from '../config/palette';
import { trafficConfig } from '../config/traffic';
import { facadeMaterial, glassMaterial } from './facadeTex';
import { Merger, rng } from './Merger';
import { ParkedCars } from './ParkedCars';
import { CityDecor } from './CityDecor';
import { DistrictDress } from './DistrictDress';
import { decorConfig } from '../config/decor';
import { dname } from '../ui/i18n';
import { GROUP_STATIC, tagCollider, type ImpactMaterial, type Surface } from './physics';
import { Props } from './Props';
import { bendConfig, bump, overpassConfig as OP, overpassProfile, RoadLayout, roundaboutConfig as RB, type Overpass, type RoadSeg } from './RoadFeatures';
import { insetPolygon, RoadNet, type NetBlock, type NetEdge, type NetNode } from './RoadNet';

/** Water inside the city: quay walk width, water level, bed, bascule gap and leaf height, pier kicker height (m). */
const WATER = { quay: 2.5, level: -1.1, bed: -3, gap: 9, leaf: 2.2, kicker: 1.7 };
import { districts, type District, type DistrictId } from '../config/districts';


function pointInPoly(poly: THREE.Vector2[], x: number, z: number) {
  let r = false;
  for (let k = 0, j = poly.length - 1; k < poly.length; j = k++) {
    const a = poly[k];
    const b = poly[j];
    if (a.y > z !== b.y > z && x < ((b.x - a.x) * (z - a.y)) / (b.y - a.y) + a.x) r = !r;
  }
  return r;
}
const areaOf = (poly: THREE.Vector2[]) => poly.reduce((s, p, k) => s + p.x * poly[(k + 1) % poly.length].y - poly[(k + 1) % poly.length].x * p.y, 0) / 2;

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
  /** water outlines inside the city (x, z), and the gaps of raised bascule bridges */
  readonly waterHoles: THREE.Vector2[][] = [];
  readonly basculeGaps: THREE.Vector2[][] = [];
  readonly decor: CityDecor;
  /** centre of the Times-Square crossing */
  readonly timesSquare: THREE.Vector3;
  /** centres of building sites (ambience: construction noise) */
  readonly constructionSpots: THREE.Vector3[] = [];
  /** centres of park and plaza blocks (ambience: pigeons) */
  readonly parkSpots: THREE.Vector3[] = [];
  private lot = { cx: 0, cz: 0, ts: false };
  private rand: () => number;
  /** tunnel gates at the city edge to the other districts (open = unlocked) */
  readonly portals: { pos: THREE.Vector3; out: THREE.Vector3; to: DistrictId; open: boolean }[] = [];
  /** places a tourist wants to see (touched within `radius`) */
  readonly sights: { pos: THREE.Vector3; radius: number }[] = [];
  /** landmark position (ambience centre outside Midtown) */
  readonly landmarkPos: THREE.Vector3;
  /** roundabouts and rounded corners of this district */
  readonly roads: RoadLayout;
  /** the road network: traffic, pedestrians and the minimap run on it */
  readonly net: RoadNet;
  private staticM = new Merger('none', cfg.chunkSize);
  private buildingM = new Merger('facade', cfg.chunkSize);
  /** shiny curtain-wall towers (Financial District) */
  private glassM = new Merger('facade', cfg.chunkSize);
  /** unlit glowing parts: bulbs, lamps, aircraft lights */
  private glowM = new Merger('none', cfg.chunkSize);
  private dress: DistrictDress;

  constructor(
    private world: RAPIER.World,
    private scene: THREE.Scene,
    readonly district: District,
    private isOpen: (d: District) => boolean = () => true,
  ) {
    const d = district;
    this.rand = rng(d.seed);
    Object.assign(decorConfig, { shopSignChance: d.shopSignChance, fireEscapeChance: d.fireEscapeChance, scaffoldChance: d.scaffoldChance });
    this.props = new Props(world, scene);
    this.cars = new ParkedCars(world, scene);
    this.half = (cfg.blocks / 2) * P + cfg.roadWidth / 2;
    this.decor = new CityDecor(rng(d.seed + 101), (w, h, d, x, y, z, rotY) => this.boxCollider(w, h, d, x, y, z, 'metal', undefined, rotY), this.staticM, d.theme, this.buildingM, this.glowM);
    this.dress = new DistrictDress({
      district: d,
      scene,
      staticM: this.staticM,
      glowM: this.glowM,
      rand: rng(d.seed + 202),
      box: (w, h, dd, x, y, z, mat, rotY) => this.boxCollider(w, h, dd, x, y, z, mat, undefined, rotY),
      cyl: (hh, r, x, y, z, mat) => {
        const c = this.world.createCollider(RAPIER.ColliderDesc.cylinder(hh, r).setCollisionGroups(GROUP_STATIC), this.staticBody(x, y, z));
        tagCollider(c, { material: mat });
      },
      piece: (w, h, dd, x, y, z, color, yaw, pitch, roll) => this.piece(w, h, dd, x, y, z, color, yaw, pitch, roll),
      lamp: (style, x, y, z, rotY) => this.props.lamp(style, x, y, z, rotY),
      mast: (kind, x, y, z, rotY) => this.props.mast(kind, x, y, z, rotY),
      half: this.half,
      ring: this.half + 2,
    });
    this.decor.extraUpdate = (dt) => this.dress.update(dt);
    const [ti, tj] = decorConfig.timesSquare;
    this.timesSquare = new THREE.Vector3(this.roadCoord(ti), 0, this.roadCoord(tj));
    this.roads = new RoadLayout(d);
    this.net = d.network ? RoadNet.fromSpec(d.network) : RoadNet.grid(d, this.roads);
    const centreOf = (b: NetBlock) => b.poly.reduce((c, p) => c.add(new THREE.Vector3(p.x, 0, p.y)), new THREE.Vector3()).divideScalar(b.poly.length);
    const landmark = this.net.blocks.find((b) => b.kind === 'landmark');
    this.landmarkPos = d.network && landmark ? centreOf(landmark) : new THREE.Vector3(this.blockCenter(d.landmarkBlock[0]), 0, this.blockCenter(d.landmarkBlock[1]));
    this.build();
    const bc = (b: [number, number]) => new THREE.Vector3(this.blockCenter(b[0]), 0, this.blockCenter(b[1]));
    const R = rules.touristRadius;
    this.sights.push({ pos: this.landmarkPos.clone(), radius: R });
    if (d.network) {
      for (const b of this.net.blocks) if (b.kind === 'plaza' || b.kind === 'park') this.sights.push({ pos: centreOf(b), radius: b.kind === 'park' ? R * 1.6 : R });
    } else for (const b of d.plazaBlocks) this.sights.push({ pos: bc(b), radius: R });
    if (!d.network && d.parkBlocks.length) {
      const c = new THREE.Vector3();
      for (const b of d.parkBlocks) c.add(bc(b));
      this.sights.push({ pos: c.divideScalar(d.parkBlocks.length), radius: d.parkBlocks.length > 1 ? R * 1.6 : R });
    }
    this.sights.push({ pos: this.timesSquare.clone(), radius: rules.touristRadiusRoad });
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
    this.staticM.addBox(width, 0.05, 0.4, palette.accent, lip);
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
    const glass = color === palette.glass || this.district.glassColors.includes(color);
    const body = glass && this.district.glassColors.length ? this.glassM : this.buildingM;
    body.box(w, h, d, cx, y0 + h / 2, cz, color);
    // roof rim + optional setback tier for a skyline silhouette
    const roof = new THREE.Color(color).multiplyScalar(0.8);
    this.staticM.box(w + 0.3, 0.5, d + 0.3, cx, y0 + h + 0.1, cz, roof);
    if (h > 22 && this.rand() < 0.6) {
      const s = 0.55 + this.rand() * 0.2;
      const th = 4 + this.rand() * 10;
      body.box(w * s, th, d * s, cx, y0 + h + th / 2, cz, color);
      this.staticM.box(w * s + 0.3, 0.4, d * s + 0.3, cx, y0 + h + th + 0.1, cz, roof);
      this.dress.roof(cx, cz, w * s, d * s, y0 + h + th + 0.3, h + th, color);
    } else this.dress.roof(cx, cz, w, d, y0 + h + 0.35, h, color);
    // wooden water tank on low roofs (NY rooftop classic)
    if (h < 26 && w > 7 && d > 7 && this.rand() < this.district.waterTanks) this.waterTank(cx + (this.rand() - 0.5) * w * 0.4, y0 + h + 0.35, cz + (this.rand() - 0.5) * d * 0.4);
    // ground-floor awning in a muted accent on some shops
    if (h < 26 && this.district.theme !== 'brownstone' && this.rand() < 0.5) {
      const side = this.rand() < 0.5 ? -1 : 1;
      this.staticM.box(w * 0.7, 0.15, 1.2, cx, y0 + 3.4, cz + side * (d / 2 + 0.6), this.rand() < 0.5 ? 0x9c5a6a : 0x4f7a78);
    }
    this.boxCollider(w, h, d, cx, y0 + h / 2, cz, 'concrete');

    // facades on the block perimeter face a street: dress them up
    const edge = cfg.blockSize / 2 - cfg.sidewalkWidth - 0.05;
    const ts = this.lot.ts ? { x: this.timesSquare.x, z: this.timesSquare.z } : null;
    if (x1 >= this.lot.cx + edge) this.decor.facade({ n: [1, 0], c: x1, t0: z0, t1: z1, y0, h, glass, color }, ts);
    if (x0 <= this.lot.cx - edge) this.decor.facade({ n: [-1, 0], c: x0, t0: z0, t1: z1, y0, h, glass, color }, ts);
    if (z1 >= this.lot.cz + edge) this.decor.facade({ n: [0, 1], c: z1, t0: x0, t1: x1, y0, h, glass, color }, ts);
    if (z0 <= this.lot.cz - edge) this.decor.facade({ n: [0, -1], c: z0, t0: x0, t1: x1, y0, h, glass, color }, ts);
  }

  private pickBuildingColor() {
    const D = this.district;
    if (D.glassColors.length && this.rand() < D.glassShare) return D.glassColors[Math.floor(this.rand() * D.glassColors.length)];
    const cs = D.colors;
    let r = this.rand() * cs.reduce((a, [, w]) => a + w, 0);
    for (const [c, w] of cs) if ((r -= w) <= 0) return c;
    return cs[0][0];
  }

  private waterTank(x: number, y: number, z: number) {
    const wood = 0x8a6a4a;
    for (const [ox, oz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) this.staticM.box(0.18, 2, 0.18, x + ox * 1.1, y + 1, z + oz * 1.1, 0x3a3742);
    this.staticM.add(new THREE.CylinderGeometry(1.6, 1.6, 2.8, 8), wood, new THREE.Matrix4().makeTranslation(x, y + 3.4, z));
    for (const hy of [2.6, 3.6, 4.4]) this.staticM.add(new THREE.CylinderGeometry(1.64, 1.64, 0.1, 8), 0x3a3742, new THREE.Matrix4().makeTranslation(x, y + hy, z));
    this.staticM.add(new THREE.ConeGeometry(1.75, 1.1, 8), 0x6b5038, new THREE.Matrix4().makeTranslation(x, y + 5.35, z));
  }

  // ---------------------------------------------------------------- layout
  private build() {
    const half = this.half;

    // ground (the district's road surface) – covers city plus backdrop ring
    const G = half * 2 + 120;
    const flat = new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true });
    // water inside the city (canals, basins): holes in the ground behind a quay walk, and the gap of a raised bascule bridge
    const net0 = this.net;
    for (const b of net0.blocks) if (b.kind === 'water') this.waterHoles.push(insetPolygon(b.poly, WATER.quay));
    for (const e of net0.edges) if (e.closed) this.basculeGaps.push(this.basculeGap(e));
    const holes = [...this.waterHoles, ...this.basculeGaps];
    this.scene.add(this.dress.ground(G, holes));
    if (holes.length) this.groundWithHoles(G, holes);
    else this.boxCollider(G, 1, G, 0, -0.5, 0, 'concrete', this.district.road);

    // road markings: dashed centre lines and crosswalks, along every road of the network
    const net = this.net;
    const pt = new THREE.Vector2();
    const dir = new THREE.Vector2();
    for (const e of net.edges) {
      const s0 = net.nodes[e.a].r;
      const s1 = e.len - net.nodes[e.b].r;
      if (!e.median) {
        for (let t = s0 + 4; t < s1 - 4; t += 6) {
          net.at(e, t + 1.5, pt, dir);
          this.staticM.box(0.2, 0.02, 3, pt.x, 0.01, pt.y, palette.line, Math.atan2(dir.x, dir.y));
        }
      }
      // crosswalk stripes across both ends
      for (const end of [s0 + 1.4, s1 - 1.4]) {
        net.at(e, end, pt, dir);
        const hw = e.width / 2 - 2;
        for (let l = -hw; l <= hw + 0.01; l += (2 * hw) / Math.round((2 * hw) / 1.4)) this.staticM.box(0.7, 0.02, 2.2, pt.x - dir.y * l, 0.012, pt.y + dir.x * l, palette.line, Math.atan2(dir.x, dir.y));
      }
    }

    // medians
    for (const m of this.roads.medians) this.buildMedian(m);

    // blocks
    let hole = 0;
    for (const b of net.blocks) {
      if (b.cell) this.gridBlock(b.cell[0], b.cell[1]);
      else if (b.kind === 'water') this.waterBlock(b, this.waterHoles[hole++]);
      else this.polyBlock(b);
    }
    for (const e of net.edges) if (e.closed) this.buildBascule(e);
    for (const n of net.nodes) if (n.kind === 'end' && this.waterHoles.length) this.pierRamp(n);

    for (const n of this.net.nodes) {
      if (n.kind !== 'roundabout') continue;
      // entry directions: a car arrives against the direction each road leaves the node in
      const entries = n.edges.map((id) => {
        const e = this.net.edges[id];
        const q = e.a === n.id ? e.pts[1] : e.pts[e.pts.length - 2];
        const l = Math.hypot(q.x - n.x, q.y - n.z);
        return [(n.x - q.x) / l, (n.z - q.y) / l] as [number, number];
      });
      this.buildRoundabout(n.x, n.z, entries, n.r);
    }
    for (const o of this.roads.overpasses) this.buildOverpass(o);
    // no passengers on the sidewalks along a ramp: the taxi cannot reach the curb there
    for (let k = this.spawnPoints.length - 1; k >= 0; k--) {
      const sp = this.spawnPoints[k].pos;
      if (this.roads.onOverpass(sp.x - this.spawnPoints[k].out.x * 3.2, sp.z - this.spawnPoints[k].out.z * 3.2)) this.spawnPoints.splice(k, 1);
    }

    // parked cars along the curbs
    const pc = this.district.parkedCarChance;
    const ea = this.district.elevatedAvenue;
    for (const e of net.edges) {
      if (e.median || e.width > cfg.roadWidth || e.closed || net.nodes[e.a].kind === 'end' || net.nodes[e.b].kind === 'end') continue; // no parking on islands' roads, expressways, bridges up or piers
      const s1 = e.len - net.nodes[e.b].r - 7;
      for (let t = net.nodes[e.a].r + 7; t < s1; t += 6.5) {
        net.at(e, t, pt, dir);
        if (ea >= 0 && Math.abs(dir.x) < 0.1 && Math.abs(pt.x - this.roadCoord(ea)) < 1) continue; // under the elevated railway
        for (const side of [-1, 1]) {
          const off = side * (e.width / 2 - 1.15);
          const x = pt.x - dir.y * off;
          const z = pt.y + dir.x * off;
          if (this.waterHoles.length && this.inWater(x - dir.y * side * 6, z + dir.x * side * 6)) continue; // not along a quay
          if (this.rand() < pc && !this.roads.onOverpass(x, z)) this.cars.add(x, z, Math.atan2(dir.x, dir.y) + (side > 0 ? 0 : Math.PI), this.rand());
        }
      }
    }

    // backdrop ring of buildings (also the city boundary)
    const ring = half + 2;
    for (let t = -half - 20; t < half + 20; t += 14 + this.rand() * 8) {
      const w = 12 + this.rand() * 6;
      for (const [x, z, ww, dd] of [[t, -ring - 9, w, 18], [t, ring + 9, w, 18], [-ring - 9, t, 18, w], [ring + 9, t, 18, w]]) {
        if (this.district.theme === 'harbor' && z > ring) continue; // the quay and the water
        const [rh0, rh1] = this.district.ringHeight;
        const h = rh0 + this.rand() * (rh1 - rh0);
        this.buildingM.box(ww, h, dd, x, h / 2, z, this.pickBuildingColor());
      }
    }
    for (const [w, d, x, z] of [[G, 2, 0, -ring - 1], [G, 2, 0, ring + 1], [2, G, -ring - 1, 0], [2, G, ring + 1, 0]]) {
      this.boxCollider(w, 30, d, x, 15, z, 'concrete');
    }

    this.dress.centre(this.district.network ? 34 : 44);
    this.dress.waterfront();
    const el = this.district.network?.elevated;
    if (el) {
      const st = this.district.network!.strokes.find((x) => x.name === el);
      if (st) this.buildElevatedAlong(st.pts.map(([x, z]) => new THREE.Vector2(x, z)));
    } else if (this.district.elevatedAvenue >= 0) this.buildElevated(this.roadCoord(this.district.elevatedAvenue));

    // tunnel gates to the other districts at the ends of the middle avenue / street (north, east, west)
    const sides: [number, number][] = [[0, -1], [1, 0], [-1, 0]];
    districts
      .filter((d) => d.id !== this.district.id)
      .forEach((d, i) => this.buildPortal(sides[i], d, ring));

    // build meshes (one per render chunk and material)
    this.decor.build(this.scene); // before the static layer: decor adds its metal parts to it
    this.scene.add(this.staticM.buildChunks(flat));
    this.scene.add(this.buildingM.buildChunks(facadeMaterial()));
    this.scene.add(this.glassM.buildChunks(glassMaterial(palette.skyTop, palette.skyBottom)));
    this.scene.add(this.glowM.buildChunks(new THREE.MeshBasicMaterial({ vertexColors: true })));
    this.cars.finish();
  }

  // ------------------------------------------------------------ polygon blocks
  /** Flat solid from a ground outline (any simple polygon): mesh and a trimesh collider. */
  private slab(poly: THREE.Vector2[], y0: number, h: number, color: number, surface?: Surface, holes: THREE.Vector2[][] = []) {
    const shape = new THREE.Shape(poly.map((p) => new THREE.Vector2(p.x, p.y)));
    for (const hl of holes) shape.holes.push(new THREE.Path(hl.map((p) => new THREE.Vector2(p.x, p.y))));
    // shape (x, z) → extruded along +z, turned so the extrusion points down
    const geo = new THREE.ExtrudeGeometry(shape, { depth: h, bevelEnabled: false }).rotateX(Math.PI / 2).translate(0, y0 + h, 0);
    const pos = geo.getAttribute('position');
    const verts = new Float32Array(pos.array as ArrayLike<number>);
    const idx = new Uint32Array(pos.count).map((_, k) => k);
    this.staticM.add(geo, color);
    if (surface === undefined) return;
    const c = this.world.createCollider(RAPIER.ColliderDesc.trimesh(verts, idx).setCollisionGroups(GROUP_STATIC).setFriction(0.7), this.staticBody(0, 0, 0));
    tagCollider(c, { material: 'concrete', surface });
  }

  /** The ground's collider with holes cut for the water (and a bed below, where a taxi that falls in lands). */
  private groundWithHoles(G: number, holes: THREE.Vector2[][]) {
    const shape = new THREE.Shape([new THREE.Vector2(-G / 2, -G / 2), new THREE.Vector2(G / 2, -G / 2), new THREE.Vector2(G / 2, G / 2), new THREE.Vector2(-G / 2, G / 2)]);
    for (const h of holes) shape.holes.push(new THREE.Path(h.map((p) => new THREE.Vector2(p.x, p.y))));
    const geo = new THREE.ExtrudeGeometry(shape, { depth: 1, bevelEnabled: false, curveSegments: 1 }).rotateX(Math.PI / 2);
    const pos = geo.getAttribute('position');
    const c = this.world.createCollider(
      RAPIER.ColliderDesc.trimesh(new Float32Array(pos.array as ArrayLike<number>), new Uint32Array(pos.count).map((_, k) => k)).setCollisionGroups(GROUP_STATIC).setFriction(0.7),
      this.staticBody(0, 0, 0),
    );
    tagCollider(c, { material: 'concrete', surface: this.district.road });
    geo.dispose();
    this.boxCollider(G, 1, G, 0, WATER.bed - 0.5, 0, 'concrete', 'cobble');
  }

  /** Is (x, z) over open water (a canal, the basin or a bridge gap)? */
  inWater(x: number, z: number) {
    return [...this.waterHoles, ...this.basculeGaps].some((h) => pointInPoly(h, x, z));
  }

  /** Where a taxi fished out of the water is put back: the nearest lane of an open road, facing along it. */
  rescue(x: number, z: number) {
    const net = this.net;
    const p = new THREE.Vector2();
    const d = new THREE.Vector2();
    let best = { x: 0, z: 0, yaw: 0, dist: Infinity };
    for (const e of net.edges) {
      if (e.closed || net.nodes[e.a].kind === 'end' || net.nodes[e.b].kind === 'end') continue;
      const s0 = net.nodes[e.a].r + 3;
      const s1 = e.len - net.nodes[e.b].r - 3;
      for (let s = s0; s <= s1; s += 3) {
        net.at(e, s, p, d);
        const dist = Math.hypot(p.x - x, p.y - z);
        if (dist >= best.dist) continue;
        // the lane heading away from the water's side is as good as the other: keep to the right of travel
        const sign = (x - p.x) * -d.y + (z - p.y) * d.x > 0 ? 1 : -1; // water on the right of d: drive the other way
        const hx = d.x * -sign;
        const hz = d.y * -sign;
        const off = (trafficConfig.laneOffset * e.width) / cfg.roadWidth;
        best = { x: p.x - hz * off, z: p.y + hx * off, yaw: Math.atan2(-hx, -hz), dist };
      }
    }
    return best;
  }

  /** Quay walk, walls, water and a parapet round a canal or basin (open where a pier ends: ramps fly over it). */
  private waterBlock(b: NetBlock, hole: THREE.Vector2[]) {
    const sh = cfg.sidewalkHeight;
    this.slab(b.poly, 0, sh, 0x8f8a82, 'cobble', [hole]);
    this.dress.innerWater(hole, WATER.level);
    const ends = this.net.nodes.filter((n) => n.kind === 'end');
    const n = hole.length;
    for (let k = 0; k < n; k++) {
      const a = hole[k];
      const q = hole[(k + 1) % n];
      const len = a.distanceTo(q);
      if (len < 0.05) continue;
      const mx = (a.x + q.x) / 2;
      const mz = (a.y + q.y) / 2;
      const rot = Math.atan2(q.x - a.x, q.y - a.y);
      // the wall face, just outside the water (normal points away from the hole's inside)
      const nx = (q.y - a.y) / len;
      const nz = -(q.x - a.x) / len;
      const out = pointInPoly(hole, mx + nx * 0.5, mz + nz * 0.5) ? -1 : 1;
      this.staticM.box(0.4, sh - WATER.bed, len + 0.4, mx + nx * out * 0.2, (sh + WATER.bed) / 2, mz + nz * out * 0.2, 0x5f5a55, rot);
      // parapet, left open at the tip of a pier
      if (ends.some((e) => Math.hypot(e.x - mx, e.z - mz) < 10)) {
        for (const p of [a, q]) {
          this.staticM.add(new THREE.CylinderGeometry(0.3, 0.38, 0.7, 8), 0xffc21a, new THREE.Matrix4().makeTranslation(p.x + nx * out * 0.5, sh + 0.35, p.y + nz * out * 0.5));
        }
        continue;
      }
      const px = mx + nx * out * 0.25;
      const pz = mz + nz * out * 0.25;
      this.staticM.box(0.45, 0.75, len, px, sh + 0.375, pz, 0x9a948c, rot);
      this.staticM.box(0.55, 0.08, len, px, sh + 0.78, pz, 0xb8b2a8, rot);
      this.boxCollider(0.45, 0.8, len, px, sh + 0.4, pz, 'concrete', undefined, rot);
    }
  }

  /** The gap in the middle of a raised bascule bridge (a hole down to the water). */
  private basculeGap(e: NetEdge) {
    const p = new THREE.Vector2();
    const d = new THREE.Vector2();
    this.net.at(e, e.len / 2, p, d);
    const g = WATER.gap / 2;
    const w = e.width / 2 + 0.8;
    const nx = -d.y;
    const nz = d.x;
    return [
      new THREE.Vector2(p.x - d.x * g - nx * w, p.y - d.y * g - nz * w),
      new THREE.Vector2(p.x + d.x * g - nx * w, p.y + d.y * g - nz * w),
      new THREE.Vector2(p.x + d.x * g + nx * w, p.y + d.y * g + nz * w),
      new THREE.Vector2(p.x - d.x * g + nx * w, p.y - d.y * g + nz * w),
    ];
  }

  /** A raised bascule bridge: two steel leaves tilted up towards a gap over the water; jump it or swim. */
  private buildBascule(e: NetEdge) {
    const net = this.net;
    const p = new THREE.Vector2();
    const d = new THREE.Vector2();
    const mid = e.len / 2;
    const g = WATER.gap / 2;
    const steel = 0x8a3b32;
    const gap = this.basculeGaps[net.edges.filter((x) => x.closed).indexOf(e)];
    this.dress.innerWater(gap, WATER.level);
    for (let k = 0; k < 4; k++) {
      const a = gap[k];
      const q = gap[(k + 1) % 4];
      const len = a.distanceTo(q);
      const nx = (q.y - a.y) / len;
      const nz = -(q.x - a.x) / len;
      const out = pointInPoly(gap, (a.x + q.x) / 2 + nx * 0.5, (a.y + q.y) / 2 + nz * 0.5) ? -1 : 1;
      this.staticM.box(0.4, -WATER.bed, len + 0.4, (a.x + q.x) / 2 + nx * out * 0.2, WATER.bed / 2, (a.y + q.y) / 2 + nz * out * 0.2, 0x4a4643, Math.atan2(q.x - a.x, q.y - a.y));
    }
    for (const side of [-1, 1]) {
      // leaf: from the end of the crossing to the gap, rising towards the gap
      const s0 = side < 0 ? net.nodes[e.a].r : mid + g;
      const s1 = side < 0 ? mid - g : e.len - net.nodes[e.b].r;
      net.at(e, (s0 + s1) / 2, p, d);
      const up = d.clone().multiplyScalar(-side); // the direction the leaf rises in
      this.ramp(p.x, p.y, 0, e.width, s1 - s0, WATER.leaf, Math.atan2(-up.x, -up.y), steel);
      // counterweight towers on both sides at the hinge, with red warning lights
      net.at(e, side < 0 ? s0 : s1, p, d);
      for (const lr of [-1, 1]) {
        const x = p.x - d.y * lr * (e.width / 2 + 1.6);
        const z = p.y + d.x * lr * (e.width / 2 + 1.6);
        const rot = Math.atan2(d.x, d.y);
        this.staticM.box(2.2, 7, 2.2, x, 3.5, z, 0x6b6f75, rot);
        this.staticM.box(2.6, 0.5, 2.6, x, 7.25, z, steel, rot);
        this.staticM.box(0.5, 0.5, 0.5, x, 7.8, z, 0xff3a2a, rot);
        this.boxCollider(2.2, 7, 2.2, x, 3.5, z, 'concrete', undefined, rot);
      }
      // hazard stripes across the road before the leaf
      net.at(e, side < 0 ? s0 - 1.2 : s1 + 1.2, p, d);
      for (let l = -e.width / 2 + 0.5; l < e.width / 2; l += 1.4) {
        this.staticM.box(0.7, 0.03, 1.2, p.x - d.y * l, 0.02, p.y + d.x * l, (Math.round(l / 1.4) & 1) ? 0x222222 : 0xffc21a, Math.atan2(d.x, d.y));
      }
    }
  }

  /** A kicker ramp at the tip of a pier, aimed out over the water. */
  private pierRamp(n: NetNode) {
    const e = this.net.edges[n.edges[0]];
    const q = e.a === n.id ? e.pts[1] : e.pts[e.pts.length - 2];
    const d = new THREE.Vector2(n.x - q.x, n.z - q.y).normalize();
    const tip = e.width / 2; // the road ends this far past the node
    const L = 10;
    const c = new THREE.Vector2(n.x, n.z).addScaledVector(d, tip - L / 2);
    this.ramp(c.x, c.y, 0, e.width - 2, L, WATER.kicker, Math.atan2(-d.x, -d.y), 0x8a8f96);
  }

  /** Container yard of any shape: stacks in rows along its longest side, lanes between, ramps onto some stacks. */
  private polyYard(foot: THREE.Vector2[], centre: THREE.Vector2, keepClear = 0) {
    const y = cfg.sidewalkHeight;
    let o = foot[0];
    let ang = 0;
    let best = 0;
    foot.forEach((p, k) => {
      const q = foot[(k + 1) % foot.length];
      if (p.distanceTo(q) > best) {
        best = p.distanceTo(q);
        o = p;
        ang = Math.atan2(q.y - p.y, q.x - p.x);
      }
    });
    const u = new THREE.Vector2(Math.cos(ang), Math.sin(ang));
    let v = new THREE.Vector2(-u.y, u.x);
    // v points into the yard
    const c = new THREE.Vector2();
    foot.forEach((p) => c.add(p));
    c.divideScalar(foot.length);
    if (v.dot(c.clone().sub(o)) < 0) v = v.negate();
    const world = (a: number, b: number) => o.clone().addScaledVector(u, a).addScaledVector(v, b);
    const us = foot.map((p) => p.clone().sub(o).dot(u));
    const vs = foot.map((p) => p.clone().sub(o).dot(v));
    const [u0, u1, v1] = [Math.min(...us), Math.max(...us), Math.max(...vs)];
    const rot = Math.atan2(-u.y, u.x);
    const L = 12.6;
    const W = 2.6;
    const inside = (a: number, b: number, hu: number, hv: number) =>
      [[-hu, -hv], [hu, -hv], [hu, hv], [-hu, hv]].every(([da, db]) => {
        const w = world(a + da, b + db);
        return pointInPoly(foot, w.x, w.y);
      });
    let rampsLeft = 2;
    // a double row of stacks (2 boxes wide), then a lane 7.5 m wide
    for (let b = 2.5; b + 2 * W < v1 - 1; b += 2 * W + 7.5) {
      for (let a = u0 + 2; a + L < u1 - 2; a += L + 1.2) {
        if (this.rand() < 0.12) continue; // a gap to cut through
        for (const row of [0, 1]) {
          const cu = a + L / 2;
          const cv = b + W / 2 + row * W;
          if (!inside(cu, cv, L / 2 + 0.5, W / 2 + 0.3)) continue;
          const at = world(cu, cv);
          if (Math.abs(at.x - centre.x) < keepClear + L / 2 && Math.abs(at.y - centre.y) < keepClear + L / 2) continue;
          const n = 1 + Math.floor(this.rand() * 3);
          const w = world(cu, cv);
          for (let l = 0; l < n; l++) this.container(w.x, y + l * 2.62, w.y, rot);
          // a ramp onto a single box from the lane side
          if (n === 1 && row === 1 && rampsLeft > 0 && inside(cu, cv + W / 2 + 3.5, 2.5, 3.5) && this.rand() < 0.5) {
            rampsLeft--;
            const r = world(cu, cv + W / 2 + 3.5);
            this.ramp(r.x, r.y, y, 5, 7, 2.6, Math.atan2(v.x, v.y), 0x8a8f96);
          }
        }
      }
    }
  }

  /** Does a square of half size h round (x, z) fit inside the polygon? */
  private fits(poly: THREE.Vector2[], x: number, z: number, h: number) {
    return [[-1, -1], [1, -1], [1, 1], [-1, 1]].every(([a, b]) => pointInPoly(poly, x + a * h, z + b * h));
  }

  /** A block of any shape (from a non-grid road network). */
  private polyBlock(b: NetBlock) {
    const sh = cfg.sidewalkHeight;
    const sw = cfg.sidewalkWidth;
    const c = new THREE.Vector2();
    b.poly.forEach((p) => c.add(p));
    c.divideScalar(b.poly.length);
    const kind = b.kind;
    const isPark = kind === 'park';
    const slabColor = isPark ? 0xb9b2aa : kind === 'plaza' || kind === 'landmark' ? 0xcbbba5 : kind === 'yard' ? 0x9a948c : 0xb9b2aa;
    this.slab(b.poly, 0, sh, slabColor, isPark ? 'grass' : 'cobble');
    const inner = insetPolygon(b.poly, sw);
    if (isPark || kind === 'plaza' || kind === 'landmark') this.parkSpots.push(new THREE.Vector3(c.x, 0, c.y));
    if (kind === 'site' || kind === 'yard') this.constructionSpots.push(new THREE.Vector3(c.x, 0, c.y));
    const big = this.fits(inner, c.x, c.y, cfg.blockSize / 2 - sw - 0.5);
    if (isPark) {
      this.slab(inner, sh, 0.02, palette.grass);
      if (big) this.buildPark(c.x, c.y);
      this.scatterTrees(inner, big ? 8 : 0, Math.floor(Math.abs(areaOf(inner)) / 90));
    } else if (kind === 'landmark' && big) {
      this.lot = { cx: c.x, cz: c.y, ts: false };
      this.buildLandmark(c.x, c.y);
      // the harbour's gantry crane stands in a container yard
      if (this.district.landmark === 'gantry') this.polyYard(inner, c, 24);
    } else if (kind === 'yard') {
      this.polyYard(inner, c);
    } else if (kind !== 'lot') {
      if (big) this.buildPlaza(c.x, c.y);
      else this.scatterTrees(inner, 0, Math.floor(Math.abs(areaOf(inner)) / 260));
    } else if (Math.abs(areaOf(inner)) < 450) this.scatterTrees(inner, 0, 2); // a sliver between roads: a green corner
    else this.polyLot(inner, c);
    this.polyEdges(b, c, isPark || kind === 'yard');
  }

  /** Trees at random points inside a polygon (none within `clear` m of its centre). */
  private scatterTrees(poly: THREE.Vector2[], clear: number, count: number) {
    const y = cfg.sidewalkHeight;
    const xs = poly.map((p) => p.x);
    const zs = poly.map((p) => p.y);
    const [x0, x1, z0, z1] = [Math.min(...xs), Math.max(...xs), Math.min(...zs), Math.max(...zs)];
    const cx = (x0 + x1) / 2;
    const cz = (z0 + z1) / 2;
    for (let k = 0, tries = 0; k < count && tries < count * 20; tries++) {
      const x = x0 + this.rand() * (x1 - x0);
      const z = z0 + this.rand() * (z1 - z0);
      if (!this.fits(poly, x, z, 1.8) || Math.hypot(x - cx, z - cz) < clear) continue;
      k++;
      const s = 0.8 + this.rand() * 0.5;
      const at = (h: number) => new THREE.Matrix4().makeTranslation(x, y + h, z);
      this.staticM.add(new THREE.CylinderGeometry(0.2 * s, 0.28 * s, 1.6 * s, 5), 0x7a5a3e, at(0.8 * s));
      this.staticM.add(new THREE.ConeGeometry(1.6 * s, 3.2 * s, 6), 0x4f9a48, at(2.9 * s));
      this.staticM.add(new THREE.ConeGeometry(1.2 * s, 2.4 * s, 6), 0x5fae52, at(4.1 * s));
      const col = this.world.createCollider(RAPIER.ColliderDesc.cylinder(0.9 * s, 0.3 * s).setCollisionGroups(GROUP_STATIC), this.staticBody(x, y + 0.9 * s, z));
      tagCollider(col, { material: 'wood' });
    }
  }

  /**
   * Buildings on a lot of any shape: a grid of plots lined up with its longest side (flush with that
   * street), plots only where they fit, each row split into buildings of one to three plots.
   */
  private polyLot(foot: THREE.Vector2[], c: THREE.Vector2) {
    const D = this.district;
    let o = foot[0];
    let ang = 0;
    let best = 0;
    foot.forEach((p, k) => {
      const q = foot[(k + 1) % foot.length];
      const l = p.distanceTo(q);
      if (l > best) {
        best = l;
        o = p;
        ang = Math.atan2(q.y - p.y, q.x - p.x);
      }
    });
    const cs = Math.cos(ang);
    const sn = Math.sin(ang);
    let local = foot.map((p) => new THREE.Vector2((p.x - o.x) * cs + (p.y - o.y) * sn, -(p.x - o.x) * sn + (p.y - o.y) * cs));
    const flip = local.reduce((a, p) => a + p.y, 0) < 0 ? -1 : 1;
    local = local.map((p) => new THREE.Vector2(p.x, p.y * flip));
    const toWorld = (u: number, v: number) => new THREE.Vector2(o.x + u * cs - v * flip * sn, o.y + u * sn + v * flip * cs);
    const us = local.map((p) => p.x);
    const vs = local.map((p) => p.y);
    const [u0, u1, v0, v1] = [Math.min(...us), Math.max(...us), Math.min(...vs), Math.max(...vs)];
    const nu = Math.max(1, Math.round((u1 - u0) / 10));
    const nv = Math.max(1, Math.round((v1 - v0) / 12));
    const cu = (u1 - u0) / nu;
    const cv = (v1 - v0) / nv;
    const ok = (iu: number, iv: number) => {
      const a = u0 + iu * cu;
      const b = v0 + iv * cv;
      return [[a + 0.05, b + 0.05], [a + cu - 0.05, b + 0.05], [a + cu - 0.05, b + cv - 0.05], [a + 0.05, b + cv - 0.05]].every(([x, y]) => pointInPoly(local, x, y));
    };
    const centre = Math.max(0, 1 - c.length() / (this.half * 0.95));
    const ts = D.timesSquare && Math.abs(c.x - this.timesSquare.x) < P && Math.abs(c.y - this.timesSquare.z) < P;
    const H = () => Math.max(ts ? D.centreMinHeight : 0, D.minHeight + Math.pow(this.rand(), 1.4) * (D.maxHeight - D.minHeight) + centre * centre * D.centreBoost * (0.4 + this.rand() * 0.6));
    const gap = 0.2;
    for (let iv = 0; iv < nv; iv++) {
      let iu = 0;
      while (iu < nu) {
        if (!ok(iu, iv)) {
          iu++;
          continue;
        }
        let run = 1;
        const want = 1 + Math.floor(this.rand() * 3);
        while (run < want && iu + run < nu && ok(iu + run, iv)) run++;
        const ua = u0 + iu * cu + gap;
        const ub = u0 + (iu + run) * cu - gap;
        const va = v0 + iv * cv + gap;
        const vb = v0 + (iv + 1) * cv - gap;
        const m = toWorld((ua + ub) / 2, (va + vb) / 2);
        this.orientedBuilding(m.x, m.y, ub - ua, vb - va, -ang, H(), this.pickBuildingColor(), foot, ts);
        iu += run;
      }
    }
  }

  /**
   * A building turned by rotY, dressed like a grid building; `foot` is the lot outline, a wall whose
   * outside lies beyond it faces a street and gets the facade dressing.
   */
  private orientedBuilding(cx: number, cz: number, w: number, d: number, rotY: number, h: number, color: number, foot: THREE.Vector2[], ts: boolean) {
    const y0 = cfg.sidewalkHeight;
    const glass = color === palette.glass || this.district.glassColors.includes(color);
    const body = glass && this.district.glassColors.length ? this.glassM : this.buildingM;
    const c = Math.cos(rotY);
    const sn = Math.sin(rotY);
    const world = (x: number, z: number) => [cx + x * c + z * sn, cz - x * sn + z * c] as const;
    body.box(w, h, d, cx, y0 + h / 2, cz, color, rotY);
    const roof = new THREE.Color(color).multiplyScalar(0.8);
    this.staticM.box(w + 0.3, 0.5, d + 0.3, cx, y0 + h + 0.1, cz, roof, rotY);
    if (h > 22 && this.rand() < 0.6) {
      const k = 0.55 + this.rand() * 0.2;
      const th = 4 + this.rand() * 10;
      body.box(w * k, th, d * k, cx, y0 + h + th / 2, cz, color, rotY);
      this.staticM.box(w * k + 0.3, 0.4, d * k + 0.3, cx, y0 + h + th + 0.1, cz, roof, rotY);
      const m = Math.min(w, d) * k;
      this.dress.roof(cx, cz, m, m, y0 + h + th + 0.3, h + th, color);
    } else {
      const m = Math.min(w, d) * 0.8;
      this.dress.roof(cx, cz, m, m, y0 + h + 0.35, h, color);
    }
    if (h < 26 && w > 7 && d > 7 && this.rand() < this.district.waterTanks) this.waterTank(cx, y0 + h + 0.35, cz);
    this.boxCollider(w, h, d, cx, y0 + h / 2, cz, 'concrete', undefined, rotY);
    const frame = { x: cx, z: cz, yaw: rotY };
    const centre = ts ? { x: this.timesSquare.x, z: this.timesSquare.z } : null;
    const faces: [[number, number], number, number][] = [
      [[1, 0], w / 2, d / 2],
      [[-1, 0], w / 2, d / 2],
      [[0, 1], d / 2, w / 2],
      [[0, -1], d / 2, w / 2],
    ];
    for (const [n, off, half] of faces) {
      const [ox, oz] = world(n[0] * (off + 0.6), n[1] * (off + 0.6));
      if (pointInPoly(foot, ox, oz)) continue; // against the neighbour, not a street
      this.decor.facade({ n, c: off * (n[0] + n[1]), t0: -half, t1: half, y0, h, glass, color, frame }, centre);
    }
  }

  /** Along every curb of a polygon block: passenger stops, street trees, lamps, a hydrant. */
  private polyEdges(b: NetBlock, c: THREE.Vector2, noTrees: boolean) {
    const y = cfg.sidewalkHeight;
    const poly = b.poly;
    const net = this.net;
    const p = new THREE.Vector2();
    const dist = (e: (typeof net.edges)[number], x: number, z: number) => {
      let m = Infinity;
      for (let k = 0; k < e.pts.length - 1; k++) {
        const a = e.pts[k];
        const q = e.pts[k + 1];
        const ex = q.x - a.x;
        const ez = q.y - a.y;
        const t = Math.max(0, Math.min(1, ((x - a.x) * ex + (z - a.y) * ez) / (ex * ex + ez * ez || 1)));
        m = Math.min(m, Math.hypot(x - a.x - ex * t, z - a.y - ez * t));
      }
      return m;
    };
    const nearest = (x: number, z: number, not = '') => {
      let best = '';
      let bd = Infinity;
      for (const e of net.edges) {
        if (!e.name || e.name === not) continue;
        const d = dist(e, x, z);
        if (d < bd) {
          bd = d;
          best = e.name;
        }
      }
      return best;
    };
    let hydrant = this.rand() < 0.5;
    poly.forEach((a, k) => {
      const q = poly[(k + 1) % poly.length];
      const L = a.distanceTo(q);
      if (L < 8) return;
      const t = new THREE.Vector2().subVectors(q, a).divideScalar(L);
      // outward: away from the block centre
      const out = new THREE.Vector2(-t.y, t.x);
      if (out.dot(p.subVectors(a, c)) < 0) out.negate();
      const along = (s: number, inward: number) => new THREE.Vector2(a.x + t.x * s - out.x * inward, a.y + t.y * s - out.y * inward);
      // passenger stops
      const n = Math.max(1, Math.floor(L / 18));
      for (let i = 0; i < n; i++) {
        const sp = along((L * (i + 0.5)) / n, 1.4);
        const street = nearest(sp.x + out.x * 6, sp.y + out.y * 6);
        const cross = nearest(sp.x, sp.y, street);
        this.spawnPoints.push({ pos: new THREE.Vector3(sp.x, y, sp.y), out: new THREE.Vector3(out.x, 0, out.y), block: [1000 + b.id, 0], address: cross ? `${street} & ${cross}` : street });
      }
      // street trees every 9 m, not at the corners
      const pt = this.district.streetTrees;
      if (!noTrees && pt > 0) {
        for (let s = 4.5; s < L - 4.5; s += 9) {
          if (this.rand() >= pt) continue;
          const tp = along(s, 0.9);
          this.streetTree(tp.x, tp.y);
        }
      }
      const lp = along(Math.min(5, L / 2), 0.55);
      this.dress.lamp(lp.x, lp.y, Math.sign(out.x) || 1);
      if (hydrant && L > 20) {
        const hp = along(L * (0.3 + this.rand() * 0.4), 0.7);
        this.props.hydrant(hp.x, hp.y, y);
        hydrant = false;
      }
    });
  }

  /** A street tree on the sidewalk at (x, z). */
  private streetTree(x: number, z: number) {
    const y = cfg.sidewalkHeight;
    const s = 0.85 + this.rand() * 0.35;
    const leaves = this.district.treeColors;
    const leaf = leaves[Math.floor(this.rand() * leaves.length)];
    this.staticM.add(new THREE.CylinderGeometry(0.16 * s, 0.22 * s, 2.6 * s, 5), 0x6e5038, new THREE.Matrix4().makeTranslation(x, y + 1.3 * s, z));
    this.staticM.add(new THREE.IcosahedronGeometry(1.7 * s, 0), leaf, new THREE.Matrix4().makeTranslation(x, y + 3.6 * s, z));
    const col = this.world.createCollider(RAPIER.ColliderDesc.cylinder(1.3 * s, 0.25).setCollisionGroups(GROUP_STATIC), this.staticBody(x, y + 1.3 * s, z));
    tagCollider(col, { material: 'wood' });
  }

  /** A square block of the classic grid (cell i, j). */
  private gridBlock(i: number, j: number) {
    const sw = cfg.sidewalkWidth;
    const sh = cfg.sidewalkHeight;
    const B = cfg.blockSize;
    const cx = this.blockCenter(i);
    const cz = this.blockCenter(j);
    const D = this.district;
    const isPark = has(D.parkBlocks, i, j);
    const isPlaza = has(D.plazaBlocks, i, j);
    const isSite = has(D.constructionBlocks, i, j);
    const isYard = has(D.yardBlocks, i, j);
    const surface: Surface = isPark ? 'grass' : 'cobble';
    const slabColor = isPark ? palette.grass : isPlaza ? 0xcbbba5 : isYard ? 0x9a948c : 0xb9b2aa;
    if (isPark || isPlaza) this.parkSpots.push(new THREE.Vector3(cx, 0, cz));
    if (isSite || isYard) this.constructionSpots.push(new THREE.Vector3(cx, 0, cz));
    // sidewalk slab = curb (rounded corners at some crossings)
    const corners = this.roads.blockCorners(i, j);
    if (corners.some((r) => r > 0)) this.roundedSlab(cx, cz, corners, slabColor, surface);
    else this.staticM.box(B, sh, B, cx, sh / 2, cz, slabColor);
    if (isPark) {
      // paved rim around the park
      for (const [w, d, ox, oz] of [[B, sw, 0, -(B - sw) / 2], [B, sw, 0, (B - sw) / 2], [sw, B, -(B - sw) / 2, 0], [sw, B, (B - sw) / 2, 0]]) {
        this.staticM.box(w, 0.02, d, cx + ox, sh + 0.01, cz + oz, 0xb9b2aa);
      }
    }
    if (!corners.some((r) => r > 0)) this.boxCollider(B, sh, B, cx, sh / 2, cz, 'concrete', surface);

    if (isPark) this.buildPark(cx, cz);
    else if (isPlaza) this.buildPlaza(cx, cz);
    else if (isSite) this.buildSite(cx, cz);
    else if (isYard) this.buildYard(cx, cz);
    else if (i === D.landmarkBlock[0] && j === D.landmarkBlock[1]) this.buildLandmark(cx, cz);
    else this.buildLot(cx, cz);

    this.addSpawnPoints(i, j, cx, cz);
    this.addStreetFurniture(cx, cz, isPark);
    if (!isPark && !isYard) this.addStreetTrees(cx, cz);
  }

  /**
   * Block slab with rounded corners (radii: −x−z, +x−z, +x+z, −x+z). Mesh and collider are one convex hull,
   * so the curb is smooth all the way round.
   */
  private roundedSlab(cx: number, cz: number, radii: [number, number, number, number], color: number, surface: Surface) {
    const h = cfg.blockSize / 2;
    const sh = cfg.sidewalkHeight;
    const pts: THREE.Vector3[] = [];
    const signs: [number, number][] = [[-1, -1], [1, -1], [1, 1], [-1, 1]];
    signs.forEach(([sx, sz], k) => {
      const r = radii[k];
      if (r <= 0) {
        pts.push(new THREE.Vector3(sx * h, 0, sz * h));
        return;
      }
      // arc around (sx (h − r), sz (h − r)) from the side facing x to the side facing z
      const ox = sx * (h - r);
      const oz = sz * (h - r);
      for (let s = 0; s <= 6; s++) {
        const a = (s / 6) * (Math.PI / 2);
        pts.push(new THREE.Vector3(ox + sx * r * Math.cos(a), 0, oz + sz * r * Math.sin(a)));
      }
    });
    const all = [...pts, ...pts.map((p) => new THREE.Vector3(p.x, sh, p.z))];
    this.staticM.add(new ConvexGeometry(all), color, new THREE.Matrix4().makeTranslation(cx, 0, cz));
    const flat = new Float32Array(all.flatMap((p) => [p.x, p.y, p.z]));
    const c = this.world.createCollider(RAPIER.ColliderDesc.convexHull(flat)!.setCollisionGroups(GROUP_STATIC).setFriction(0.7), this.staticBody(cx, 0, cz));
    tagCollider(c, { material: 'concrete', surface });
  }

  /**
   * Roundabout at a crossing: a low island with a curb (you can bump over it), a painted apron,
   * give-way teeth and a round sign at every entry, and a centrepiece in the district's style.
   */
  private buildRoundabout(x: number, z: number, entries: [number, number][], clear: number) {
    const S = this.staticM;
    const t = this.district.theme;
    const flatRing = (r0: number, r1: number, y: number, color: number) =>
      S.add(new THREE.RingGeometry(r0, r1, 40, 1), color, new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), -Math.PI / 2), new THREE.Vector3(1, 1, 1)));
    const at = (px: number, py: number, pz: number) => new THREE.Matrix4().makeTranslation(px, py, pz);
    const H = RB.islandHeight;
    // apron (cobbles, slightly reddish) with a white edge line, then the curb and the island top
    flatRing(RB.island, RB.apron, 0.012, t === 'harbor' ? 0x8f8478 : 0x8a6a5c);
    flatRing(RB.apron, RB.apron + 0.25, 0.014, palette.line);
    S.add(new THREE.CylinderGeometry(RB.island, RB.island + 0.1, H, 32), 0xd9d4c7, at(x, H / 2, z));
    const top = t === 'harbor' ? 0x9a948c : t === 'finance' ? 0x8c9aa3 : palette.grass;
    S.add(new THREE.CylinderGeometry(RB.island - 0.35, RB.island - 0.35, 0.04, 32), top, at(x, H + 0.01, z));
    const island = this.world.createCollider(RAPIER.ColliderDesc.cylinder(H / 2, RB.island).setCollisionGroups(GROUP_STATIC).setFriction(0.7), this.staticBody(x, H / 2, z));
    tagCollider(island, { material: 'concrete', surface: t === 'harbor' || t === 'finance' ? 'cobble' : 'grass' });

    // centrepiece (solid: drive round it, not through it)
    const y = H;
    const solid = (hh: number, r: number) => {
      const c = this.world.createCollider(RAPIER.ColliderDesc.cylinder(hh, r).setCollisionGroups(GROUP_STATIC), this.staticBody(x, y + hh, z));
      tagCollider(c, { material: 'concrete' });
    };
    if (t === 'midtown') {
      // fountain: basin, rim, water, a jet column
      S.add(new THREE.CylinderGeometry(2, 2.1, 0.7, 20), 0xcbbba5, at(x, y + 0.35, z));
      S.add(new THREE.CylinderGeometry(1.75, 1.75, 0.05, 20), 0x5fa8d3, at(x, y + 0.66, z));
      S.add(new THREE.CylinderGeometry(0.35, 0.5, 1.6, 8), 0xcbbba5, at(x, y + 1.2, z));
      S.add(new THREE.CylinderGeometry(0.9, 0.9, 0.18, 12), 0xcbbba5, at(x, y + 2, z));
      this.glowM.add(new THREE.ConeGeometry(0.45, 1.3, 8), 0xbfe6ff, at(x, y + 2.7, z));
      solid(0.6, 2.1);
    } else if (t === 'brownstone') {
      // an old oak on a brick ring with a bench round it
      S.add(new THREE.CylinderGeometry(1.5, 1.5, 0.5, 16), 0x9c4a36, at(x, y + 0.25, z));
      S.add(new THREE.CylinderGeometry(0.35, 0.5, 3.4, 6), 0x6e5038, at(x, y + 1.9, z));
      for (const [ox, oy, oz, r, c] of [[0, 5, 0, 2.4, 0x4f8f45], [1.1, 4.3, 0.6, 1.6, 0x5a9e4c], [-1, 4.5, -0.5, 1.7, 0x63a352]] as const) {
        S.add(new THREE.IcosahedronGeometry(r, 0), c, at(x + ox, y + oy, z + oz));
      }
      solid(1.6, 1.5);
    } else if (t === 'harbor') {
      // a big anchor on a plinth and a flag mast
      S.add(new THREE.BoxGeometry(2.6, 0.8, 2.6), 0x6b6560, at(x, y + 0.4, z));
      S.add(new THREE.BoxGeometry(0.35, 2.6, 0.35), 0x2f3438, at(x, y + 2.1, z));
      S.add(new THREE.BoxGeometry(1.6, 0.25, 0.3), 0x2f3438, at(x, y + 3.1, z));
      S.add(new THREE.TorusGeometry(1, 0.16, 6, 14, Math.PI), 0x2f3438, new THREE.Matrix4().compose(new THREE.Vector3(x, y + 1.6, z), new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), Math.PI), new THREE.Vector3(1, 1, 1)));
      S.add(new THREE.CylinderGeometry(0.06, 0.08, 8, 6), 0xe9e4dc, at(x + 1.6, y + 4, z + 1.6));
      S.box(1.6, 1, 0.05, x + 2.45, y + 7.3, z + 1.6, 0xc8453a);
      solid(1.6, 1.4);
    } else {
      // finance: a polished gold sphere on a dark stone plinth
      S.add(new THREE.CylinderGeometry(1.3, 1.5, 1.2, 8), 0x3a3f48, at(x, y + 0.6, z));
      S.add(new THREE.IcosahedronGeometry(1.4, 1), 0xd9b24a, at(x, y + 2.5, z));
      solid(1.9, 1.5);
    }

    // entries: give-way teeth across the incoming lane, a round blue sign on the right-hand corner
    for (const [dx, dz] of entries) {
      // a car arriving from −d: its lane lies to its right, at (−dz, dx) seen in its direction of travel
      const [rx, rz] = [-dz, dx];
      const back = clear + 2.3;
      for (let l = 0.9; l < cfg.roadWidth / 2; l += 1.2) {
        const px = x - dx * back + rx * l;
        const pz = z - dz * back + rz * l;
        S.add(new THREE.CylinderGeometry(0.45, 0.45, 0.02, 3), palette.line, new THREE.Matrix4().compose(new THREE.Vector3(px, 0.013, pz), new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), Math.atan2(dx, dz) + Math.PI / 2), new THREE.Vector3(1, 1, 1)));
      }
      const sx = x - dx * (clear + 3) + rx * 8.6;
      const sz = z - dz * (clear + 3) + rz * 8.6;
      const sy = cfg.sidewalkHeight;
      this.props.mast('roundsign', sx, sy, sz, Math.atan2(dx, dz));
    }
  }

  /** Convex solid from world points: one mesh part and one static collider. */
  private hull(pts: THREE.Vector3[], color: number, surface?: Surface, material: ImpactMaterial = 'concrete') {
    const c = new THREE.Vector3();
    pts.forEach((p) => c.add(p));
    c.divideScalar(pts.length);
    const local = pts.map((p) => p.clone().sub(c));
    this.staticM.add(new ConvexGeometry(local), color, new THREE.Matrix4().makeTranslation(c.x, c.y, c.z));
    const flat = new Float32Array(local.flatMap((p) => [p.x, p.y, p.z]));
    const col = this.world.createCollider(RAPIER.ColliderDesc.convexHull(flat)!.setCollisionGroups(GROUP_STATIC).setFriction(0.7), this.staticBody(c.x, c.y, c.z));
    tagCollider(col, { material, surface });
  }

  /** Points (x, z) along a road section at lateral offset lat(t), t = 0..1 between the crossings' edges. */
  private sectionPoint(sg: RoadSeg, t: number, lat: number) {
    const a = this.roadCoord(sg.seg) + cfg.roadWidth / 2 + t * cfg.blockSize;
    const c = this.roadCoord(sg.k) + lat;
    return sg.road === 'x' ? new THREE.Vector3(a, 0, c) : new THREE.Vector3(c, 0, a);
  }

  /**
   * Median: a long island with a curb, grass and trees in the middle of a road section;
   * the lanes swing out round it (see Traffic).
   */
  private buildMedian(sg: RoadSeg) {
    const sh = cfg.sidewalkHeight;
    const steps = 18;
    const w = (t: number) => bendConfig.medianSwing * bump(t) - bendConfig.medianGap;
    let t0 = 0;
    while (w(t0) < 0.35) t0 += 0.005;
    const top = this.district.theme === 'harbor' ? 0x9a948c : palette.grass;
    for (let k = 0; k < steps; k++) {
      const a = t0 + ((1 - 2 * t0) * k) / steps;
      const b = t0 + ((1 - 2 * t0) * (k + 1)) / steps;
      const ps = [this.sectionPoint(sg, a, -w(a)), this.sectionPoint(sg, a, w(a)), this.sectionPoint(sg, b, -w(b)), this.sectionPoint(sg, b, w(b))];
      this.hull([...ps, ...ps.map((p) => p.clone().setY(sh + 0.05))], 0xd9d4c7, 'grass');
      const g = [this.sectionPoint(sg, a, -w(a) + 0.3), this.sectionPoint(sg, a, w(a) - 0.3), this.sectionPoint(sg, b, -w(b) + 0.3), this.sectionPoint(sg, b, w(b) - 0.3)];
      this.staticM.add(new ConvexGeometry([...g.map((p) => p.clone().setY(sh + 0.05)), ...g.map((p) => p.clone().setY(sh + 0.08))]), top);
    }
    // trees (or bollards with lamps on the harbour) along the middle
    const y = sh + 0.05;
    for (const t of [0.3, 0.5, 0.7]) {
      const p = this.sectionPoint(sg, t, 0);
      if (this.district.theme === 'harbor') {
        this.staticM.add(new THREE.CylinderGeometry(0.1, 0.13, 6, 6), 0x5c646b, new THREE.Matrix4().makeTranslation(p.x, y + 3, p.z));
        this.glowM.box(0.6, 0.12, 0.6, p.x, y + 6, p.z, 0xffa53d);
        const c = this.world.createCollider(RAPIER.ColliderDesc.cylinder(3, 0.15).setCollisionGroups(GROUP_STATIC), this.staticBody(p.x, y + 3, p.z));
        tagCollider(c, { material: 'metal' });
      } else {
        this.staticM.add(new THREE.CylinderGeometry(0.18, 0.24, 2.6, 5), 0x6e5038, new THREE.Matrix4().makeTranslation(p.x, y + 1.3, p.z));
        const leaves = this.district.treeColors;
        this.staticM.add(new THREE.IcosahedronGeometry(1.8, 0), leaves[Math.round(t * 10) % leaves.length], new THREE.Matrix4().makeTranslation(p.x, y + 3.6, p.z));
        const c = this.world.createCollider(RAPIER.ColliderDesc.cylinder(1.3, 0.26).setCollisionGroups(GROUP_STATIC), this.staticBody(p.x, y + 1.3, p.z));
        tagCollider(c, { material: 'wood' });
      }
    }
    // keep-right arrows at both ends: a small white chevron on the nose of the island
    for (const t of [t0 - 0.03, 1 - t0 + 0.03]) {
      const p = this.sectionPoint(sg, t, 0);
      this.staticM.box(0.9, 0.02, 0.9, p.x, 0.013, p.z, palette.line, Math.PI / 4);
    }
  }

  /**
   * Overpass: the road along the axis climbs from both neighbouring crossings onto a deck over the
   * crossing, with parapets; the cross road runs underneath between the two abutments. Styled per district.
   */
  private buildOverpass(o: Overpass) {
    const t = this.district.theme;
    const W = cfg.roadWidth / 2;
    const ax = o.axis === 'x';
    // world point from (along, lateral, y) relative to the crossing
    const w = (a: number, l: number, y: number) => (ax ? new THREE.Vector3(o.x + a, y, o.z + l) : new THREE.Vector3(o.x + l, y, o.z + a));
    const concrete = t === 'brownstone' ? 0x9a8f84 : t === 'harbor' ? 0x8a8580 : t === 'finance' ? 0xd8dadf : 0xb7b0a6;
    const rail = t === 'harbor' ? 0xc8453a : t === 'finance' ? 0x9fb4c8 : t === 'brownstone' ? 0x7c7166 : 0x3f6f7a;
    const road = this.district.roadColor;
    const surface = this.district.road;
    const H = OP.height;
    const PH = OP.parapet;
    const step = 2.5;
    for (const sg of [-1, 1]) {
      for (let d0 = OP.deckHalf; d0 < OP.rampEnd - 0.01; d0 += step) {
        const d1 = Math.min(OP.rampEnd, d0 + step);
        const h0 = overpassProfile(d0);
        const h1 = overpassProfile(d1);
        const a0 = sg * d0;
        const a1 = sg * d1;
        // ramp body (solid down to the ground), asphalt skin, parapets on both edges
        this.hull([w(a0, -W, 0), w(a0, W, 0), w(a1, -W, 0), w(a1, W, 0), w(a0, -W, h0 - 0.03), w(a0, W, h0 - 0.03), w(a1, -W, h1 - 0.03), w(a1, W, h1 - 0.03)], concrete);
        const skin = [w(a0, -W + 0.4, h0 - 0.03), w(a0, W - 0.4, h0 - 0.03), w(a1, -W + 0.4, h1 - 0.03), w(a1, W - 0.4, h1 - 0.03)];
        this.hull([...skin, ...skin.map((p) => p.clone().setY(p.y + 0.05))], road, surface);
        for (const e of [-1, 1]) {
          const l0 = e * (W - 0.4);
          const l1 = e * W;
          this.hull([w(a0, l0, h0 - 0.05), w(a0, l1, h0 - 0.05), w(a1, l0, h1 - 0.05), w(a1, l1, h1 - 0.05), w(a0, l0, h0 + PH), w(a0, l1, h0 + PH), w(a1, l0, h1 + PH), w(a1, l1, h1 + PH)], h0 + h1 > 1.2 ? rail : concrete);
        }
        // dashed centre line on the climb
        if (Math.round(d0 / step) % 2 === 0) {
          const m = w((a0 + a1) / 2, 0, (h0 + h1) / 2 + 0.03);
          const k = Math.atan((h1 - h0) / (a1 - a0));
          this.piece(ax ? step * 0.6 : 0.2, 0.02, ax ? 0.2 : step * 0.6, m.x, m.y, m.z, palette.line, 0, ax ? 0 : -k, ax ? k : 0);
        }
      }
    }
    // deck over the crossing: slab, asphalt, parapets, girder band on the faces over the cross road
    const D = OP.deckHalf;
    const T = OP.deckThickness;
    const box = (a0: number, a1: number, l0: number, l1: number, y0: number, y1: number, color: number, surf?: Surface) =>
      this.hull([w(a0, l0, y0), w(a1, l0, y0), w(a0, l1, y0), w(a1, l1, y0), w(a0, l0, y1), w(a1, l0, y1), w(a0, l1, y1), w(a1, l1, y1)], color, surf);
    box(-D, D, -W, W, H - T, H - 0.03, concrete);
    box(-D, D, -W + 0.4, W - 0.4, H - 0.03, H + 0.02, road, surface);
    for (const e of [-1, 1]) {
      box(-D, D, e * (W - 0.4), e * W, H - 0.05, H + PH, rail);
      // girder band along the outside, visible from the road below
      const g = w(0, e * (W + 0.15), H - T + 0.35);
      this.staticM.box(ax ? 2 * D : 0.3, 0.7, ax ? 0.3 : 2 * D, g.x, g.y, g.z, rail);
      if (t === 'harbor') {
        // red steel truss above the parapet
        for (let a = -D; a <= D + 0.01; a += 2) {
          const p = w(a, e * (W - 0.2), H + PH + 0.9);
          this.staticM.box(0.18, 1.8, 0.18, p.x, p.y, p.z, rail);
        }
        const top = w(0, e * (W - 0.2), H + PH + 1.8);
        this.staticM.box(ax ? 2 * D : 0.22, 0.22, ax ? 0.22 : 2 * D, top.x, top.y, top.z, rail);
      } else if (t === 'brownstone') {
        // lamp posts on the parapet ends
        for (const a of [-D + 0.5, D - 0.5]) {
          const p = w(a, e * (W - 0.2), H + PH);
          this.staticM.box(0.14, 2.6, 0.14, p.x, p.y + 1.3, p.z, 0x1f1d24);
          this.glowM.box(0.34, 0.5, 0.34, p.x, p.y + 2.8, p.z, 0xffd98a);
        }
      } else if (t === 'finance') {
        // glass band on top of the parapet
        const p = w(0, e * (W - 0.2), H + PH + 0.35);
        this.glowM.box(ax ? 2 * D : 0.08, 0.6, ax ? 0.08 : 2 * D, p.x, p.y, p.z, 0xbfe0f2);
      }
      // clearance stripes on the face (yellow / black)
      for (let k = -3; k <= 3; k++) {
        const p = w(k * 1.6, e * (W + 0.32), H - T + 0.35);
        this.staticM.box(ax ? 0.8 : 0.05, 0.5, ax ? 0.05 : 0.8, p.x, p.y, p.z, k % 2 === 0 ? 0xf2c230 : 0x2b2733);
      }
    }
    // lights under the deck for the road below
    for (const a of [-D + 2, D - 2]) {
      const p = w(a, 0, H - T - 0.05);
      this.glowM.box(ax ? 0.3 : 6, 0.08, ax ? 6 : 0.3, p.x, p.y, p.z, 0xfff1c9);
    }
  }

  private buildLot(cx: number, cz: number) {
    const inner = cfg.blockSize / 2 - cfg.sidewalkWidth;
    const gap = 0.4;
    const pattern = this.rand();
    const ts = Math.abs(cx - this.timesSquare.x) < P && Math.abs(cz - this.timesSquare.z) < P;
    this.lot = { cx, cz, ts };
    // skyscraper core: taller towards the middle of the district
    const D = this.district;
    const centre = Math.max(0, 1 - Math.hypot(cx, cz) / (this.half * 0.95));
    const H = () =>
      Math.max(
        ts ? D.centreMinHeight : 0,
        D.minHeight + Math.pow(this.rand(), 1.4) * (D.maxHeight - D.minHeight) + centre * centre * D.centreBoost * (0.4 + this.rand() * 0.6),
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

  private buildLandmark(cx: number, cz: number) {
    switch (this.district.landmark) {
      case 'artDeco':
        return this.buildArtDeco(cx, cz);
      case 'bridgeTower':
        return this.buildBridgeTower(cx, cz);
      case 'stadium':
        return this.buildStadium(cx, cz);
      case 'gantry':
        return this.buildGantry(cx, cz);
      case 'exchange':
        return this.buildExchange(cx, cz);
    }
  }

  /** Art-deco landmark: stepped tower with setbacks, crown rings and a needle spire (fictional). */
  private buildArtDeco(cx: number, cz: number) {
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
    if (this.dress.plazaPiece(cx, cz)) {
      for (let k = 0; k < 6; k++) this.props.cone(cx - 10 + k * 1.2, cz - 12, y);
      return;
    }
    // central planter
    this.staticM.add(new THREE.CylinderGeometry(2, 2.2, 0.6, 8), palette.concrete, new THREE.Matrix4().makeTranslation(cx, y + 0.3, cz));
    this.staticM.add(new THREE.ConeGeometry(1.6, 2.6, 6), 0x4f9a48, new THREE.Matrix4().makeTranslation(cx, y + 1.9, cz));
    const c = this.world.createCollider(RAPIER.ColliderDesc.cylinder(0.3, 2.1).setCollisionGroups(GROUP_STATIC), this.staticBody(cx, y + 0.3, cz));
    tagCollider(c, { material: 'concrete' });
    for (let k = 0; k < 6; k++) this.props.cone(cx - 10 + k * 1.2, cz - 12, y);
  }

  /** Rotated piece for the static layer: size, centre, yaw then pitch/roll. */
  private piece(w: number, h: number, d: number, x: number, y: number, z: number, color: number, yaw = 0, pitch = 0, roll = 0) {
    const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(pitch, yaw, roll, 'YXZ'));
    this.staticM.addBox(w, h, d, color, new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), q, new THREE.Vector3(1, 1, 1)));
  }

  private container(x: number, y: number, z: number, rotY: number) {
    const cols = [0xc8453a, 0x2f6fa3, 0x2a8c82, 0xe0892f, 0x8b8f96, 0x6b4f8a];
    const c = cols[Math.floor(this.rand() * cols.length)];
    const L = 12;
    const H = 2.6;
    const W = 2.44;
    this.staticM.box(L, H, W, x, y + H / 2, z, c, rotY);
    const dark = new THREE.Color(c).multiplyScalar(0.7).getHex();
    for (const e of [-1, 1]) {
      const ox = Math.cos(rotY) * e * (L / 2 - 0.1);
      const oz = -Math.sin(rotY) * e * (L / 2 - 0.1);
      this.staticM.box(0.25, H + 0.04, W + 0.04, x + ox, y + H / 2, z + oz, dark, rotY);
    }
    // corrugation ribs on the long sides
    for (let k = -5; k <= 5; k += 1) {
      const ox = Math.cos(rotY) * k;
      const oz = -Math.sin(rotY) * k;
      this.staticM.box(0.12, H - 0.3, W + 0.06, x + ox, y + H / 2, z + oz, dark, rotY);
    }
    this.boxCollider(L, H, W, x, y + H / 2, z, 'metal', 'metal', rotY);
  }

  /** Container yard: two rows of stacked boxes, an open lane through the middle, a ramp up onto the boxes. */
  private buildYard(cx: number, cz: number) {
    const y = cfg.sidewalkHeight;
    this.lot = { cx, cz, ts: false };
    this.staticM.box(cfg.blockSize - 2 * cfg.sidewalkWidth, 0.03, cfg.blockSize - 2 * cfg.sidewalkWidth, cx, y + 0.015, cz, 0x7f7a73);
    for (const [row, hs] of [[-7.5, [1, 2]], [7.5, [1 + Math.floor(this.rand() * 3), 1 + Math.floor(this.rand() * 3)]]] as [number, number[]][]) {
      hs.forEach((n, k) => {
        const x = cx + (k === 0 ? -6.5 : 6.5);
        for (let l = 0; l < n; l++) this.container(x, y + l * 2.62, cz + row, 0);
      });
    }
    // ramp up onto the single container (north row, west slot)
    this.ramp(cx - 6.5, cz - 2.78, y, 5, 7, 2.6, 0, 0x8a8f96);
    // a loose box in the lane to jump over
    this.ramp(cx + 6.5, cz + 1.5, y, 5, 4, 0.9, Math.PI / 2, 0x8a8f96);
  }

  /** Tunnel mouth in the boundary wall with a sign; a shutter when the district is still locked. */
  private buildPortal([ox, oz]: [number, number], to: District, ring: number) {
    const open = this.isOpen(to);
    const mid = this.roadCoord(cfg.blocks / 2);
    const out = new THREE.Vector3(ox, 0, oz);
    const wall = ring; // inner face of the boundary wall
    const at = (along: number, depth: number) => new THREE.Vector3(ox !== 0 ? ox * depth : mid + along, 0, oz !== 0 ? oz * depth : mid + along);
    this.portals.push({ pos: at(0, wall), out, to: to.id, open });
    const rot = ox !== 0 ? Math.PI / 2 : 0; // boxes are laid out across x, then turned for east/west
    const W = cfg.roadWidth;
    const stone = 0x8a7f74;
    // pillars and lintel
    for (const side of [-1, 1]) {
      const p = at(side * (W / 2 + 1.3), wall - 1.4);
      this.staticM.box(2.6, 10, 2.8, p.x, 5, p.z, stone, rot);
      this.boxCollider(ox !== 0 ? 2.8 : 2.6, 10, ox !== 0 ? 2.6 : 2.8, p.x, 5, p.z, 'concrete');
    }
    const l = at(0, wall - 1.4);
    this.staticM.box(W + 5.2, 2.2, 2.8, l.x, 9.1, l.z, stone, rot);
    // the dark tunnel (or the closed shutter), with a strip of lights around an open mouth
    const t = at(0, wall - 0.05);
    this.staticM.box(W, 8, 0.3, t.x, 4, t.z, open ? 0x141218 : 0x6b6670, rot);
    if (open) {
      const g = at(0, wall - 0.3);
      this.staticM.box(W, 0.3, 0.3, g.x, 7.7, g.z, 0xffd84a, rot);
    } else {
      for (let y = 0.6; y < 8; y += 0.9) {
        const g = at(0, wall - 0.25);
        this.staticM.box(W, 0.12, 0.12, g.x, y, g.z, 0x4f4a55, rot);
      }
    }
    // sign: district name (and a padlock when locked)
    const c = document.createElement('canvas');
    c.width = 512;
    c.height = 96;
    const g = c.getContext('2d')!;
    g.fillStyle = open ? '#2b2733' : '#5b5470';
    g.beginPath();
    g.roundRect(0, 0, 512, 96, 24);
    g.fill();
    g.fillStyle = open ? '#ffc21a' : '#d8d1c5';
    const label = dname(to).toUpperCase();
    let size = 56;
    g.font = `900 ${size}px Nunito, sans-serif`;
    while (size > 28 && g.measureText(label).width > (open ? 470 : 400)) g.font = `900 ${(size -= 4)}px Nunito, sans-serif`;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText(label, 256 + (open ? 0 : 24), 52);
    if (!open) {
      // padlock
      g.fillRect(28, 46, 40, 32);
      g.lineWidth = 8;
      g.strokeStyle = g.fillStyle;
      g.beginPath();
      g.arc(48, 46, 12, Math.PI, 0);
      g.stroke();
    }
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    const sign = new THREE.Mesh(new THREE.PlaneGeometry(W + 2, (W + 2) * (96 / 512)), new THREE.MeshBasicMaterial({ map: tex, fog: false }));
    const sp = at(0, wall - 2.9);
    sign.position.set(sp.x, 9.1, sp.z);
    sign.lookAt(sp.x - ox, 9.1, sp.z - oz);
    this.scene.add(sign);
  }

  /** Elevated train along an avenue: steel deck on columns at the curbs, a parked train on top. */
  /** The elevated railway above any road line: deck, girders and rails in pieces, pillars clear of the crossings. */
  private buildElevatedAlong(line: THREE.Vector2[]) {
    const H = 8.5;
    const steel = 0x4f5a5c;
    const dark = 0x384143;
    // resample into ~6 m pieces
    const pts: THREE.Vector2[] = [line[0].clone()];
    for (let k = 1; k < line.length; k++) {
      const a = line[k - 1];
      const b = line[k];
      const n = Math.max(1, Math.round(a.distanceTo(b) / 6));
      for (let q = 1; q <= n; q++) pts.push(a.clone().lerp(b, q / n));
    }
    const nearCrossing = (x: number, z: number) => this.net.nodes.some((n) => n.edges.length > 2 && Math.hypot(n.x - x, n.z - z) < n.r + 5);
    let s = 0;
    let nextPillar = 6;
    for (let k = 1; k < pts.length; k++) {
      const a = pts[k - 1];
      const b = pts[k];
      const L = a.distanceTo(b);
      const dx = (b.x - a.x) / L;
      const dz = (b.y - a.y) / L;
      const yaw = Math.atan2(dx, dz);
      const mx = (a.x + b.x) / 2;
      const mz = (a.y + b.y) / 2;
      // right of the line
      const rx = -dz;
      const rz = dx;
      this.staticM.box(8.6, 0.7, L + 0.25, mx, H, mz, steel, yaw);
      for (const e of [-1, 1]) {
        this.staticM.box(0.5, 1.8, L + 0.25, mx + rx * e * 4.3, H - 0.3, mz + rz * e * 4.3, dark, yaw);
        for (const r of [1.2, 2.6]) this.staticM.box(0.15, 0.2, L + 0.25, mx + rx * e * r, H + 0.45, mz + rz * e * r, 0x9aa3ad, yaw);
      }
      while (nextPillar <= s + L) {
        const t = (nextPillar - s) / L;
        const px = a.x + (b.x - a.x) * t;
        const pz = a.y + (b.y - a.y) * t;
        nextPillar += 12;
        if (nearCrossing(px, pz)) continue;
        for (const e of [-1, 1]) {
          const x = px + rx * e * 6.3;
          const z = pz + rz * e * 6.3;
          this.staticM.box(0.7, H - 0.4, 0.7, x, (H - 0.4) / 2, z, steel, yaw);
          this.boxCollider(0.7, H - 0.4, 0.7, x, (H - 0.4) / 2, z, 'metal', undefined, yaw);
        }
        this.staticM.box(13.3, 0.6, 0.7, px, H - 0.6, pz, dark, yaw);
      }
      // a parked train of four cars on the first straight stretch
      if (k > 3 && k < 15 && k % 3 === 0) {
        this.staticM.box(3, 3.2, 14.2, mx - rx * 1.9, H + 2.2, mz - rz * 1.9, 0xc5cbd2, yaw);
        this.staticM.box(3.05, 0.9, 13.6, mx - rx * 1.9, H + 2.6, mz - rz * 1.9, 0x2d3346, yaw);
        this.staticM.box(3.06, 0.3, 14.2, mx - rx * 1.9, H + 1.5, mz - rz * 1.9, 0x7c3a8c, yaw);
      }
      s += L;
    }
  }

  private buildElevated(c: number) {
    const H = 8.5;
    const len = this.half * 2 + 30;
    const steel = 0x4f5a5c;
    const dark = 0x384143;
    this.staticM.box(8.6, 0.7, len, c, H, 0, steel);
    for (const e of [-1, 1]) {
      this.staticM.box(0.5, 1.8, len, c + e * 4.3, H - 0.3, 0, dark);
      // rails
      this.staticM.box(0.15, 0.2, len, c + e * 1.9 + 0.7, H + 0.45, 0, 0x9aa3ad);
      this.staticM.box(0.15, 0.2, len, c + e * 1.9 - 0.7, H + 0.45, 0, 0x9aa3ad);
    }
    const near = (z: number) => {
      for (let j = 0; j <= cfg.blocks; j++) if (Math.abs(z - this.roadCoord(j)) < 9.5) return true;
      return false;
    };
    for (let z = -this.half; z <= this.half; z += 12) {
      if (near(z)) continue;
      for (const e of [-1, 1]) {
        this.staticM.box(0.7, H - 0.4, 0.7, c + e * 6.3, (H - 0.4) / 2, z, steel);
        this.boxCollider(0.7, H - 0.4, 0.7, c + e * 6.3, (H - 0.4) / 2, z, 'metal');
        this.piece(0.25, 3, 0.25, c + e * 5.4, H - 1.8, z, dark, 0, 0, e * 0.7);
      }
      this.staticM.box(13.3, 0.6, 0.7, c, H - 0.6, z, dark);
    }
    // a parked train of four cars
    const z0 = -40;
    for (let k = 0; k < 4; k++) {
      const z = z0 + k * 15;
      this.staticM.box(3, 3.2, 14.2, c - 1.9, H + 2.2, z, 0xc5cbd2);
      this.staticM.box(3.05, 0.9, 13.6, c - 1.9, H + 2.6, z, 0x2d3346); // window band
      this.staticM.box(3.06, 0.3, 14.2, c - 1.9, H + 1.5, z, 0x7c3a8c); // stripe
    }
  }

  private addStreetTrees(cx: number, cz: number) {
    const p = this.district.streetTrees;
    if (p <= 0) return;
    const edge = cfg.blockSize / 2 - 0.9;
    const y = cfg.sidewalkHeight;
    for (const [ox, oz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      for (const along of [-13.5, -4.5, 4.5, 13.5]) {
        if (this.rand() >= p) continue;
        const x = cx + ox * edge + (oz !== 0 ? along : 0);
        const z = cz + oz * edge + (ox !== 0 ? along : 0);
        const s = 0.85 + this.rand() * 0.35;
        const leaves = this.district.treeColors;
        const leaf = leaves[Math.floor(this.rand() * leaves.length)];
        this.staticM.add(new THREE.CylinderGeometry(0.16 * s, 0.22 * s, 2.6 * s, 5), 0x6e5038, new THREE.Matrix4().makeTranslation(x, y + 1.3 * s, z));
        this.staticM.add(new THREE.IcosahedronGeometry(1.7 * s, 0), leaf, new THREE.Matrix4().makeTranslation(x, y + 3.6 * s, z));
        const col = this.world.createCollider(RAPIER.ColliderDesc.cylinder(1.3 * s, 0.25).setCollisionGroups(GROUP_STATIC), this.staticBody(x, y + 1.3 * s, z));
        tagCollider(col, { material: 'wood' });
      }
    }
  }

  /** Brooklyn: a granite bridge tower with two pointed arches, cables down to the plaza (fictional). */
  private buildBridgeTower(cx: number, cz: number) {
    const y = cfg.sidewalkHeight;
    this.lot = { cx, cz, ts: false };
    const stone = 0xb7a58c;
    const darkStone = 0x8f7f6a;
    this.staticM.box(29, 0.05, 29, cx, y + 0.03, cz, 0xa89c8e);
    const legH = 34;
    for (const e of [-1, 1]) {
      this.staticM.box(5, legH, 7, cx + e * 8, y + legH / 2, cz, stone);
      this.boxCollider(5, legH, 7, cx + e * 8, y + legH / 2, cz, 'concrete');
      this.staticM.box(5.6, 1, 7.6, cx + e * 8, y + 0.5, cz, darkStone);
    }
    // upper body above the arch + cornice
    this.staticM.box(21, 12, 7, cx, y + legH + 6, cz, stone);
    this.staticM.box(22, 1, 8, cx, y + legH + 12.4, cz, darkStone);
    this.staticM.box(22, 0.8, 8, cx, y + legH, cz, darkStone);
    // pointed arch top inside the opening
    for (const e of [-1, 1]) this.piece(7.2, 1.6, 7, cx + e * 2.7, y + legH - 3.2, cz, stone, 0, 0, -e * 0.75);
    // twin gothic windows in the upper body
    for (const e of [-1, 1]) {
      this.staticM.box(3, 7, 7.2, cx + e * 4.5, y + legH + 6, cz, 0x5d5a66);
      this.piece(2.2, 0.5, 7.3, cx + e * 4.5 - 0.75, y + legH + 9.8, cz, stone, 0, 0, 0.8);
      this.piece(2.2, 0.5, 7.3, cx + e * 4.5 + 0.75, y + legH + 9.8, cz, stone, 0, 0, -0.8);
    }
    // suspension cables from the top down to anchors at the plaza edges
    const top = y + legH + 12;
    for (const e of [-1, 1]) {
      for (const sz of [-1, 1]) {
        const x = cx + e * 8;
        const z1 = cz + sz * 14;
        const dz = z1 - cz;
        const dy = top - (y + 1);
        const L = Math.hypot(dz, dy);
        const pitch = Math.atan2(dz, dy);
        this.piece(0.35, L, 0.35, x, y + 1 + dy / 2, cz + dz / 2, 0xd9d4c7, 0, pitch);
        this.staticM.box(1.6, 1.2, 1.6, x, y + 0.6, z1, darkStone);
        this.boxCollider(1.6, 1.2, 1.6, x, y + 0.6, z1, 'concrete');
      }
    }
  }

  /** Bronx: a ballpark – arched outer wall, stands, green field, light towers (fictional). */
  private buildStadium(cx: number, cz: number) {
    const y = cfg.sidewalkHeight;
    this.lot = { cx, cz, ts: false };
    const R = 13.6;
    const segs = 20;
    const wallH = 11;
    const seg = (2 * Math.PI * R) / segs + 0.2;
    for (let k = 0; k < segs; k++) {
      const a = (k / segs) * Math.PI * 2;
      const x = cx + Math.sin(a) * R;
      const z = cz + Math.cos(a) * R;
      this.staticM.box(seg, wallH, 1, x, y + wallH / 2, z, 0xd9d1c3, a);
      // arched openings on the outside
      this.staticM.box(seg * 0.45, 4, 1.05, x, y + 6.5, z, 0x4a4552, a);
      this.staticM.box(seg * 0.6, 0.6, 1.1, x, y + wallH, z, 0x2d5a8c, a);
      // stands inside, tilted towards the field
      const ri = R - 3.2;
      this.piece(seg * 0.8, 0.6, 6, cx + Math.sin(a) * ri, y + 6, cz + Math.cos(a) * ri, k % 2 ? 0x2f6fa3 : 0x3c7db5, a, -0.75);
    }
    const c = this.world.createCollider(RAPIER.ColliderDesc.cylinder(wallH / 2, R + 0.5).setCollisionGroups(GROUP_STATIC), this.staticBody(cx, y + wallH / 2, cz));
    tagCollider(c, { material: 'concrete' });
    this.staticM.add(new THREE.CylinderGeometry(9, 9, 0.3, 20), 0x5aa64b, new THREE.Matrix4().makeTranslation(cx, y + 0.3, cz));
    this.staticM.add(new THREE.CylinderGeometry(3, 3, 0.32, 4), 0xc99a6a, new THREE.Matrix4().makeTranslation(cx, y + 0.32, cz + 2));
    for (const [ox, oz] of [[1, 1], [-1, 1], [1, -1], [-1, -1]]) {
      const x = cx + ox * 12.5;
      const z = cz + oz * 12.5;
      this.staticM.box(0.6, 24, 0.6, x, y + 12, z, 0x6b737a);
      this.staticM.box(4, 2.4, 0.5, x, y + 24, z, 0xfff3c4, Math.atan2(ox, oz));
    }
  }

  /** Docks: a ship-to-shore container crane with its boom over the street, a box hanging from it. */
  private buildGantry(cx: number, cz: number) {
    const y = cfg.sidewalkHeight;
    this.lot = { cx, cz, ts: false };
    const red = 0xc8453a;
    const white = 0xe9e4dc;
    this.staticM.box(29, 0.04, 29, cx, y + 0.02, cz, 0x8a847c);
    const legH = 30;
    for (const ex of [-1, 1]) {
      for (const ez of [-1, 1]) {
        this.staticM.box(1.4, legH, 1.4, cx + ex * 9, y + legH / 2, cz + ez * 6, red);
        this.boxCollider(1.4, legH, 1.4, cx + ex * 9, y + legH / 2, cz + ez * 6, 'metal');
        this.staticM.box(2.4, 1.2, 3, cx + ex * 9, y + 0.6, cz + ez * 6, 0x3a3742); // bogie
      }
      this.staticM.box(1, 1, 13.4, cx + ex * 9, y + 12, cz, red);
      this.staticM.box(1, 1, 13.4, cx + ex * 9, y + legH, cz, red);
    }
    for (const ez of [-1, 1]) this.staticM.box(19.4, 1.2, 1, cx, y + legH, cz + ez * 6, red);
    // boom reaching out over the street to the east
    this.staticM.box(60, 2.2, 3, cx + 12, y + legH + 2, cz, white);
    this.staticM.box(60, 0.4, 3.2, cx + 12, y + legH + 0.8, cz, red);
    // A-frame with stays
    this.staticM.box(1, 14, 1, cx - 9, y + legH + 9, cz, white);
    this.staticM.box(1, 14, 1, cx + 9, y + legH + 9, cz, white);
    this.staticM.box(19, 1, 1, cx, y + legH + 16, cz, white);
    for (const [x1, len] of [[cx + 42, 1], [cx - 18, 1]] as [number, number][]) {
      const xa = x1 > cx ? cx + 9 : cx - 9;
      const dx = x1 - xa;
      const dy = -14;
      const L = Math.hypot(dx, dy) * len;
      this.piece(L, 0.3, 0.3, xa + dx / 2, y + legH + 16 + dy / 2, cz, 0xd9d4c7, 0, 0, Math.atan2(dy, dx));
    }
    // machinery house and trolley with a hanging container
    this.staticM.box(8, 4, 5, cx - 12, y + legH + 5, cz, white);
    const tx = cx + 25;
    this.staticM.box(3, 1.5, 3.6, tx, y + legH + 0.2, cz, 0x3a3742);
    for (const e of [-1, 1]) this.staticM.box(0.08, 16, 0.08, tx + e * 1.2, y + legH - 8, cz, 0x333333);
    this.staticM.box(12.4, 0.5, 2.6, tx, y + legH - 16, cz, 0xf2b01e, Math.PI / 2);
    this.staticM.box(12, 2.6, 2.44, tx, y + legH - 17.6, cz, 0x2f6fa3, Math.PI / 2);
    // a few boxes waiting under the crane
    this.container(cx, y, cz - 10.5, 0);
    this.container(cx, y, cz + 10.5, 0);
  }

  /**
   * Financial District: a classical exchange hall facing the avenue (columns, pediment, a gold frieze sign;
   * the steps are a ramp, so you can drive up into the colonnade) with a glass tower behind it (fictional).
   */
  private buildExchange(cx: number, cz: number) {
    const y = cfg.sidewalkHeight;
    const inner = cfg.blockSize / 2 - cfg.sidewalkWidth;
    this.lot = { cx, cz, ts: false };
    this.building(cx + 3, cx + inner, cz - inner, cz + inner, 52, this.district.glassColors[0] ?? palette.glass);
    const stone = 0xe9e3d6;
    const shade = 0xcfc6b4;
    const x0 = cx - inner; // front (west)
    const D = 26; // width along z
    const H = 11; // column height
    const base = 1.2;
    // steps (visual) + wedge collider
    for (let k = 0; k < 3; k++) this.staticM.box(1.2, base * (k + 1) / 3, D + 2, x0 + 3 * 1.2 - (k + 0.5) * 1.2, y + (base * (k + 1)) / 6, cz, shade);
    {
      const pts = [[0, 0, -D / 2 - 1], [0, 0, D / 2 + 1], [3.6, 0, -D / 2 - 1], [3.6, 0, D / 2 + 1], [3.6, base, -D / 2 - 1], [3.6, base, D / 2 + 1]];
      const flatPts = new Float32Array(pts.flat());
      const c = this.world.createCollider(RAPIER.ColliderDesc.convexHull(flatPts)!.setCollisionGroups(GROUP_STATIC).setFriction(0.7), this.staticBody(x0, y, cz));
      tagCollider(c, { material: 'concrete', surface: 'asphalt' });
    }
    const px0 = x0 + 3.6;
    const px1 = cx + 3;
    this.staticM.box(px1 - px0, base, D + 2, (px0 + px1) / 2, y + base / 2, cz, stone);
    this.boxCollider(px1 - px0, base, D + 2, (px0 + px1) / 2, y + base / 2, cz, 'concrete', 'asphalt');
    // inner hall
    const hx0 = px0 + 4.5;
    this.buildingM.box(px1 - hx0, H, D - 2, (hx0 + px1) / 2, y + base + H / 2, cz, stone);
    this.boxCollider(px1 - hx0, H, D - 2, (hx0 + px1) / 2, y + base + H / 2, cz, 'concrete');
    // columns
    for (let k = 0; k < 8; k++) {
      const z = cz - D / 2 + 1.4 + (k * (D - 2.8)) / 7;
      const x = px0 + 1.4;
      this.staticM.add(new THREE.CylinderGeometry(0.62, 0.72, H - 1, 10), stone, new THREE.Matrix4().makeTranslation(x, y + base + (H - 1) / 2 + 0.3, z));
      this.staticM.box(1.7, 0.4, 1.7, x, y + base + 0.2, z, shade);
      this.staticM.box(1.8, 0.5, 1.8, x, y + base + H - 0.45, z, shade);
      const c = this.world.createCollider(RAPIER.ColliderDesc.cylinder(H / 2, 0.7).setCollisionGroups(GROUP_STATIC), this.staticBody(x, y + base + H / 2, z));
      tagCollider(c, { material: 'concrete' });
    }
    // entablature, frieze sign, pediment
    const top = y + base + H;
    this.staticM.box(px1 - px0 + 0.6, 2.2, D + 1, (px0 + px1) / 2 - 0.3, top + 1.1, cz, stone);
    this.staticM.box(px1 - px0 + 1, 0.4, D + 1.6, (px0 + px1) / 2 - 0.3, top + 2.4, cz, shade);
    const ped = new ConvexGeometry([
      [0, 0, -D / 2 - 0.8], [0, 0, D / 2 + 0.8], [0, 4.6, 0], [px1 - px0, 0, -D / 2 - 0.8], [px1 - px0, 0, D / 2 + 0.8], [px1 - px0, 4.6, 0],
    ].map(([a, b, c]) => new THREE.Vector3(a, b, c)));
    this.staticM.add(ped, stone, new THREE.Matrix4().makeTranslation(px0 - 0.8, top + 2.6, cz));
    const c = document.createElement('canvas');
    c.width = 1024;
    c.height = 96;
    const g = c.getContext('2d')!;
    g.fillStyle = '#e9e3d6';
    g.fillRect(0, 0, 1024, 96);
    g.fillStyle = '#b08a3e';
    g.font = '900 64px Nunito, sans-serif';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText('STOCK  EXCHANGE', 512, 52);
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    const sign = new THREE.Mesh(new THREE.PlaneGeometry(D - 2, 1.8), new THREE.MeshLambertMaterial({ map: tex }));
    sign.position.set(px0 - 0.32, top + 1.1, cz);
    sign.rotation.y = -Math.PI / 2;
    this.scene.add(sign);
    // flag on the roof
    this.staticM.box(0.15, 8, 0.15, cx - 1, top + 2.6 + 4, cz, 0xc9cfd6);
    this.staticM.box(0.06, 2.4, 3.6, cx - 1, top + 9.2, cz + 1.85, 0x1f3a8a);
    this.staticM.box(0.07, 0.8, 3.6, cx - 1, top + 9.2, cz + 1.85, 0xd9b25a);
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
          const ave = this.district.avenues[i + (ox > 0 ? 1 : 0)];
          const street = this.district.streets[Math.round((pos.z + (cfg.blocks / 2) * P) / P)];
          address = `${ave} & ${street}`;
        } else {
          const street = this.district.streets[j + (oz > 0 ? 1 : 0)];
          const ave = this.district.avenues[Math.round((pos.x + (cfg.blocks / 2) * P) / P)];
          address = `${street} & ${ave}`;
        }
        this.spawnPoints.push({ pos, out, block: [i, j], address });
      }
    }
  }

  private addStreetFurniture(cx: number, cz: number, isPark: boolean) {
    const edge = cfg.blockSize / 2 - 0.7;
    const y = cfg.sidewalkHeight;
    if (this.rand() < 0.5) {
      const hz = cz + (this.rand() - 0.5) * 20;
      this.props.hydrant(cx + edge, hz, y);
    }
    if (!isPark && this.rand() < 0.4) {
      const tx = cx - (this.rand() - 0.5) * 20;
      this.props.trashCan(tx, cz - edge, y);
    }
    this.dress.lamps(cx, cz);
  }
}


