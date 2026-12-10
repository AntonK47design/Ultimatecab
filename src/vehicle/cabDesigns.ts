/**
 * Taxi body designs for the yellow cab (built by cabBuilder.ts). Generic shapes, no real makes.
 * All coordinates in the cab's body frame: forward is −z, y up, the ground at y ≈ −0.8,
 * axles at z −1.42 / 1.38 (cars.ts), wheel radius 0.44.
 * Pick one in game with `?cab=<id>`; `defaultCab` is used otherwise.
 */
export type P = [number, number];
export type CabStyleId = 'classic' | 'seventies' | 'fifties' | 'modern';
/** a point, or a quadratic curve (control point and end point) */
export type ProfileStep = P | { q: P; to: P };

export interface CabDesign {
  id: string;
  name: string;
  /** garage price (unlock) */
  price: number;
  /** side silhouette (z, y): front bottom corner, up the nose, over hood and roof, down to the rear bottom corner; the wheel arches are cut in */
  profile: ProfileStep[];
  halfWidth: number;
  /** underside of the sills */
  bottom: number;
  /** the greenhouse narrows from the belt line … */
  belt: number;
  /** … up to the roof */
  roof: number;
  /** share of the half width lost at the roof (tumblehome) */
  taper: number;
  /** plan-view rounding of the corners (share of the width) over the last `endLen` metres */
  endRound: number;
  endLen: number;
  arch: { r: number; cy: number };
  /** side outline of the glass area, convex: windscreen base, windscreen top, (roof points,) rear window top, rear window base */
  greenhouse: P[];
  /** paint left around the glass */
  marginRoof: number;
  marginBelt: number;
  pillarA: number;
  pillarC: number;
  /** pillars splitting the side glass (B, C …) */
  pillars: { z: number; w: number }[];
  /** black pillars and frames (modern look) instead of body colour */
  darkPillars?: boolean;
  frontDoor: [number, number];
  rearDoor: [number, number];
  /** bands along the sides */
  stripes: { y0: number; y1: number; kind: 'checker' | 'chrome' | 'dark' | 'gold' | 'wrap' }[];
  /** advert printed on the 'wrap' band (both sides, reads the right way round) */
  wrap?: { text: string; sub: string; bg: string; ink: string; accent: string };
  /** body colour; without it the vehicle's colour (cars.ts) */
  paint?: number;
  /** axle positions for the garage silhouette (default: the yellow cab's) */
  axles?: [number, number];
  /** checker band along the roof edge [y0, y1] */
  roofChecker?: [number, number];
  /** z of the front and rear faces (lights, grille) */
  nose: number;
  tail: number;
  grille: 'egg' | 'bars' | 'slim';
  grilleY: number;
  grilleW: number;
  headlights: 'twin' | 'round' | 'rect' | 'slim';
  lightX: number;
  lightY: number;
  indicatorX: number;
  indicatorY: number;
  bumperH: number;
  bumperY: number;
  bumperChrome: boolean;
  tailLights: 'tall' | 'wide';
  tailY: number;
  sign: { z: number; y: number; w: number; h: number; d: number; color: number; glow: number; text: string; ink: string; lamp: boolean };
  wheel: 'whitewall' | 'hubcap' | 'alloy';
}

const arch = { r: 0.56, cy: -0.4 };

