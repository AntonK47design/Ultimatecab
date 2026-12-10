import * as THREE from 'three';
import { ConvexGeometry } from 'three/examples/jsm/geometries/ConvexGeometry.js';
import { cityConfig as cfg } from '../config/city';
import type { District, Theme } from '../config/districts';
import type { Merger } from './Merger';
import type { ImpactMaterial } from './physics';

export interface DressApi {
  district: District;
  scene: THREE.Scene;
  /** flat-shaded vertex-colour layer */
  staticM: Merger;
  /** unlit glowing parts (bulbs, lamps, aircraft lights) */
  glowM: Merger;
  rand: () => number;
  box(w: number, h: number, d: number, x: number, y: number, z: number, mat: ImpactMaterial, rotY?: number): void;
  cyl(halfH: number, r: number, x: number, y: number, z: number, mat: ImpactMaterial): void;
  piece(w: number, h: number, d: number, x: number, y: number, z: number, color: number, yaw?: number, pitch?: number, roll?: number): void;
  half: number;
  ring: number;
  /** a spot on a sidewalk that is road now (a bend swings through): no lamp there */
  isRoad?: (x: number, z: number) => boolean;
}

const at = (x: number, y: number, z: number) => new THREE.Matrix4().makeTranslation(x, y, z);

/**
 * The look of each district beyond Midtown's billboards (M6):
 * - Brownstones: string lights and bunting over the centre crossing, café tables, cast-iron lamps, cobbles.
 * - Harbor: a quay on the south side with water, a moored container ship, quay cranes, a lighthouse with
 *   a turning beam, circling gulls; party lights over the centre crossing, sodium lamps, concrete slabs.
 * - Financial District: slim steel lamps, helipads and antenna spires with red lights on the towers.
 * Facade details (stoops, warehouse doors, pilasters) are in CityDecor.
 */
export class DistrictDress {
  private updaters: ((dt: number) => void)[] = [];

  constructor(private a: DressApi) {}

  get theme(): Theme {
    return this.a.district.theme;
  }

  update(dt: number) {
    for (const u of this.updaters) u(dt);
  }

  // ---------------------------------------------------------------- ground
  /** The ground plane with the district's road texture; on the harbour it stops at the quay. */
  ground(G: number): THREE.Mesh {
    const d = this.a.district;
    const tile = this.theme === 'brownstone' ? 3 : this.theme === 'harbor' ? 8 : 0;
    const tex = tile ? groundTexture(this.theme, d.roadColor) : null;
    const mat = new THREE.MeshLambertMaterial(tex ? { map: tex } : { color: d.roadColor });
    let depth = G;
    let oz = 0;
    if (this.theme === 'harbor') {
      // ground ends at the quay edge (south), water beyond
      const south = this.a.ring + quay;
      depth = south + G / 2;
      oz = (south - G / 2) / 2;
    }
    if (tex) tex.repeat.set(G / tile, depth / tile);
    const geo = new THREE.PlaneGeometry(G, depth);
    geo.rotateX(-Math.PI / 2);
    const m = new THREE.Mesh(geo, mat);
    m.position.z = oz;
    return m;
  }

