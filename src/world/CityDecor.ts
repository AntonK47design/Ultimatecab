import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { decorConfig as cfg } from '../config/decor';
import { cityConfig } from '../config/city';
import { Merger } from './Merger';
import type { Theme } from '../config/districts';

/** A building facade that faces a street. */
export interface Face {
  /** outward normal (x, z), axis aligned */
  n: [number, number];
  /** wall coordinate along the normal axis */
  c: number;
  /** span along the facade (x for z-facing walls, z for x-facing walls) */
  t0: number;
  t1: number;
  y0: number;
  h: number;
  glass: boolean;
  /** wall colour (for trim in a lighter shade of it) */
  color?: number;
  /**
   * For a turned building: n, c, t0, t1 are in the building's own frame, which sits at (x, z) turned by
   * yaw about +y (like Merger.box's rotY). Without it they are world coordinates.
   */
  frame?: { x: number; z: number; yaw: number };
}

export type ColliderFn = (w: number, h: number, d: number, x: number, y: number, z: number, rotY: number) => void;

/** Fictional shop names (no real brands), per district style. */
const SHOPS: Record<Theme, string[]> = {
  midtown: ['DELI', 'PIZZA', 'BAGELS', 'LAUNDROMAT', 'HARDWARE', 'DINER', 'BOOKS', 'COFFEE', 'FLOWERS', 'TAILOR', 'SHOES', 'RECORDS', 'NOODLES', 'GROCERY', 'BAKERY', 'TOYS'],
  brownstone: ['BAKERY', 'CAFE', 'FLOWERS', 'BOOKS', 'BAGELS', 'DELI', 'LAUNDROMAT', 'ANTIQUES', 'PIZZA', 'RECORDS', 'TAILOR', 'GROCERY', 'BARBER', 'VINTAGE', 'CHEESE', 'ICE CREAM'],
  harbor: ['FISH MARKET', 'SHIP SUPPLY', 'WAREHOUSE 7', 'COLD STORAGE', 'CRAB SHACK', 'ROPE & SAIL', 'PIER 9', 'CUSTOMS', 'BOATYARD', 'NETS & HOOKS', 'DRY DOCK', 'WAREHOUSE 12', 'FERRY', 'OYSTER BAR', 'DINER', 'CARGO CO.'],
  finance: ['BANK', 'CAPITAL', 'TRUST CO.', 'EXCHANGE', 'INSURANCE', 'LAW OFFICE', 'COFFEE', 'SALADS', 'SUSHI', 'CLOTHIER', 'JEWELER', 'STEAKHOUSE', 'BROKERS', 'DELI', 'WATCHES', 'NEWS'],
};
const BLADES: Record<Theme, string[]> = {
  midtown: ['HOTEL', 'BAR', 'JAZZ', 'PAWN', 'CAFE', 'GYM', 'INN', 'TATTOO', 'BOWL', 'OPEN'],
  brownstone: ['CINEMA', 'JAZZ', 'INN', 'CAFE', 'BAR', 'BOOKS', 'PUB', 'OPEN', 'TEA', 'BAKERY'],
  harbor: ['CLUB', 'DANCE', 'RUM', 'BAR', 'DJ', 'INN', 'BEER', 'OPEN', 'TATTOO', 'OYSTERS'],
  finance: ['BANK', 'HOTEL', 'CAFE', 'BAR', 'GYM', 'SUSHI', 'ATM', 'OPEN', 'CLUB', 'NEWS'],
};
const SIGN_COLORS: Record<Theme, [string, string][]> = {
  midtown: [
    ['#c8324a', '#fff3d6'],
    ['#2b2733', '#ffc21a'],
    ['#1f6f6a', '#ffffff'],
    ['#f2e6cf', '#9c2f3f'],
    ['#3b4f8c', '#ffe9a8'],
    ['#ff3d7f', '#ffffff'],
    ['#e8b13a', '#2b2733'],
    ['#5a3f6e', '#ffd3a8'],
  ],
  brownstone: [
    ['#2f4f3e', '#f3e3c3'],
    ['#7a2e2e', '#f6e7c8'],
    ['#f2e6cf', '#5a3a2e'],
    ['#1f3550', '#e9d8a6'],
    ['#c9a35a', '#3a2a20'],
    ['#4a3b5c', '#f3e3c3'],
    ['#2b2733', '#e8c27a'],
    ['#8a5a3c', '#fff3dc'],
  ],
  harbor: [
    ['#1f3a5a', '#ffffff'],
    ['#a84a2f', '#f3efe6'],
    ['#e9e4dc', '#1f3a5a'],
    ['#2a6c6a', '#fff3d6'],
    ['#ffc21a', '#1d1d1d'],
    ['#3a3f46', '#ff9d3a'],
    ['#7c2d3a', '#ffe9a8'],
    ['#d9d4c7', '#a8323a'],
  ],
  finance: [
    ['#15171c', '#d9b25a'],
    ['#1f2d4a', '#f3efe6'],
    ['#1d3b33', '#d9b25a'],
    ['#5a1f2a', '#f0d79a'],
    ['#e9e6df', '#1f2d4a'],
    ['#2b2f36', '#ffffff'],
    ['#c9cfd6', '#15171c'],
    ['#3d3550', '#e8d6a6'],
  ],
};

/** Rowhouse colours (brownstone, red brick, limestone) and door colours. */
const ROW_COLORS = [0x8a4b3a, 0xa8644a, 0x6e3e33, 0x9b5a45, 0xb07a5a, 0x7a4a3c, 0xc9a27e, 0x8f6a5a];
const DOOR_COLORS = [0x2f4f3e, 0x7a2e2e, 0x1f3550, 0x2b2733, 0x8a5a3c, 0x4a6b8a];

const ADS = 6;

/**
 * New-York street dressing on the city's facades: zig-zag fire escapes, shop signs and
 * vertical blade signs, sidewalk sheds with pipe scaffolding, and a "Times Square"
 * crossing with huge animated billboards and scrolling news tickers.
 * Metal/wood goes into the city's static layer; signs are merged per render chunk; one mesh for the screens.
 */
export class CityDecor {
  private signs = new Merger('keep', cityConfig.chunkSize);
  /** sidewalk sheds / scaffolds (ambience: construction noise) */
  readonly scaffoldSpots: THREE.Vector3[] = [];
  private screens: THREE.BufferGeometry[] = [];
  private screenMat: THREE.ShaderMaterial;
  private q = new THREE.Quaternion();
  private qz = new THREE.Quaternion();
  private Y = new THREE.Vector3(0, 1, 0);
  private Z = new THREE.Vector3(0, 0, 1);
  private scaffolds = 0;