/** Upright big-city classic: tall square greenhouse, checker bands, twin lamps, egg-crate grille, whitewalls. */
const classic: CabDesign = {
  id: 'classic',
  name: 'Classic',
  price: 0,
  profile: [
    [-2.2, -0.42],
    [-2.27, -0.3],
    [-2.27, 0.06],
    { q: [-2.27, 0.25], to: [-2.04, 0.28] },
    [-0.95, 0.32],
    [-0.86, 0.34],
    [-0.6, 0.86],
    { q: [-0.56, 0.9], to: [-0.48, 0.9] },
    [1.0, 0.9],
    { q: [1.08, 0.9], to: [1.12, 0.86] },
    [1.42, 0.35],
    [1.52, 0.32],
    [2.02, 0.3],
    { q: [2.22, 0.29], to: [2.22, 0.1] },
    [2.22, -0.3],
    [2.16, -0.42],
  ],
  halfWidth: 0.93,
  bottom: -0.42,
  belt: 0.34,
  roof: 0.9,
  taper: 0.13,
  endRound: 0.07,
  endLen: 0.4,
  arch,
  greenhouse: [
    [-0.86, 0.34],
    [-0.6, 0.86],
    [1.12, 0.86],
    [1.42, 0.35],
  ],
  marginRoof: 0.085,
  marginBelt: 0.03,
  pillarA: 0.07,
  pillarC: 0.08,
  pillars: [
    { z: 0.1, w: 0.08 },
    { z: 0.85, w: 0.09 },
  ],
  frontDoor: [-0.86, 0.09],
  rearDoor: [0.11, 0.8],
  stripes: [{ y0: 0.19, y1: 0.27, kind: 'checker' }],
  roofChecker: [0.79, 0.85],
  nose: -2.27,
  tail: 2.22,
  grille: 'egg',
  grilleY: -0.08,
  grilleW: 0.84,
  headlights: 'twin',
  lightX: 0.62,
  lightY: 0.05,
  indicatorX: 0.62,
  indicatorY: -0.15,
  bumperH: 0.15,
  bumperY: -0.3,
  bumperChrome: true,
  tailLights: 'tall',
  tailY: -0.02,
  sign: { z: -0.2, y: 0.9, w: 0.62, h: 0.2, d: 0.18, color: 0xfff3c4, glow: 0x4a3e14, text: 'TAXI', ink: '#2b2733', lamp: true },
  wheel: 'whitewall',
};

/** Long, low seventies sedan: sharp lines, blind C-pillar, chrome belt, checker band low on the doors. */
const seventies: CabDesign = {
  id: 'seventies',
  name: 'Seventies',
  price: 600,
  profile: [
    [-2.22, -0.42],
    [-2.3, -0.3],
    [-2.3, 0.16],
    [-2.22, 0.24],
    [-0.98, 0.28],
    [-0.92, 0.3],
    [-0.44, 0.76],
    [-0.38, 0.78],
    [0.96, 0.78],
    [1.04, 0.76],
    [1.55, 0.32],
    [1.62, 0.3],
    [2.2, 0.29],
    [2.26, 0.2],
    [2.26, -0.3],
    [2.2, -0.42],
  ],
  halfWidth: 0.94,
  bottom: -0.42,
  belt: 0.3,
  roof: 0.78,
  taper: 0.17,
  endRound: 0.05,
  endLen: 0.35,
  arch,
  greenhouse: [
    [-0.92, 0.3],
    [-0.44, 0.76],
    [1.04, 0.76],
    [1.55, 0.31],
  ],
  marginRoof: 0.05,
  marginBelt: 0.03,
  pillarA: 0.07,
  pillarC: 0.1,
  pillars: [
    { z: 0.08, w: 0.08 },
    { z: 1.12, w: 0.62 },
  ],
  frontDoor: [-0.86, 0.07],
  rearDoor: [0.09, 0.8],
  stripes: [
    { y0: -0.04, y1: 0.04, kind: 'checker' },
    { y0: 0.24, y1: 0.262, kind: 'chrome' },
  ],
  nose: -2.3,
  tail: 2.26,
  grille: 'bars',
  grilleY: -0.04,
  grilleW: 0.8,
  headlights: 'rect',
  lightX: 0.64,
  lightY: 0.06,
  indicatorX: 0.64,
  indicatorY: -0.13,
  bumperH: 0.14,
  bumperY: -0.3,
  bumperChrome: true,
  tailLights: 'wide',
  tailY: 0.1,
  sign: { z: 0.12, y: 0.78, w: 0.72, h: 0.16, d: 0.2, color: 0xfff3c4, glow: 0x4a3e14, text: 'TAXI', ink: '#2b2733', lamp: false },
  wheel: 'hubcap',
};