  // ---------------------------------------------------------------- lamps
  /** Street lamps at the four corners of a block, styled per district. */
  lamps(cx: number, cz: number) {
    const t = this.theme;
    if (t === 'midtown') return;
    const { staticM: S, glowM: L } = this.a;
    const e = cfg.blockSize / 2 - 0.55;
    const y = cfg.sidewalkHeight;
    for (const [sx, sz] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) {
      const x = cx + sx * e;
      const z = cz + sz * (e - 5);
      if (this.a.isRoad?.(x, z)) continue;
      if (t === 'brownstone') {
        S.box(0.5, 0.6, 0.5, x, y + 0.3, z, 0x1f1d24);
        S.box(0.15, 3.6, 0.15, x, y + 2.2, z, 0x1f1d24);
        S.box(0.5, 0.08, 0.5, x, y + 4, z, 0x1f1d24);
        L.box(0.36, 0.55, 0.36, x, y + 4.32, z, 0xffd98a);
        S.add(new THREE.ConeGeometry(0.42, 0.4, 4), 0x1f1d24, new THREE.Matrix4().compose(new THREE.Vector3(x, y + 4.8, z), new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), Math.PI / 4), new THREE.Vector3(1, 1, 1)));
        this.a.cyl(2, 0.15, x, y + 2, z, 'metal');
      } else if (t === 'harbor') {
        const H = 7.5;
        S.add(new THREE.CylinderGeometry(0.1, 0.14, H, 6), 0x5c646b, at(x, y + H / 2, z));
        S.box(2.2, 0.14, 0.14, x + sx * 1, y + H, z, 0x5c646b);
        S.box(0.9, 0.3, 0.5, x + sx * 2, y + H - 0.1, z, 0x3c4248);
        L.box(0.7, 0.08, 0.36, x + sx * 2, y + H - 0.3, z, 0xffa53d);
        this.a.cyl(H / 2, 0.15, x, y + H / 2, z, 'metal');
      } else {
        const H = 6.8;
        S.add(new THREE.CylinderGeometry(0.07, 0.11, H, 8), 0xb9c1ca, at(x, y + H / 2, z));
        S.box(2.6, 0.1, 0.12, x, y + H, z, 0xb9c1ca);
        for (const k of [-1, 1]) {
          S.box(0.8, 0.18, 0.32, x + k * 1.3, y + H - 0.05, z, 0x8a939c);
          L.box(0.7, 0.05, 0.26, x + k * 1.3, y + H - 0.17, z, 0xeaf5ff);
        }
        this.a.cyl(H / 2, 0.13, x, y + H / 2, z, 'metal');
      }
    }
  }

  // ---------------------------------------------------------------- centre crossing
  /** Signature dressing around the centre crossing (0, 0). */
  centre() {
    const t = this.theme;
    if (t === 'brownstone' || t === 'harbor') {
      const bulbs = t === 'brownstone' ? [0xffe6a8, 0xffd27a, 0xfff3d1] : [0xff4f9a, 0x3fe0d0, 0xffd23f, 0x8cff6a, 0xb68cff];
      const flags = t === 'brownstone' ? [0xc8453a, 0xf2b01e, 0x2f6fa3, 0xf3efe6, 0x4f9a48] : [0xff3d7f, 0x1fd1c1, 0xffc21a, 0xffffff];
      const R = cfg.roadWidth / 2 + 0.6;
      // lines across the four roads leaving the crossing, every 10 m
      for (const d of [14, 24, 34, 44]) {
        for (const s of [-1, 1]) {
          const bunting = d % 20 === 14;
          this.lightString(-R, s * d, R, s * d, 6.2, 0.9, bulbs, bunting ? flags : null, true);
          this.lightString(s * d, -R, s * d, R, 6.2, 0.9, bulbs, bunting ? flags : null, true);
        }
      }
      // two diagonals over the crossing itself
      this.lightString(-R, -R, R, R, 7.4, 1.6, bulbs, flags, false);
      this.lightString(-R, R, R, -R, 7.4, 1.6, bulbs, flags, false);
    }
    if (t === 'brownstone') this.cafes();
    if (t === 'harbor') this.partyFlags();
  }

  /** Bulbs on a sagging wire between two poles (on the sidewalks), optional bunting below. */
  private lightString(x0: number, z0: number, x1: number, z1: number, y: number, sag: number, bulbs: number[], flags: number[] | null, poles: boolean) {
    const { staticM: S, glowM: L } = this.a;
    const base = cfg.sidewalkHeight;
    if (poles) {
      for (const [x, z] of [[x0, z0], [x1, z1]]) {
        S.add(new THREE.CylinderGeometry(0.08, 0.1, y + 0.4, 6), 0x2a2830, at(x, base + (y + 0.4) / 2, z));
        this.a.cyl((y + 0.4) / 2, 0.12, x, base + (y + 0.4) / 2, z, 'metal');
      }
    }
    const len = Math.hypot(x1 - x0, z1 - z0);
    const n = Math.max(4, Math.round(len / 0.9));
    const yaw = Math.atan2(-(z1 - z0), x1 - x0);
    const pt = (k: number) => {
      const u = k / n;
      return new THREE.Vector3(x0 + (x1 - x0) * u, base + y - sag * 4 * u * (1 - u), z0 + (z1 - z0) * u);
    };
    let prev = pt(0);
    for (let k = 1; k <= n; k++) {
      const p = pt(k);
      const seg = Math.hypot(len / n, p.y - prev.y);
      this.a.piece(seg, 0.03, 0.03, (p.x + prev.x) / 2, (p.y + prev.y) / 2, (p.z + prev.z) / 2, 0x2a2830, yaw, 0, Math.atan2(p.y - prev.y, len / n));
      if (k < n) {
        L.box(0.17, 0.2, 0.17, p.x, p.y - 0.14, p.z, bulbs[k % bulbs.length]);
        if (flags && k % 2 === 1) {
          const g = new THREE.ConeGeometry(0.3, 0.6, 3);
          g.rotateX(Math.PI);
          g.scale(1, 1, 0.25);
          S.add(g, flags[(k >> 1) % flags.length], new THREE.Matrix4().compose(new THREE.Vector3(p.x, p.y - 0.4, p.z), new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), yaw), new THREE.Vector3(1, 1, 1)));
        }
      }
      prev = p;
    }
  }

  /** Brownstones: café tables with striped umbrellas on the sidewalks around the centre. */
  private cafes() {
    const { staticM: S, rand } = this.a;
    const y = cfg.sidewalkHeight;
    const off = cfg.roadWidth / 2 + 1.9; // middle of the sidewalk
    const umbrellas = [0xc8453a, 0x2f6f6a, 0xf2b01e, 0xe9e4dc, 0x3b4f8c];
    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) {
        for (const along of [14, 19, 24]) {
          for (const [x, z] of [[sx * off, sz * along], [sx * along, sz * off]]) {
            const c = umbrellas[Math.floor(rand() * umbrellas.length)];
            S.add(new THREE.CylinderGeometry(0.5, 0.5, 0.06, 10), 0xe9e4dc, at(x, y + 0.75, z));
            S.add(new THREE.CylinderGeometry(0.05, 0.05, 2.4, 5), 0x2a2830, at(x, y + 1.2, z));
            S.add(new THREE.ConeGeometry(1.25, 0.55, 8), c, at(x, y + 2.5, z));
            for (const k of [-1, 1]) S.box(0.42, 0.5, 0.42, x + k * 0.8, y + 0.25, z, 0x5a3f2e);
            this.a.cyl(0.4, 0.55, x, y + 0.4, z, 'wood');
          }
        }
      }
    }
  }

  /** Harbor: tall flag poles with pennants on the four corners of the centre crossing. */
  private partyFlags() {
    const { staticM: S } = this.a;
    const y = cfg.sidewalkHeight;
    const e = cfg.roadWidth / 2 + 1.2;
    const cols = [0xff3d7f, 0x1fd1c1, 0xffc21a, 0x6a5acd];
    let k = 0;
    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) {
        const x = sx * e;
        const z = sz * e;
        S.add(new THREE.CylinderGeometry(0.08, 0.12, 11, 6), 0xd9d4c7, at(x, y + 5.5, z));
        S.box(2.6, 1.5, 0.06, x + sx * 1.35, y + 10, z, cols[k++ % cols.length]);
        this.a.cyl(5.5, 0.14, x, y + 5.5, z, 'metal');
      }
    }
  }

  // ---------------------------------------------------------------- plazas
  /** The middle of a plaza: a fountain, an anchor or a golden globe. Returns false for the default planter. */
  plazaPiece(cx: number, cz: number): boolean {
    const t = this.theme;
    if (t === 'midtown') return false;
    const { staticM: S, glowM: L } = this.a;
    const y = cfg.sidewalkHeight;
    if (t === 'brownstone') {
      S.add(new THREE.CylinderGeometry(2.4, 2.6, 0.7, 12), 0xb7a58c, at(cx, y + 0.35, cz));
      L.add(new THREE.CylinderGeometry(2.1, 2.1, 0.05, 12), 0x8fd0e8, at(cx, y + 0.62, cz));
      S.add(new THREE.CylinderGeometry(0.35, 0.5, 1.8, 8), 0xb7a58c, at(cx, y + 1.3, cz));
      S.add(new THREE.CylinderGeometry(1.1, 0.4, 0.4, 10), 0xb7a58c, at(cx, y + 2.3, cz));
      L.add(new THREE.ConeGeometry(0.5, 1.2, 8), 0xbfe8f5, at(cx, y + 3, cz));
      this.a.cyl(0.35, 2.5, cx, y + 0.35, cz, 'concrete');
      return true;
    }
    S.add(new THREE.CylinderGeometry(2, 2.2, 0.8, 8), t === 'harbor' ? 0x6f7479 : 0x2b2a30, at(cx, y + 0.4, cz));
    this.a.cyl(0.4, 2.1, cx, y + 0.4, cz, 'concrete');
    if (t === 'harbor') {
      // anchor sculpture
      const iron = 0x2f3640;
      S.box(0.5, 5, 0.5, cx, y + 3.3, cz, iron);
      S.box(2.4, 0.4, 0.4, cx, y + 5.2, cz, iron);
      S.add(new THREE.TorusGeometry(0.55, 0.14, 6, 12), iron, at(cx, y + 6.2, cz));
      const arm = new THREE.TorusGeometry(1.8, 0.24, 6, 16, Math.PI);
      arm.rotateZ(Math.PI);
      S.add(arm, iron, at(cx, y + 2.6, cz));
      for (const k of [-1, 1]) S.add(new THREE.ConeGeometry(0.4, 0.9, 4), iron, at(cx + k * 1.8, y + 2.9, cz));
      this.a.cyl(2.5, 0.5, cx, y + 3.3, cz, 'metal');
    } else {
      // golden globe on a black plinth
      S.box(1.6, 2.4, 1.6, cx, y + 2, cz, 0x2b2a30);
      S.add(new THREE.IcosahedronGeometry(1.7, 1), 0xd9a63a, at(cx, y + 4.9, cz));
      S.add(new THREE.TorusGeometry(2.2, 0.09, 6, 24), 0xf2c14e, new THREE.Matrix4().compose(new THREE.Vector3(cx, y + 4.9, cz), new THREE.Quaternion().setFromEuler(new THREE.Euler(1.2, 0, 0.4)), new THREE.Vector3(1, 1, 1)));
      this.a.cyl(2.5, 0.9, cx, y + 3, cz, 'metal');
    }
    return true;
  }

  // ---------------------------------------------------------------- roofs
  /** Extra roof shapes: sawtooth sheds in the harbour, helipads and spires on finance towers, chimneys on brownstones. */
  roof(cx: number, cz: number, w: number, d: number, top: number, h: number, color: number) {
    const t = this.theme;
    const { staticM: S, glowM: L, rand } = this.a;
    if (t === 'harbor' && h < 15 && w > 8) {
      const n = Math.floor(w / 4.2);
      const tw = w / n;
      const roofCol = new THREE.Color(color).multiplyScalar(0.75).getHex();
      for (let k = 0; k < n; k++) {
        const x = cx - w / 2 + tw * (k + 0.5);
        this.a.piece(Math.hypot(tw, 2) - 0.1, 0.2, d - 0.6, x, top + 1, cz, roofCol, 0, 0, Math.atan2(2, tw));
        S.box(0.12, 2, d - 0.6, x + tw / 2 - 0.08, top + 1, cz, 0x9fc0d4);
      }
    } else if (t === 'finance' && h > 30) {
      if (rand() < 0.45) {
        const sh = 8 + rand() * 10;
        S.add(new THREE.CylinderGeometry(0.12, 0.35, sh, 6), 0xc9cfd6, at(cx, top + sh / 2, cz));
        L.box(0.4, 0.4, 0.4, cx, top + sh + 0.2, cz, 0xff3030);
      } else if (rand() < 0.5 && Math.min(w, d) > 10) {
        const r = Math.min(w, d) * 0.36;
        S.add(new THREE.CylinderGeometry(r, r, 0.3, 16), 0x3a3d44, at(cx, top + 0.25, cz));
        S.box(0.5, 0.05, 2.6, cx - 0.8, top + 0.42, cz, 0xffc21a);
        S.box(0.5, 0.05, 2.6, cx + 0.8, top + 0.42, cz, 0xffc21a);
        S.box(1.1, 0.05, 0.45, cx, top + 0.42, cz, 0xffc21a);
        for (let k = 0; k < 8; k++) {
          const a = (k / 8) * Math.PI * 2;
          L.box(0.22, 0.15, 0.22, cx + Math.cos(a) * (r - 0.3), top + 0.45, cz + Math.sin(a) * (r - 0.3), k % 2 ? 0x7cff8a : 0xffd84a);
        }
      }
      for (const [sx, sz] of [[1, 1], [-1, -1]]) L.box(0.3, 0.3, 0.3, cx + (sx * w) / 2, top + 0.6, cz + (sz * d) / 2, 0xff3030);
    } else if (t === 'brownstone') {
      for (let k = 0; k < 3; k++) {
        if (rand() > 0.6) continue;
        const x = cx + (rand() - 0.5) * (w - 2);
        const z = cz + (rand() - 0.5) * (d - 2);
        S.box(0.9, 1.6, 0.7, x, top + 0.8, z, 0x7a3f30);
        S.box(1.05, 0.2, 0.85, x, top + 1.65, z, 0x4a3a35);
      }
    }
  }

  // ---------------------------------------------------------------- harbour waterfront
  /** South side of the harbour: quay with bollards, water, a moored container ship, cranes, a lighthouse, gulls. */
  waterfront() {
    if (this.theme !== 'harbor') return;
    const { staticM: S, glowM: L, rand, ring, half } = this.a;
    const edge = ring + quay; // quay edge (z)
    // water
    const W = 1600;
    const D = 500;
    const tex = waterTexture();
    tex.repeat.set(W / 24, D / 24);
    const geo = new THREE.PlaneGeometry(W, D);
    geo.rotateX(-Math.PI / 2);
    const water = new THREE.Mesh(geo, new THREE.MeshLambertMaterial({ map: tex }));
    water.position.set(0, -0.8, edge + D / 2);
    this.a.scene.add(water);
    this.updaters.push((dt) => {
      tex.offset.x += dt * 0.012;
      tex.offset.y += dt * 0.02;
    });
    // quay wall face, hazard stripes, bollards along the drivable edge, a railing in front of the boundary
    S.box(W, 1.2, 1, 0, -0.6, edge + 0.5, 0x5f5a55);
    S.box(W, 0.12, 0.6, 0, 0.06, edge - 0.3, 0xd9d4c7);
    // (the promenade itself is built by the city, at sidewalk height, see City.buildPromenade)
    const y = cfg.sidewalkHeight;
    for (let x = -half - 40; x < half + 40; x += 2) S.box(1, 0.03, 0.5, x, y + 0.02, edge - 1.6, (Math.round(x / 2) & 1) ? 0x222222 : 0xffc21a);
    for (let x = -half; x <= half; x += 9) {
      S.add(new THREE.CylinderGeometry(0.32, 0.4, 0.75, 8), 0x2b2f36, at(x, y + 0.38, edge - 2.4));
      S.add(new THREE.CylinderGeometry(0.42, 0.42, 0.12, 8), 0x2b2f36, at(x, y + 0.78, edge - 2.4));
      this.a.cyl(0.4, 0.42, x, y + 0.4, edge - 2.4, 'metal');
    }
    for (let x = -half - 40; x < half + 40; x += 3) S.box(0.08, 1.1, 0.08, x, y + 0.55, edge - 0.9, 0xc9c2b6);
    S.box(half * 2 + 80, 0.08, 0.08, 0, y + 1.05, edge - 0.9, 0xc9c2b6);
    S.box(half * 2 + 80, 0.06, 0.06, 0, y + 0.6, edge - 0.9, 0xc9c2b6);

    // moored container ship
    const sz = edge + 16;
    const sx = -20;
    const L0 = 150;
    S.box(L0, 9, 24, sx, 1, sz, 0x24324a);
    S.box(L0 + 0.2, 1.3, 24.2, sx, -0.2, sz, 0xa83232);
    S.box(17, 9, 17, sx + L0 / 2, 1, sz, 0x24324a, Math.PI / 4);
    S.box(L0, 0.5, 24.3, sx, 5.3, sz, 0xe9e4dc);
    const stern = sx - L0 / 2 + 10;
    S.box(14, 13, 20, stern, 12, sz, 0xf3efe6);
    S.box(14.2, 1.1, 20.2, stern, 16.5, sz, 0x2d3346);
    S.box(16, 1.4, 27, stern, 18.6, sz, 0xf3efe6);
    S.box(5, 7, 5, stern - 4, 22, sz, 0xc8453a);
    S.box(5.1, 1.4, 5.1, stern + -4, 25, sz, 0x222222);
    const cols = [0xc8453a, 0x2f6fa3, 0x2a8c82, 0xe0892f, 0x8b8f96, 0x6b4f8a, 0xd9c14a];
    for (let bx = stern + 13; bx < sx + L0 / 2 - 10; bx += 12.6) {
      for (let row = -3.5; row <= 3.5; row++) {
        const n = 1 + Math.floor(rand() * 4);
        for (let l = 0; l < n; l++) S.box(12, 2.5, 2.4, bx, 6.85 + l * 2.6, sz + row * 2.6, cols[Math.floor(rand() * cols.length)]);
      }
    }
    // quay cranes with booms over the ship
    for (const qx of [-80, 30]) this.quayCrane(qx, edge + 4); // legs clear of the bays of the street
    // a tug and two sailboats
    S.box(14, 3, 5.5, 70, 0.4, edge + 40, 0xc8453a);
    S.box(14.1, 0.6, 5.6, 70, 1.6, edge + 40, 0x222222);
    S.box(5, 3.2, 4, 68, 3.4, edge + 40, 0xf3efe6);
    S.box(1.4, 3, 1.4, 64.5, 4, edge + 40, 0x222222);
    for (const [bx, bz] of [[120, edge + 70], [-140, edge + 55], [10, edge + 95]]) {
      S.box(7, 1, 2.4, bx, 0, bz, 0xf3efe6);
      S.add(new THREE.CylinderGeometry(0.08, 0.08, 9, 5), 0xd9d4c7, at(bx, 5, bz));
      const sail = new ConvexGeometry([new THREE.Vector3(0.2, 1, -0.04), new THREE.Vector3(0.2, 1, 0.04), new THREE.Vector3(0.2, 9, -0.04), new THREE.Vector3(0.2, 9, 0.04), new THREE.Vector3(3.6, 1, -0.04), new THREE.Vector3(3.6, 1, 0.04)]);
      S.add(sail, 0xffffff, at(bx, 0, bz));
    }
    // lighthouse on a breakwater, with a turning beam
    const lx = 150;
    const lz = edge + 90;
    S.add(new THREE.IcosahedronGeometry(9, 0), 0x6f6a64, new THREE.Matrix4().compose(new THREE.Vector3(lx, -2, lz), new THREE.Quaternion(), new THREE.Vector3(1.4, 0.5, 1)));
    for (let k = 0; k < 6; k++) S.add(new THREE.CylinderGeometry(2.6 - (k + 1) * 0.2, 2.6 - k * 0.2, 3.4, 10), k % 2 ? 0xf3efe6 : 0xc8453a, at(lx, 2 + 1.7 + k * 3.4, lz));
    const ty = 2 + 6 * 3.4;
    S.add(new THREE.CylinderGeometry(2.4, 2.4, 0.4, 10), 0x2b2f36, at(lx, ty + 0.2, lz));
    L.add(new THREE.CylinderGeometry(1.2, 1.2, 2, 8), 0xfff1b8, at(lx, ty + 1.4, lz));
    S.add(new THREE.ConeGeometry(1.6, 1.6, 8), 0xc8453a, at(lx, ty + 3.2, lz));
    const beamMat = new THREE.MeshBasicMaterial({ color: 0xfff2b0, transparent: true, opacity: 0.16, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, fog: false });
    const beam = new THREE.Group();
    for (const s of [-1, 1]) {
      const g = new THREE.ConeGeometry(5, 70, 12, 1, true);
      g.translate(0, -35, 0);
      g.rotateZ((s * Math.PI) / 2);
      beam.add(new THREE.Mesh(g, beamMat));
    }
    beam.position.set(lx, ty + 1.4, lz);
    this.a.scene.add(beam);
    this.updaters.push((dt) => (beam.rotation.y += dt * 0.6));
    this.gulls(edge);
  }

  private quayCrane(x: number, edge: number) {
    const S = this.a.staticM;
    const blue = 0x2f6fa3;
    const H = 32;
    for (const z of [edge - 6, edge + 6]) {
      for (const e of [-1, 1]) {
        S.box(1.2, H, 1.2, x + e * 7, H / 2 - 0.8, z, blue);
        S.box(2.4, 1, 2.4, x + e * 7, -0.3, z, 0x2b2f36);
      }
      S.box(15.2, 1.2, 1.2, x, H - 0.8, z, blue);
      S.box(15.2, 1, 1, x, 12, z, blue);
    }
    S.box(3.2, 2.2, 60, x, H + 1, edge + 18, 0xe9e4dc);
    S.box(3.4, 0.4, 60, x, H - 0.2, edge + 18, blue);
    S.box(6, 4, 6, x, H + 3.5, edge - 7, 0xe9e4dc);
    S.box(1, 12, 1, x, H + 7, edge - 2, 0xe9e4dc);
    this.a.piece(0.3, Math.hypot(40, 11), 0.3, x, H + 7.5, edge + 18, 0xd9d4c7, 0, Math.atan2(40, -11));
  }

  /** Gulls circling over the quay: one instanced mesh, two wings per bird. */
  private gulls(edge: number) {
    const N = 14;
    const wing = new THREE.BoxGeometry(0.9, 0.05, 0.32);
    wing.translate(0.45, 0, 0);
    const mesh = new THREE.InstancedMesh(wing, new THREE.MeshLambertMaterial({ color: 0xf4f2ee }), N * 2);
    mesh.frustumCulled = false;
    this.a.scene.add(mesh);
    const rand = this.a.rand;
    const birds = Array.from({ length: N }, (_, i) => ({
      cx: (rand() - 0.5) * 300,
      cz: i < N / 2 ? edge + (rand() - 0.3) * 40 : (rand() - 0.5) * 200,
      r: 8 + rand() * 18,
      y: 13 + rand() * 14,
      w: (0.25 + rand() * 0.3) * (rand() < 0.5 ? -1 : 1),
      a: rand() * Math.PI * 2,
      f: rand() * 10,
    }));
    const m = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const e = new THREE.Euler();
    const one = new THREE.Vector3(1, 1, 1);
    const p = new THREE.Vector3();
    this.updaters.push((dt) => {
      birds.forEach((b, i) => {
        b.a += b.w * dt;
        b.f += dt * 7;
        p.set(b.cx + Math.cos(b.a) * b.r, b.y + Math.sin(b.a * 2) * 1.2, b.cz + Math.sin(b.a) * b.r);
        const heading = -b.a + (b.w > 0 ? 0 : Math.PI);
        const flap = Math.sin(b.f) * 0.45;
        for (const s of [0, 1]) {
          e.set(0, heading, (s ? Math.PI - flap : flap) + (s ? 0 : 0), 'YXZ');
          m.compose(p, q.setFromEuler(e), one);
          mesh.setMatrixAt(i * 2 + s, m);
        }
      });
      mesh.instanceMatrix.needsUpdate = true;
    });
  }
}