  /**
   * @param metal shared flat-shaded vertex-colour merger (the city's static layer: same material, fewer draw calls)
   */
  private marquees = 0;

  /**
   * @param facadeM the buildings' window-textured layer (rowhouse fronts and bay windows go there, so windows show)
   * @param glow unlit layer for lamps
   */
  constructor(
    private rand: () => number,
    private collider: ColliderFn,
    private metal: Merger,
    private theme: Theme = 'midtown',
    private facadeM?: Merger,
    private glow?: Merger,
  ) {
    this.screenMat = billboardMaterial(theme);
  }

  // ---------------------------------------------------------------- helpers
  /** World yaw of the facade frame (local X along the wall, local Z out of it). */
  private rotY(f: Face) {
    return Math.atan2(f.n[0], f.n[1]) + (f.frame?.yaw ?? 0);
  }

  /** World position of facade coordinates: t along the wall, y up, d out of the wall. */
  private pos(f: Face, t: number, y: number, d: number) {
    const p = f.n[0] !== 0 ? new THREE.Vector3(f.c + f.n[0] * d, y, t) : new THREE.Vector3(t, y, f.c + f.n[1] * d);
    const fr = f.frame;
    if (!fr) return p;
    const c = Math.cos(fr.yaw);
    const s = Math.sin(fr.yaw);
    return p.set(fr.x + p.x * c + p.z * s, y, fr.z - p.x * s + p.z * c);
  }

  /** Matrix with local X along the wall, local Z out of the wall; optional tilt about Z, extra yaw. */
  private mat(f: Face, t: number, y: number, d: number, tilt = 0, yaw = 0) {
    this.q.setFromAxisAngle(this.Y, this.rotY(f) + yaw);
    if (tilt) this.q.multiply(this.qz.setFromAxisAngle(this.Z, tilt));
    return new THREE.Matrix4().compose(this.pos(f, t, y, d), this.q, new THREE.Vector3(1, 1, 1));
  }

  /** Local X of the facade frame points along +t or −t depending on the wall side. */
  private tSign(f: Face) {
    // rotY maps local X to (cos, 0, −sin): along x for z-walls, along z for x-walls
    const r = Math.atan2(f.n[0], f.n[1]);
    return f.n[0] !== 0 ? -Math.sin(r) : Math.cos(r);
  }

  private box(f: Face, w: number, h: number, d: number, t: number, y: number, out: number, color: number, tilt = 0) {
    this.metal.addBox(w, h, d, color, this.mat(f, t, y, out, tilt));
  }

  // ---------------------------------------------------------------- facades
  facade(f: Face, centre: { x: number; z: number } | null) {
    const len = f.t1 - f.t0;
    if (len < 5) return;
    const th = this.theme;
    let screens = false;
    if (centre && f.frame) {
      // the crossing in the building's own frame
      const c = Math.cos(f.frame.yaw);
      const sn = Math.sin(f.frame.yaw);
      const dx = centre.x - f.frame.x;
      const dz = centre.z - f.frame.z;
      centre = { x: dx * c - dz * sn, z: dx * sn + dz * c };
    }
    if (centre) screens = th === 'midtown' ? this.billboards(f, centre) : this.centreScreens(f, centre);
    let usedGround = screens && (th === 'midtown' || th === 'brownstone');
    const rows = th === 'brownstone' && !f.glass && f.h <= 24;
    if (!(screens && th === 'midtown')) {
      if (f.glass) {
        if (!screens) this.fins(f);
      }
      else if (!rows) this.trim(f);
    }
    if (rows) {
      const shops = !!centre || this.rand() < 0.45;
      this.rowhouses(f, !shops && !usedGround);
      if (!shops) usedGround = true;
    } else if (th === 'harbor') {
      if (!usedGround) this.warehouseDoors(f);
      if (f.h > 9 && this.rand() < 0.55) this.shopSign(f, f.y0 + f.h - 2.2, 1.6);
    } else if (th === 'finance') {
      usedGround = this.financeFront(f) || usedGround;
    }
    if (!usedGround && this.scaffolds < cfg.maxScaffolds && len > 12 && this.rand() < cfg.scaffoldChance) {
      this.scaffold(f);
      usedGround = true;
    }
    if (!usedGround && this.rand() < cfg.shopSignChance) this.shopSign(f);
    if (!(screens && th === 'midtown') && f.h > 11 && this.rand() < (centre && th === 'midtown' ? 0.8 : cfg.bladeSignChance)) this.bladeSign(f);
    if (!f.glass && f.h >= 14 && len > 8 && this.rand() < cfg.fireEscapeChance) this.fireEscape(f);
  }

  /**
   * Stone trim with real depth (catches the sun and throws shadow lines): a cornice over the
   * shop fronts, a thin band at every floor and pilasters at both corners.
   */
  private trim(f: Face) {
    const len = f.t1 - f.t0;
    const mid = (f.t0 + f.t1) / 2;
    const top = f.y0 + f.h;
    const base = new THREE.Color(f.color ?? 0xd8d0c4);
    const light = base.clone().lerp(new THREE.Color(0xffffff), 0.4).getHex();
    const shade = base.clone().multiplyScalar(0.82).getHex();
    // window rows are at multiples of 3.6 m (world y), so the bands sit just under each sill
    if (top > 4.4) this.box(f, len + 0.3, 0.3, 0.5, mid, 3.5, 0.25, shade);
    for (let y = 7.2; y < top - 1.2; y += 3.6) this.box(f, len, 0.14, 0.16, mid, y, 0.08, light);
    for (const t of [f.t0 + 0.3, f.t1 - 0.3]) this.box(f, 0.6, f.h, 0.22, t, f.y0 + f.h / 2, 0.11, light);
  }

  /**
   * Glass towers: slim metal fins on the window grid (every 3.2 m, like the panes) and
   * darker corner columns, so the curtain wall gets depth and sun stripes.
   */
  private fins(f: Face) {
    const top = f.y0 + f.h;
    const y = 3.6 + (top - 3.6) / 2; // above the lobby
    const h = top - 3.6;
    if (h < 3) return;
    for (let t = Math.ceil((f.t0 + 1) / 3.2) * 3.2; t < f.t1 - 1; t += 3.2) this.box(f, 0.1, h, 0.32, t, y, 0.16, 0xc3ccd6);
    for (const t of [f.t0 + 0.35, f.t1 - 0.35]) this.box(f, 0.7, f.h, 0.3, t, f.y0 + f.h / 2, 0.15, 0x4a5563);
    // canopy line over the lobby
    this.box(f, f.t1 - f.t0, 0.35, 0.6, (f.t0 + f.t1) / 2, 3.65, 0.3, 0x4a5563);
  }