/** Rounded fifties cab: curved roof and fenders, round lamps, heavy chrome, whitewalls. */
const fifties: CabDesign = {
  id: 'fifties',
  name: 'Fifties',
  price: 1400,
  profile: [
    [-2.16, -0.42],
    [-2.24, -0.24],
    { q: [-2.28, 0.2], to: [-1.92, 0.28] },
    { q: [-1.45, 0.36], to: [-0.94, 0.35] },
    [-0.86, 0.36],
    [-0.52, 0.8],
    { q: [0.24, 0.98], to: [1.0, 0.8] },
    [1.48, 0.38],
    { q: [1.95, 0.34], to: [2.16, 0.2] },
    { q: [2.28, 0.02], to: [2.2, -0.3] },
    [2.12, -0.42],
  ],
  halfWidth: 0.94,
  bottom: -0.42,
  belt: 0.36,
  roof: 0.9,
  taper: 0.17,
  endRound: 0.12,
  endLen: 0.5,
  arch,
  greenhouse: [
    [-0.86, 0.36],
    [-0.52, 0.8],
    [0.24, 0.87],
    [1.0, 0.8],
    [1.48, 0.38],
  ],
  marginRoof: 0.07,
  marginBelt: 0.03,
  pillarA: 0.07,
  pillarC: 0.1,
  pillars: [
    { z: 0.12, w: 0.09 },
    { z: 0.86, w: 0.1 },
  ],
  frontDoor: [-0.86, 0.1],
  rearDoor: [0.12, 0.8],
  stripes: [
    { y0: 0.05, y1: 0.075, kind: 'chrome' },
    { y0: 0.2, y1: 0.27, kind: 'checker' },
  ],
  nose: -2.25,
  tail: 2.22,
  grille: 'bars',
  grilleY: -0.1,
  grilleW: 0.9,
  headlights: 'round',
  lightX: 0.64,
  lightY: 0.07,
  indicatorX: 0.42,
  indicatorY: 0.04,
  bumperH: 0.18,
  bumperY: -0.3,
  bumperChrome: true,
  tailLights: 'tall',
  tailY: 0.0,
  sign: { z: 0.1, y: 0.88, w: 0.46, h: 0.15, d: 0.24, color: 0xfffaf0, glow: 0x4a4a40, text: 'TAXI', ink: '#c0392b', lamp: false },
  wheel: 'whitewall',
};

/** Modern hybrid van cab: short sloped nose, tall glasshouse with black pillars, roof-top advert, alloys. */
const modern: CabDesign = {
  id: 'modern',
  name: 'Modern',
  price: 2800,
  profile: [
    [-2.14, -0.42],
    [-2.22, -0.26],
    [-2.22, 0.06],
    { q: [-2.2, 0.3], to: [-1.86, 0.4] },
    [-1.18, 0.52],
    [-1.1, 0.54],
    [-0.42, 0.96],
    { q: [-0.34, 1.0], to: [-0.22, 1.0] },
    [1.84, 0.98],
    { q: [1.98, 0.97], to: [2.04, 0.9] },
    [2.14, 0.42],
    [2.18, 0.1],
    [2.18, -0.3],
    [2.12, -0.42],
  ],
  halfWidth: 0.92,
  bottom: -0.42,
  belt: 0.52,
  roof: 1.0,
  taper: 0.1,
  endRound: 0.1,
  endLen: 0.45,
  arch,
  greenhouse: [
    [-1.1, 0.54],
    [-0.42, 0.94],
    [2.0, 0.93],
    [2.12, 0.52],
  ],
  marginRoof: 0.06,
  marginBelt: 0.03,
  pillarA: 0.08,
  pillarC: 0.1,
  pillars: [
    { z: 0.18, w: 0.1 },
    { z: 0.86, w: 0.1 },
  ],
  darkPillars: true,
  frontDoor: [-0.86, 0.17],
  rearDoor: [0.2, 0.8],
  stripes: [
    { y0: -0.3, y1: -0.2, kind: 'dark' },
    { y0: 0.32, y1: 0.39, kind: 'checker' },
  ],
  nose: -2.22,
  tail: 2.18,
  grille: 'slim',
  grilleY: 0.0,
  grilleW: 1.3,
  headlights: 'slim',
  lightX: 0.6,
  lightY: 0.14,
  indicatorX: 0.74,
  indicatorY: 0.02,
  bumperH: 0.16,
  bumperY: -0.3,
  bumperChrome: false,
  tailLights: 'wide',
  tailY: 0.38,
  sign: { z: 0.55, y: 0.99, w: 1.0, h: 0.22, d: 0.2, color: 0xffffff, glow: 0x505050, text: 'TAXI', ink: '#1d1b22', lamp: false },
  wheel: 'alloy',
};