/** Width of the concrete strip between the boundary and the water (harbour). */
/** harbour: depth of the quay beyond the city boundary (room for the bays of the last street and a promenade) */
export const harborQuay = 12;
const quay = harborQuay;

// -------------------------------------------------------------- textures
function hex(c: number, k = 1) {
  const col = new THREE.Color(c).multiplyScalar(k);
  return '#' + col.getHexString();
}

/** Cobbles (brownstones) or concrete slabs with gravel and stains (harbour), tinted from the road colour. */
function groundTexture(theme: Theme, base: number) {
  const c = document.createElement('canvas');
  c.width = c.height = 256;
  const g = c.getContext('2d')!;
  let s = 12345;
  const r = () => ((s = (s * 16807) % 2147483647) / 2147483647);
  if (theme === 'brownstone') {
    g.fillStyle = hex(base, 0.62);
    g.fillRect(0, 0, 256, 256);
    const rows = 8;
    const rh = 256 / rows;
    for (let row = 0; row < rows; row++) {
      const cols = 6;
      const cw = 256 / cols;
      const off = row % 2 ? cw / 2 : 0;
      for (let k = -1; k < cols; k++) {
        const x = k * cw + off;
        g.fillStyle = hex(base, 0.9 + r() * 0.35);
        g.beginPath();
        g.roundRect(x + 2.5, row * rh + 2.5, cw - 5, rh - 5, 9);
        g.fill();
        g.fillStyle = 'rgba(255,255,255,0.08)';
        g.beginPath();
        g.roundRect(x + 5, row * rh + 4, cw - 12, (rh - 8) / 2, 6);
        g.fill();
      }
    }
  } else {
    g.fillStyle = hex(base, 1);
    g.fillRect(0, 0, 256, 256);
    for (let k = 0; k < 2600; k++) {
      g.fillStyle = r() < 0.5 ? 'rgba(0,0,0,0.12)' : 'rgba(255,255,255,0.1)';
      g.fillRect(r() * 256, r() * 256, 1 + r() * 2, 1 + r() * 2);
    }
    for (let k = 0; k < 3; k++) {
      g.fillStyle = 'rgba(30,25,20,0.12)';
      g.beginPath();
      g.ellipse(r() * 256, r() * 256, 10 + r() * 22, 6 + r() * 12, r() * 3, 0, Math.PI * 2);
      g.fill();
    }
    g.fillStyle = 'rgba(0,0,0,0.25)';
    g.fillRect(0, 0, 256, 3);
    g.fillRect(0, 0, 3, 256);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  return tex;
}

function waterTexture() {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d')!;
  g.fillStyle = '#2f6c86';
  g.fillRect(0, 0, 128, 128);
  let s = 777;
  const r = () => ((s = (s * 16807) % 2147483647) / 2147483647);
  for (let k = 0; k < 70; k++) {
    g.fillStyle = r() < 0.7 ? 'rgba(120,190,210,0.35)' : 'rgba(255,255,255,0.45)';
    g.fillRect(r() * 128, r() * 128, 6 + r() * 14, 1.5);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}