  /** Rotated-box helper with an extra yaw (e.g. to slant a part outwards with `tilt`). */
  private boxYaw(f: Face, w: number, h: number, d: number, t: number, y: number, out: number, color: number, tilt: number, yaw: number) {
    this.metal.addBox(w, h, d, color, this.mat(f, t, y, out, tilt, yaw));
  }

  /**
   * Brownstones: the facade split into narrow rowhouses in different colours with cornices,
   * bay windows, flower boxes and (with `stoops`) front stairs with railings and a door lamp.
   */
  private rowhouses(f: Face, stoops: boolean) {
    const len = f.t1 - f.t0;
    const n = Math.max(1, Math.round(len / 6.5));
    const w = len / n;
    const top = f.y0 + f.h;
    const s = this.tSign(f);
    // one cornice along the row
    this.box(f, len, 0.7, 0.75, (f.t0 + f.t1) / 2, top - 0.35, 0.37, 0x4a3a35);
    for (let k = 0; k < n; k++) {
      const t = f.t0 + w * (k + 0.5);
      const col = ROW_COLORS[Math.floor(this.rand() * ROW_COLORS.length)];
      const dark = new THREE.Color(col).multiplyScalar(0.55).getHex();
      if (this.facadeM) this.facadeM.addBox(w - 0.1, f.h - 0.2, 0.12, col, this.mat(f, t, f.y0 + (f.h - 0.2) / 2, 0.06));
      // bay window over two floors
      if (this.facadeM && f.h > 10 && this.rand() < 0.4) {
        const bt = Math.floor(t / 3.2) * 3.2 + 1.6;
        if (Math.abs(bt - t) < w / 2 - 1.4) {
          this.facadeM.addBox(2.8, 7.2, 0.8, new THREE.Color(col).multiplyScalar(1.1), this.mat(f, bt, 3.6 + 3.6, 0.45));
          this.box(f, 3, 0.25, 0.95, bt, 3.6 * 3 + 0.1, 0.5, dark);
        }
      }
      // flower boxes under some windows (aligned to the window grid)
      for (let y = 3.6 * 2; y < top - 3; y += 3.6) {
        if (this.rand() > 0.22) continue;
        const ft = Math.floor((t + (this.rand() - 0.5) * (w - 3.2)) / 3.2) * 3.2 + 1.6;
        if (Math.abs(ft - t) > w / 2 - 1.2) continue;
        this.box(f, 1.9, 0.32, 0.38, ft, y + 0.62, 0.3, 0x6b4a32);
        this.box(f, 1.7, 0.22, 0.3, ft, y + 0.88, 0.3, [0xd94a5a, 0xf28cb1, 0xf3efe6, 0xe0b13a][Math.floor(this.rand() * 4)]);
      }
      if (stoops && this.rand() < 0.3) continue; // plain front, door at the side
      if (!stoops) {
        // shopfront: a striped awning over the ground floor
        const aw = [0xc8453a, 0x2f6f6a, 0x3b4f8c, 0x6b8a3a][Math.floor(this.rand() * 4)];
        this.box(f, w - 0.8, 0.12, 1.3, t, f.y0 + 3.4, 0.65, aw, 0);
        continue;
      }
      // stoop: landing, three steps, railings; door and lamp above
      const td = t + s * (w * 0.22);
      const H = 1.3;
      this.box(f, 1.8, H, 1, td, f.y0 + H / 2, 0.5, 0xa38d74);
      for (let i = 1; i <= 2; i++) {
        const h = H - i * (H / 3);
        this.box(f, 1.8, h, 0.5, td, f.y0 + h / 2, 1 + (i - 0.5) * 0.5, 0xa38d74);
      }
      const run = 2;
      const ang = Math.atan2(H - H / 3, run - 0.2);
      for (const e of [-1, 1]) this.boxYaw(f, Math.hypot(run - 0.2, H - H / 3), 0.06, 0.06, td + e * 0.95, f.y0 + (H + H / 3) / 2 + 0.85, run / 2 + 0.1, 0x1f1d24, ang, Math.PI / 2);
      const p = this.pos(f, td, f.y0 + H / 2, run / 2);
      this.collider(f.n[0] !== 0 ? run : 1.8, H, f.n[0] !== 0 ? 1.8 : run, p.x, p.y, p.z, f.frame?.yaw ?? 0);
      this.box(f, 1.6, 2.9, 0.06, td, f.y0 + H + 1.45, 0.03, 0xe9dcc6);
      this.box(f, 1.1, 2.4, 0.1, td, f.y0 + H + 1.2, 0.07, DOOR_COLORS[Math.floor(this.rand() * DOOR_COLORS.length)]);
      if (this.glow) this.glow.addBox(0.22, 0.32, 0.22, 0xffd98a, this.mat(f, td + s * 1, f.y0 + H + 2.2, 0.25));
    }
  }

  /** Harbour: big roll-up doors with hazard-striped posts and a lamp over each. */
  private warehouseDoors(f: Face) {
    const len = f.t1 - f.t0;
    const n = len > 20 ? 2 : len > 8 ? 1 : 0;
    for (let k = 0; k < n; k++) {
      const t = f.t0 + (len * (k + 0.5)) / n + (this.rand() - 0.5) * 2;
      const W = 4.2;
      const H = 3.6;
      this.box(f, W, H, 0.1, t, f.y0 + H / 2, 0.05, 0x6b7480);
      for (const y of [0.9, 1.8, 2.7]) this.box(f, W, 0.08, 0.14, t, f.y0 + y, 0.08, 0x515a64);
      for (const e of [-1, 1]) {
        this.box(f, 0.28, H, 0.16, t + e * (W / 2 + 0.14), f.y0 + H / 2, 0.08, 0xffc21a);
        for (const y of [0.6, 1.8, 3]) this.box(f, 0.3, 0.5, 0.18, t + e * (W / 2 + 0.14), f.y0 + y, 0.08, 0x1d1d1d);
      }
      this.box(f, 0.9, 0.2, 0.5, t, f.y0 + H + 0.55, 0.25, 0x3c4248);
      if (this.glow) this.glow.addBox(0.7, 0.06, 0.36, 0xffa53d, this.mat(f, t, f.y0 + H + 0.42, 0.25));
    }
  }