export const cabDesigns: CabDesign[] = [classic, seventies, fifties, modern];
export const defaultCab: CabStyleId = 'classic';

export const cabDesignById = (id: string) => (cabDesigns.find((c) => c.id === id) ?? cabDesigns.find((c) => c.id === defaultCab)!) as CabDesign & { id: CabStyleId };

/** The design to build: `?cab=<id>` (testing) or the style chosen in the garage. */
export function currentCabDesign(style: string = defaultCab): CabDesign {
  const want = typeof location !== 'undefined' ? new URLSearchParams(location.search).get('cab') : null;
  return cabDesignById(want && cabDesigns.some((c) => c.id === want) ? want : style);
}

/** Side view as a small SVG (garage cards): body with arches, glass, wheels. */
export function cabSilhouette(d: CabDesign): string {
  const pts: P[] = [];
  const q = (a: P, c: P, b: P) => {
    for (let i = 1; i <= 6; i++) {
      const t = i / 6;
      pts.push([(1 - t) * (1 - t) * a[0] + 2 * t * (1 - t) * c[0] + t * t * b[0], (1 - t) * (1 - t) * a[1] + 2 * t * (1 - t) * c[1] + t * t * b[1]]);
    }
  };
  for (const s of d.profile) {
    if (Array.isArray(s)) pts.push(s);
    else q(pts[pts.length - 1], s.q, s.to);
  }
  const { r, cy } = d.arch;
  const w = Math.sqrt(r * r - (d.bottom - cy) ** 2);
  const a0 = Math.atan2(d.bottom - cy, w);
  const [zF, zR] = d.axles ?? [-1.42, 1.38];
  for (const za of [zR, zF]) {
    pts.push([za + w, d.bottom]);
    for (let i = 0; i <= 10; i++) {
      const a = a0 + ((Math.PI - 2 * a0) * i) / 10;
      pts.push([za + Math.cos(a) * r, cy + Math.sin(a) * r]);
    }
  }
  // svg: x = z, y = −y, viewBox around the car
  const path = (ps: P[]) => 'M' + ps.map(([z, y]) => `${z.toFixed(2)} ${(-y).toFixed(2)}`).join('L') + 'Z';
  const g = d.greenhouse;
  const cz = g.reduce((s, p) => s + p[0], 0) / g.length;
  const gy = g.reduce((s, p) => s + p[1], 0) / g.length;
  const glass = g.map(([z, y]): P => [cz + (z - cz) * 0.86, gy + (y - gy) * 0.8]);
  const wheels = [zF, zR].map((z) => `<circle cx="${z}" cy="0.4" r="0.42" fill="#26242b"/><circle cx="${z}" cy="0.4" r="0.2" fill="${d.wheel === 'whitewall' ? '#f1ede2' : '#b9bcc2'}"/>`).join('');
  const pillars = d.pillars.map((p) => `<rect x="${p.z - p.w / 2}" y="${-(d.roof - 0.03)}" width="${p.w}" height="${d.roof - d.belt}" fill="currentColor"/>`).join('');
  const signY = -(d.sign.y + d.sign.h);
  return `<svg class="sil" viewBox="-2.45 -1.35 4.9 2.25" aria-hidden="true"><path d="${path(pts)}" fill="currentColor" stroke="#2b2733" stroke-width="0.05" stroke-linejoin="round"/><path d="${path(glass)}" fill="#263044"/>${pillars}<rect x="${d.sign.z - d.sign.w / 2}" y="${signY}" width="${d.sign.w}" height="${d.sign.h}" rx="0.04" fill="#${d.sign.color.toString(16).padStart(6, '0')}" stroke="#2b2733" stroke-width="0.03"/>${wheels}</svg>`;
}