  /** Financial District: stone pilasters with an entablature on the ground floors, or a lobby canopy with flags. Returns true if the ground floor is used. */
  private financeFront(f: Face) {
    const len = f.t1 - f.t0;
    const mid = (f.t0 + f.t1) / 2;
    if (!f.glass && f.h > 12) {
      const light = 0xe9e3d6;
      for (let t = f.t0 + 1.6; t < f.t1 - 0.5; t += 3.2) this.box(f, 0.75, 7, 0.45, t, f.y0 + 3.5, 0.22, light);
      this.box(f, len, 0.9, 0.62, mid, f.y0 + 7.45, 0.31, light);
      this.box(f, len, 0.3, 0.75, mid, f.y0 + 7.95, 0.37, 0xd2cab9);
      return true;
    }
    if (len > 10 && this.rand() < 0.6) {
      const s = this.tSign(f);
      const t = mid + (this.rand() - 0.5) * (len - 8);
      this.box(f, 6, 0.3, 2.4, t, f.y0 + 4.2, 1.2, 0xb08a3e);
      if (this.glow) this.glow.addBox(5.6, 0.05, 2, 0xfff1d0, this.mat(f, t, f.y0 + 4.03, 1.2));
      this.metal.add(new THREE.CylinderGeometry(1.1, 1.1, 2.8, 10), 0x2a3440, this.mat(f, t, f.y0 + 1.4, 0.4));
      const flags = [0x1f3a8a, 0xc8453a, 0x1d6b4f, 0xd9b25a, 0x6a2a6a];
      for (const e of [-1, 1]) {
        const ft = t + e * s * 4.2;
        this.box(f, 0.1, 8, 0.1, ft, f.y0 + 4, 2.7, 0xc9cfd6);
        this.box(f, 0.06, 1.1, 1.7, ft, f.y0 + 7.2, 1.85, flags[Math.floor(this.rand() * flags.length)]);
        const p = this.pos(f, ft, f.y0 + 4, 2.7);
        this.collider(0.25, 8, 0.25, p.x, p.y, p.z, f.frame?.yaw ?? 0);
      }
      return true;
    }
    return false;
  }

  /** Screens around the centre crossing outside Midtown: a cinema marquee, neon signs or stock tickers. */
  private centreScreens(f: Face, c: { x: number; z: number }) {
    const wallToRoad = f.n[0] !== 0 ? Math.abs(f.c - c.x) : Math.abs(f.c - c.z);
    if (wallToRoad > 12) return false;
    const tc = f.n[0] !== 0 ? c.z : c.x;
    const near = Math.abs(f.t0 - tc) < Math.abs(f.t1 - tc) ? f.t0 : f.t1;
    if (Math.abs(near - tc) > 14) return false;
    const inward = near === f.t0 ? 1 : -1;
    const len = f.t1 - f.t0;
    if (this.theme === 'brownstone') {
      if (this.marquees >= 2 || len < 9) return false;
      this.marquees++;
      const w = Math.min(9, len - 1);
      const t = near + inward * (0.5 + w / 2);
      // cinema marquee: a deep box over the sidewalk with a screen on its front, bulbs along the edges
      this.box(f, w + 0.4, 2.6, 2.4, t, f.y0 + 4.9, 1.2, 0x2b2733);
      this.screen(f, t, f.y0 + 4.9, w, 2.2, 0, this.rand(), 2.42);
      if (this.glow) for (let k = 0; k <= 12; k++) this.glow.addBox(0.16, 0.16, 0.16, 0xffe6a8, this.mat(f, t - w / 2 + (k * w) / 12, f.y0 + 6.3, 2.45));
      return true;
    }
    if (this.theme === 'harbor') {
      if (f.h < 8) return false;
      const w = Math.min(8, len - 1);
      const h = Math.min(3.2, f.h - 6.6);
      const t = near + inward * (0.5 + w / 2);
      this.box(f, w + 0.4, h + 0.4, 0.3, t, f.y0 + 5 + h / 2, 0.15, 0x15121c);
      this.screen(f, t, f.y0 + 5 + h / 2, w, h, 0, this.rand());
      return true;
    }
    // finance: a ticker band along the whole facade and a big market screen above
    this.box(f, len, 1.5, 0.3, (f.t0 + f.t1) / 2, f.y0 + 9.2, 0.15, 0x0d0b12);
    this.screen(f, (f.t0 + f.t1) / 2, f.y0 + 9.2, len - 0.2, 1.2, 1, this.rand());
    const bw = Math.min(14, len - 1);
    const bh = bw * 0.5;
    if (f.h > 10.5 + bh + 2) {
      const t = near + inward * (0.5 + bw / 2);
      this.box(f, bw + 0.5, bh + 0.5, 0.3, t, f.y0 + 10.8 + bh / 2, 0.15, 0x0d0b12);
      this.screen(f, t, f.y0 + 10.8 + bh / 2, bw, bh, 0, this.rand());
    }
    return true;
  }

  private fireEscape(f: Face) {
    const W = 3.6;
    const D = 1.3;
    const t = f.t0 + 2.5 + this.rand() * (f.t1 - f.t0 - 5);
    const col = 0x2c2a33;
    const s = this.tSign(f);
    let dir = 1;
    const top = f.y0 + f.h - 3;
    let first = true;
    for (let y = f.y0 + 6.6; y < top; y += 3.6) {
      this.box(f, W, 0.08, D, t, y, D / 2, col);
      this.box(f, W, 0.05, 0.05, t, y + 0.95, D, col); // top rail
      this.box(f, W, 0.04, 0.04, t, y + 0.5, D, col); // mid rail
      for (const e of [-1, 1]) {
        this.box(f, 0.05, 0.05, D, t + e * s * W * 0.5, y + 0.95, D / 2, col);
        this.box(f, 0.05, 0.95, 0.05, t + e * s * W * 0.5, y + 0.48, D, col);
      }
      // stairs up to the next landing, alternating direction
      if (y + 3.6 < top) {
        const run = W - 0.9;
        const tilt = Math.atan2(3.6, run) * dir;
        this.box(f, Math.hypot(run, 3.6), 0.07, 0.62, t, y + 1.8, D * 0.55, col, tilt);
        dir = -dir;
      }
      if (first) {
        // drop ladder towards the sidewalk
        const lt = t + s * (W / 2 - 0.45);
        for (const e of [-0.24, 0.24]) this.box(f, 0.05, 2.6, 0.05, lt + s * e, y - 1.3, D - 0.15, col);
        for (let r = 0.3; r < 2.6; r += 0.4) this.box(f, 0.5, 0.04, 0.04, lt, y - r, D - 0.15, col);
        first = false;
      }
    }
  }

  private shopSign(f: Face, y = f.y0 + 4.15, scale = 1) {
    const len = f.t1 - f.t0;
    const W = Math.min(len - 1.5, (3.5 + this.rand() * 4) * scale);
    const t = f.t0 + 0.75 + W / 2 + this.rand() * (len - 1.5 - W);
    const tile = Math.floor(this.rand() * 16);
    this.box(f, W + 0.2, 1.0 * scale, 0.18, t, y, 0.09, 0x2b2733);
    const g = new THREE.PlaneGeometry(W, 0.82 * scale);
    remapUV(g, hTile(tile));
    this.signs.add(g, 0xffffff, this.mat(f, t, y, 0.19));
  }

  private bladeSign(f: Face) {
    const len = f.t1 - f.t0;
    const t = f.t0 + 1 + this.rand() * (len - 2);
    const y = f.y0 + 6.4 + this.rand() * 2;
    const tile = Math.floor(this.rand() * 10);
    const H = 2.8;
    const Wd = 1.05;
    const out = 0.35 + Wd / 2;
    // bracket + frame
    this.box(f, 0.08, 0.08, out + Wd / 2, t, y + H / 2 + 0.1, (out + Wd / 2) / 2, 0x2c2a33);
    this.box(f, 0.12, H + 0.16, Wd + 0.16, t, y, out, 0x2b2733);
    for (const side of [1, -1]) {
      const g = new THREE.PlaneGeometry(Wd, H);
      remapUV(g, vTile(tile));
      // the panel faces along the wall (±t), both sides
      this.signs.add(g, 0xffffff, this.mat(f, t + side * 0.065 * this.tSign(f), y, out, 0, side * Math.PI / 2));
    }
  }

  /** NY sidewalk shed (green plywood deck on posts), often with pipe scaffolding up the facade. */
  private scaffold(f: Face) {
    this.scaffolds++;
    this.scaffoldSpots.push(this.pos(f, (f.t0 + f.t1) / 2, 0, 2));
    const len = f.t1 - f.t0;
    const L = Math.min(len - 1, 10 + this.rand() * 8);
    const t = f.t0 + 0.5 + L / 2 + this.rand() * (len - 1 - L);
    const s = this.tSign(f);
    const green = 0x3d5e45;
    const y0 = f.y0;
    const H = 3.3;
    const D = 2.75;
    const n = Math.max(2, Math.round(L / 2.4));
    for (let k = 0; k <= n; k++) {
      const tk = t + s * (-L / 2 + (k * L) / n);
      for (const d of [0.25, D - 0.1]) this.box(f, 0.14, H, 0.14, tk, y0 + H / 2, d, green);
      const p = this.pos(f, tk, y0 + H / 2, D - 0.1);
      this.collider(0.3, H, 0.3, p.x, p.y, p.z, this.rotY(f));
    }
    this.box(f, L + 0.3, 0.28, D + 0.2, t, y0 + H + 0.14, D / 2, green);
    this.box(f, L + 0.3, 0.7, 0.06, t, y0 + H + 0.55, D + 0.08, green);
    this.box(f, L, 0.12, 0.08, t, y0 + H - 0.4, D - 0.1, 0xffc21a); // safety stripe
    if (this.rand() < 0.65 && f.h > 9) {
      // pipe scaffolding with planks and a blue tarp here and there
      const top = Math.min(f.y0 + f.h - 1, y0 + 18);
      const metal = 0x9aa3ad;
      for (let k = 0; k <= n; k++) {
        const tk = t + s * (-L / 2 + (k * L) / n);
        for (const d of [0.35, 1.35]) this.box(f, 0.07, top - (y0 + H), 0.07, tk, (top + y0 + H) / 2, d, metal);
      }
      for (let y = y0 + H + 2; y < top; y += 2) {
        for (const d of [0.35, 1.35]) this.box(f, L, 0.06, 0.06, t, y, d, metal);
        this.box(f, L, 0.06, 0.9, t, y - 0.05, 0.85, 0xb08f5a);
        if (this.rand() < 0.3) this.box(f, L, 1.8, 0.03, t, y + 0.9, 1.42, 0x4f7f9a);
      }
    }
  }

  /** Times Square: stacked giant screens and a ticker on facades at the corner. Returns true if placed. */
  private billboards(f: Face, ts: { x: number; z: number }) {
    // the facade must face a road that passes through the crossing ...
    const wallToRoad = f.n[0] !== 0 ? Math.abs(f.c - ts.x) : Math.abs(f.c - ts.z);
    if (wallToRoad > 12) return false;
    // ... and reach close to it
    const tc = f.n[0] !== 0 ? ts.z : ts.x;
    const near = Math.abs(f.t0 - tc) < Math.abs(f.t1 - tc) ? f.t0 : f.t1;
    if (Math.abs(near - tc) > 14) return false;
    const inward = near === f.t0 ? 1 : -1;
    const len = f.t1 - f.t0;
    const bw = Math.min(13, len - 0.6);
    const t = near + inward * (0.3 + bw / 2);
    // ticker band along the corner
    this.screen(f, t, f.y0 + 4.3, bw, 1.1, 1, this.rand());
    this.box(f, bw + 0.3, 1.4, 0.3, t, f.y0 + 4.3, 0.15, 0x1a1820);
    let y = f.y0 + 6;
    let w = bw;
    for (let k = 0; k < 3; k++) {
      const h = Math.min(w * 0.5, f.y0 + f.h - 1 - y);
      if (h < 3) break;
      this.box(f, w + 0.5, h + 0.5, 0.3, near + inward * (0.3 + w / 2), y + h / 2, 0.15, 0x1a1820);
      this.screen(f, near + inward * (0.3 + w / 2), y + h / 2, w, h, 0, this.rand());
      y += h + 1.2;
      w = Math.max(6, w * (0.65 + this.rand() * 0.3));
    }
    return true;
  }

  private screen(f: Face, t: number, y: number, w: number, h: number, kind: number, seed: number, out = 0.32) {
    const g = new THREE.PlaneGeometry(w, h);
    g.applyMatrix4(this.mat(f, t, y, out));
    const n = g.getAttribute('position').count;
    const info = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) info.set([kind, seed, w], i * 3);
    g.setAttribute('aInfo', new THREE.BufferAttribute(info, 3));
    g.deleteAttribute('normal');
    this.screens.push(g);
  }

  // ------------------------------------------------------------------ build
  build(scene: THREE.Scene) {
    const atlas = signAtlas(this.theme);
    scene.add(
      this.signs.buildChunks(
        new THREE.MeshLambertMaterial({ map: atlas, emissive: 0xffffff, emissiveMap: atlas, emissiveIntensity: 0.45, side: THREE.DoubleSide }),
      ),
    );
    if (this.screens.length) {
      const g = mergeGeometries(this.screens, false)!;
      this.screens.forEach((s) => s.dispose());
      const m = new THREE.Mesh(g, this.screenMat);
      scene.add(m);
    }
  }

  /** set by the city: animations outside the decor (lighthouse, gulls, water) */
  extraUpdate: (dt: number) => void = () => {};

  update(dt: number) {
    this.screenMat.uniforms.uTime.value += dt;
    this.extraUpdate(dt);
  }
}

// -------------------------------------------------------------- textures
function hTile(k: number) {
  const col = k % 2;
  const row = Math.floor(k / 2);
  return { u0: col * 0.5, u1: col * 0.5 + 0.5, v0: 1 - (row * 96 + 96) / 1024, v1: 1 - (row * 96) / 1024 };
}

function vTile(k: number) {
  return { u0: (k * 96) / 1024, u1: (k * 96 + 96) / 1024, v0: 0, v1: 0.25 };
}

function remapUV(g: THREE.BufferGeometry, r: { u0: number; u1: number; v0: number; v1: number }) {
  const uv = g.getAttribute('uv') as THREE.BufferAttribute;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, r.u0 + uv.getX(i) * (r.u1 - r.u0), r.v0 + uv.getY(i) * (r.v1 - r.v0));
}

function fitText(g: CanvasRenderingContext2D, text: string, maxW: number, size: number) {
  g.font = `900 ${size}px Nunito, sans-serif`;
  const w = g.measureText(text).width;
  if (w > maxW) g.font = `900 ${Math.floor((size * maxW) / w)}px Nunito, sans-serif`;
}

/** Shop signs (16 horizontal tiles) and blade signs (10 vertical tiles) in one 1024² atlas. */
function signAtlas(theme: Theme) {
  const shops = SHOPS[theme];
  const blades = BLADES[theme];
  const colors = SIGN_COLORS[theme];
  const c = document.createElement('canvas');
  c.width = c.height = 1024;
  const g = c.getContext('2d')!;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  shops.forEach((name, k) => {
    const x = (k % 2) * 512;
    const y = Math.floor(k / 2) * 96;
    const [bg, fg] = colors[k % colors.length];
    g.fillStyle = bg;
    g.fillRect(x, y, 512, 96);
    g.strokeStyle = fg;
    g.lineWidth = 5;
    g.strokeRect(x + 8, y + 8, 496, 80);
    g.fillStyle = fg;
    fitText(g, name, 440, 64);
    g.fillText(name, x + 256, y + 52);
  });
  blades.forEach((name, k) => {
    const x = k * 96;
    const y = 768;
    const [bg, fg] = colors[(k + 3) % colors.length];
    g.fillStyle = bg;
    g.fillRect(x, y, 96, 256);
    // marquee bulbs
    g.fillStyle = '#ffe9a8';
    for (let b = 0; b < 8; b++) {
      g.beginPath();
      g.arc(x + 8, y + 16 + b * 32, 4, 0, Math.PI * 2);
      g.arc(x + 88, y + 16 + b * 32, 4, 0, Math.PI * 2);
      g.fill();
    }
    g.fillStyle = fg;
    const letters = name.split('');
    const step = Math.min(44, 220 / letters.length);
    letters.forEach((ch, i) => {
      g.font = `900 ${Math.min(44, step + 4)}px Nunito, sans-serif`;
      g.fillText(ch, x + 48, y + 128 + (i - (letters.length - 1) / 2) * step + 3);
    });
  });
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

/** Six fictional ads (512×256 each) and two news-ticker strips (1024×128) in one atlas, per district style. */
function adAtlas(theme: Theme) {
  const c = document.createElement('canvas');
  c.width = c.height = 1024;
  const g = c.getContext('2d')!;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  const ad = (k: number, draw: (x: number, y: number) => void) => {
    const x = (k % 2) * 512;
    const y = Math.floor(k / 2) * 256;
    g.save();
    g.beginPath();
    g.rect(x, y, 512, 256);
    g.clip();
    draw(x, y);
    g.restore();
  };
  const grad = (x: number, y: number, a: string, b: string) => {
    const l = g.createLinearGradient(x, y, x + 512, y + 256);
    l.addColorStop(0, a);
    l.addColorStop(1, b);
    g.fillStyle = l;
    g.fillRect(x, y, 512, 256);
  };
  const text = (s: string, x: number, y: number, size: number, color: string, maxW = 460) => {
    g.fillStyle = color;
    fitText(g, s, maxW, size);
    g.fillText(s, x, y);
  };
  if (theme !== 'midtown') themeAds(theme, ad, grad, text, g);
  else {
  ad(0, (x, y) => {
    grad(x, y, '#ffc21a', '#ff9d1a');
    g.fillStyle = '#2b2733';
    g.fillRect(x + 300, y + 120, 170, 60);
    g.fillRect(x + 335, y + 88, 100, 40);
    g.fillStyle = '#ffc21a';
    g.fillRect(x + 345, y + 96, 80, 26);
    text('TAXI', x + 150, y + 90, 80, '#ff3d7f', 260);
    text('MAYHEM', x + 150, y + 170, 70, '#2b2733', 260);
  });
  ad(1, (x, y) => {
    grad(x, y, '#3b2a6e', '#8a5bd1');
    g.fillStyle = '#ffe9a8';
    g.beginPath();
    g.arc(x + 400, y + 128, 80, 0, Math.PI * 2);
    g.fill();
    g.fillStyle = '#5a3f9e';
    g.beginPath();
    g.arc(x + 430, y + 110, 70, 0, Math.PI * 2);
    g.fill();
    text('MOON SODA', x + 190, y + 110, 72, '#ffffff', 320);
    text('tastes like midnight', x + 190, y + 175, 30, '#ffe9a8', 320);
  });
  ad(2, (x, y) => {
    grad(x, y, '#e8323f', '#a3122a');
    g.fillStyle = '#ffffff';
    g.beginPath();
    g.arc(x + 400, y + 150, 80, 0, Math.PI);
    g.fill();
    g.strokeStyle = '#ffffff';
    g.lineWidth = 8;
    for (const o of [-30, 0, 30]) {
      g.beginPath();
      g.moveTo(x + 400 + o, y + 120);
      g.bezierCurveTo(x + 380 + o, y + 90, x + 420 + o, y + 70, x + 400 + o, y + 40);
      g.stroke();
    }
    text('SUPER', x + 170, y + 90, 80, '#ffe9a8', 300);
    text('NOODLE', x + 170, y + 170, 80, '#ffffff', 300);
  });
  ad(3, (x, y) => {
    grad(x, y, '#1fd1c1', '#0f7f9a');
    text('BIG CITY', x + 256, y + 80, 70, '#ffffff');
    text('SALE -50%', x + 256, y + 170, 100, '#ffe14d');
  });
  ad(4, (x, y) => {
    grad(x, y, '#ff8a5b', '#5b7fd1');
    g.fillStyle = '#ffffff';
    g.beginPath();
    g.moveTo(x + 320, y + 150);
    g.lineTo(x + 480, y + 100);
    g.lineTo(x + 470, y + 120);
    g.lineTo(x + 330, y + 160);
    g.fill();
    g.fillRect(x + 390, y + 90, 14, 70);
    text('SKY AIR', x + 170, y + 100, 80, '#ffffff', 300);
    text('fly tonight', x + 170, y + 170, 40, '#fff3d6', 300);
  });
  ad(5, (x, y) => {
    g.fillStyle = '#15121c';
    g.fillRect(x, y, 512, 256);
    g.fillStyle = '#ffe9a8';
    for (let b = 0; b < 16; b++) {
      g.beginPath();
      g.arc(x + 20 + b * 31.5, y + 16, 6, 0, Math.PI * 2);
      g.arc(x + 20 + b * 31.5, y + 240, 6, 0, Math.PI * 2);
      g.fill();
    }
    text('STAR CAT', x + 256, y + 105, 96, '#ff3d7f');
    text('THE MUSICAL', x + 256, y + 180, 44, '#ffe9a8');
  });
  }
  // tickers
  const tickers = TICKERS[theme];
  tickers.forEach((s, k) => {
    const y = 768 + k * 128;
    g.fillStyle = '#0d0b12';
    g.fillRect(0, y, 1024, 128);
    g.fillStyle = theme === 'finance' ? (k ? '#ff5a5a' : '#4dff88') : k ? '#ffc21a' : '#ff5a8a';
    g.font = '900 64px Nunito, sans-serif';
    g.textAlign = 'left';
    let w = g.measureText(s).width;
    const scale = 1024 / w;
    g.save();
    g.translate(0, y + 68);
    g.scale(scale, 1);
    g.fillText(s, 0, 0);
    g.restore();
    w = 0;
    g.textAlign = 'center';
  });
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.anisotropy = 4;
  return tex;
}

function billboardMaterial(theme: Theme) {
  return new THREE.ShaderMaterial({
    uniforms: { uMap: { value: adAtlas(theme) }, uTime: { value: 0 } },
    vertexShader: /* glsl */ `
      attribute vec3 aInfo;
      varying vec2 vUv;
      varying vec3 vInfo;
      void main() {
        vUv = uv;
        vInfo = aInfo;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }`,
    fragmentShader: /* glsl */ `
      uniform sampler2D uMap;
      uniform float uTime;
      varying vec2 vUv;
      varying vec3 vInfo;
      void main() {
        vec3 col;
        if (vInfo.x < 0.5) {
          // giant screen: cycles through the ads, quick wipe between them
          float tt = uTime / 5.0 + vInfo.y * 13.0;
          float idx = mod(floor(tt), ${ADS}.0);
          float k = fract(tt);
          float c = mod(idx, 2.0);
          float r = floor(idx / 2.0);
          vec2 a = vec2((c + vUv.x) * 0.5, 1.0 - (r + 1.0) * 0.25 + vUv.y * 0.25);
          col = texture2D(uMap, a).rgb;
          float wipe = smoothstep(0.0, 0.06, k) * (1.0 - smoothstep(0.94, 1.0, k));
          col *= 0.25 + 0.75 * wipe;
          col *= 0.92 + 0.08 * sin(uTime * 3.0 + vUv.y * 40.0);
        } else {
          // ticker: scrolls sideways, about 1 tile per 8 m of screen
          float row = floor(mod(vInfo.y * 7.0, 2.0));
          float u = fract(vUv.x * vInfo.z / 9.0 + uTime * 0.07 + vInfo.y);
          col = texture2D(uMap, vec2(u, 0.25 - (row + 1.0) * 0.125 + vUv.y * 0.125)).rgb;
        }
        // LED grain
        vec2 px = fract(gl_FragCoord.xy / 3.0);
        col *= 0.85 + 0.15 * step(0.34, px.x) * step(0.34, px.y);
        gl_FragColor = vec4(col * 1.15, 1.0);
        #include <colorspace_fragment>
      }`,
  });
}

const TICKERS: Record<Theme, [string, string]> = {
  midtown: [
    '  ★ BREAKING: TAXI SETS NEW CROSSTOWN RECORD  ★ WEATHER: SUNNY 24°C  ★ CAKE SURVIVES WILD RIDE  ',
    '  ★ HOT DOGS $1 TODAY ONLY  ★ STAR CAT – NOW PLAYING  ★ MOON SODA – TASTES LIKE MIDNIGHT  ',
  ],
  brownstone: [
    '  ★ BLOCK PARTY SATURDAY  ★ FLEA MARKET ON 5TH ST  ★ GRANDMA’S PIE CONTEST – ALL WELCOME  ',
    '  ★ STAR CAT – TONIGHT 8 PM  ★ JAZZ IN THE PARK  ★ LOST CAT: ANSWERS TO "MAYOR"  ',
  ],
  harbor: [
    '  ★ PIER 9 CLUB – OPEN ALL NIGHT  ★ DJ GULL LIVE  ★ FERRY TO THE ISLAND EVERY 20 MIN  ',
    '  ★ FRESH OYSTERS $1  ★ HIGH TIDE 18:42  ★ WIND: NORTH-WEST 4  ',
  ],
  finance: [
    '  ACME ▲ 2.4%   GLOBO ▲ 1.1%   TAXI ▲ 12.0%   CAKE ▲ 3.1%   MOON ▲ 0.7%   GOLD ▲ 0.4%   NOODLE ▲ 5.2%  ',
    '  SKY ▼ 1.8%   BAGEL ▼ 0.3%   ROPE ▼ 2.2%   OIL ▼ 0.9%   PIZZA ▼ 0.6%   TOYS ▼ 1.4%   GYM ▼ 0.2%  ',
  ],
};

type AdFn = (k: number, draw: (x: number, y: number) => void) => void;
type GradFn = (x: number, y: number, a: string, b: string) => void;
type TextFn = (s: string, x: number, y: number, size: number, color: string, maxW?: number) => void;

/** Ads for the other districts: cinema and neighbourhood posters, harbour neon, market screens. */
function themeAds(theme: Theme, ad: AdFn, grad: GradFn, text: TextFn, g: CanvasRenderingContext2D) {
  const bulbs = (x: number, y: number, color: string) => {
    g.fillStyle = color;
    for (let b = 0; b < 16; b++) {
      for (const yy of [12, 244]) {
        g.beginPath();
        g.arc(x + 20 + b * 31.5, y + yy, 6, 0, Math.PI * 2);
        g.fill();
      }
    }
  };
  const neon = (s: string, x: number, y: number, size: number, color: string) => {
    g.shadowColor = color;
    g.shadowBlur = 24;
    text(s, x, y, size, color);
    g.shadowBlur = 0;
  };
  if (theme === 'brownstone') {
    const posters: [string, string, string, string][] = [
      ['NOW PLAYING', 'STAR CAT', '#2b2733', '#ffd98a'],
      ['SATURDAY', 'BLOCK PARTY', '#7a2e2e', '#fff3dc'],
      ['TONIGHT 8 PM', 'JAZZ TRIO', '#1f3550', '#e9d8a6'],
      ['SUNDAY', 'FLEA MARKET', '#2f4f3e', '#f3e3c3'],
      ['MATINEE', 'THE BIG CAKE', '#4a3b5c', '#ffd98a'],
      ['FRESH TODAY', 'BAGELS & PIE', '#8a5a3c', '#fff3dc'],
    ];
    posters.forEach(([small, big, bg, fg], k) =>
      ad(k, (x, y) => {
        g.fillStyle = bg;
        g.fillRect(x, y, 512, 256);
        bulbs(x, y, '#ffe6a8');
        text(small, x + 256, y + 78, 40, fg);
        text(big, x + 256, y + 160, 92, '#ffffff');
      }),
    );
  } else if (theme === 'harbor') {
    const signs: [string, string, string][] = [
      ['PIER 9', 'CLUB', '#ff3d7f'],
      ['DANCE', 'ALL NIGHT', '#3fe0d0'],
      ['FRESH', 'OYSTERS', '#ffd23f'],
      ['FERRY', 'TO THE ISLAND', '#8cff6a'],
      ['DJ GULL', 'LIVE TONIGHT', '#b68cff'],
      ['RUM', '& ROPE BAR', '#ff8a3d'],
    ];
    signs.forEach(([a, b, c], k) =>
      ad(k, (x, y) => {
        g.fillStyle = '#100e16';
        g.fillRect(x, y, 512, 256);
        g.strokeStyle = c;
        g.lineWidth = 6;
        g.shadowColor = c;
        g.shadowBlur = 18;
        g.strokeRect(x + 16, y + 16, 480, 224);
        g.shadowBlur = 0;
        neon(a, x + 256, y + 95, 90, c);
        neon(b, x + 256, y + 185, 52, '#ffffff');
      }),
    );
  } else {
    // market screens: charts and fictional banks
    const chart = (x: number, y: number, up: boolean, label: string, value: string) => {
      g.fillStyle = '#0d1420';
      g.fillRect(x, y, 512, 256);
      g.strokeStyle = 'rgba(255,255,255,0.12)';
      g.lineWidth = 2;
      for (let k = 1; k < 5; k++) {
        g.beginPath();
        g.moveTo(x, y + k * 51);
        g.lineTo(x + 512, y + k * 51);
        g.stroke();
      }
      const col = up ? '#4dff88' : '#ff5a5a';
      g.strokeStyle = col;
      g.lineWidth = 6;
      g.beginPath();
      let v = up ? 200 : 80;
      let seed = label.length * 31;
      for (let k = 0; k <= 24; k++) {
        seed = (seed * 16807) % 2147483647;
        v += (up ? -6 : 6) + ((seed / 2147483647) - 0.5) * 30;
        v = Math.max(40, Math.min(220, v));
        const px = x + 20 + k * 19;
        if (k) g.lineTo(px, y + v);
        else g.moveTo(px, y + v);
      }
      g.stroke();
      g.textAlign = 'left';
      text(label, x + 24, y + 38, 40, '#ffffff', 300);
      g.textAlign = 'right';
      text(value, x + 490, y + 38, 40, col, 200);
      g.textAlign = 'center';
    };
    ad(0, (x, y) => chart(x, y, true, 'TAXI INDEX', '▲ 12.0%'));
    ad(1, (x, y) => {
      grad(x, y, '#15171c', '#2b2f36');
      text('GOLDLINE', x + 256, y + 100, 84, '#d9b25a');
      text('CAPITAL', x + 256, y + 180, 50, '#f3efe6');
    });
    ad(2, (x, y) => chart(x, y, false, 'SKY AIR', '▼ 1.8%'));
    ad(3, (x, y) => {
      grad(x, y, '#1f2d4a', '#0d1420');
      text('BIG BULL', x + 256, y + 100, 84, '#ffffff');
      text('BANK & TRUST', x + 256, y + 180, 46, '#d9b25a');
    });
    ad(4, (x, y) => chart(x, y, true, 'CAKE CORP', '▲ 3.1%'));
    ad(5, (x, y) => {
      grad(x, y, '#1d3b33', '#0d1420');
      text('MARKETS', x + 256, y + 90, 64, '#ffffff');
      text('OPEN 9:30', x + 256, y + 175, 80, '#4dff88');
    });
  }
}
