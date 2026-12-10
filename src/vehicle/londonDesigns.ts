import type { CabDesign } from './cabDesigns';

/**
 * Body designs of the London taxi (built by cabBuilder.ts like the yellow cab; generic shapes, no real makes).
 * Same frame as the yellow cab: forward −z, ground at y ≈ −0.8, but axles at z ±1.3 (cars.ts)
 * and a taller, rounder body with the amber TAXI sign at the front of the roof.
 */
export type LondonStyleId = 'fx' | 'advert' | 'heritage' | 'electric';

const arch = { r: 0.56, cy: -0.4 };
const axles: [number, number] = [-1.3, 1.3];
const amberSign = { z: -0.32, y: 1.06, w: 0.5, h: 0.14, d: 0.16, color: 0xffb23a, glow: 0x8a4a08, text: 'TAXI', ink: '#2b2733', lamp: false };

/** Rounded sixties-style black cab: upright grille between round lamps in the wings, curved roof, short boot. */
const fx: CabDesign = {
  id: 'fx',
  name: 'Black Cab',
  price: 0,
  axles,
  profile: [
    [-2.04, -0.42],
    [-2.12, -0.3],
    [-2.12, 0.0],
    { q: [-2.12, 0.22], to: [-1.9, 0.27] },
    { q: [-1.4, 0.37], to: [-0.98, 0.39] },
    [-0.9, 0.41],
    [-0.62, 0.98],
    { q: [-0.52, 1.06], to: [-0.3, 1.06] },
    [1.28, 1.06],
    { q: [1.58, 1.05], to: [1.7, 0.93] },
    [1.86, 0.44],
    { q: [2.06, 0.38], to: [2.06, 0.12] },
    [2.06, -0.3],
    [2.0, -0.42],
  ],
  halfWidth: 0.9,
  bottom: -0.42,
  belt: 0.41,
  roof: 1.06,
  taper: 0.13,
  endRound: 0.16,
  endLen: 0.55,
  arch,
  greenhouse: [
    [-0.9, 0.41],
    [-0.62, 0.98],
    [1.7, 0.93],
    [1.86, 0.44],
  ],
  marginRoof: 0.07,
  marginBelt: 0.03,
  pillarA: 0.07,
  pillarC: 0.1,
  pillars: [
    { z: 0.02, w: 0.09 },
    { z: 1.22, w: 0.14 },
  ],
  frontDoor: [-0.88, 0.0],
  rearDoor: [0.05, 1.14],
  stripes: [{ y0: 0.3, y1: 0.33, kind: 'chrome' }],
  nose: -2.12,
  tail: 2.06,
  grille: 'bars',
  grilleY: -0.04,
  grilleW: 0.5,
  headlights: 'round',
  lightX: 0.6,
  lightY: 0.07,
  indicatorX: 0.6,
  indicatorY: -0.15,
  bumperH: 0.14,
  bumperY: -0.3,
  bumperChrome: true,
  tailLights: 'tall',
  tailY: 0.0,
  sign: amberSign,
  wheel: 'hubcap',
};

/** The same cab in an all-over advert wrap. */
const advert: CabDesign = {
  ...fx,
  id: 'advert',
  name: 'Advert',
  price: 700,
  paint: 0x5a3a9c,
  stripes: [{ y0: -0.2, y1: 0.36, kind: 'wrap' }],
  wrap: { text: 'MOON SODA', sub: 'tastes like midnight', bg: '#5a3a9c', ink: '#fff3c4', accent: '#ffcc33' },
  wheel: 'alloy',
};

/** Racing green with gold coachlines, chrome and whitewalls. */
const heritage: CabDesign = {
  ...fx,
  id: 'heritage',
  name: 'Heritage',
  price: 1300,
  paint: 0x1f4a36,
  stripes: [
    { y0: 0.3, y1: 0.33, kind: 'chrome' },
    { y0: 0.2, y1: 0.215, kind: 'gold' },
    { y0: -0.22, y1: -0.205, kind: 'gold' },
  ],
  sign: { ...amberSign, color: 0xffc94a },
  wheel: 'whitewall',
};

/** Modern electric cab: tall rounded glasshouse with black pillars, big oval grille, round lamps, alloys. */
const electric: CabDesign = {
  id: 'electric',
  name: 'Electric',
  price: 2400,
  paint: 0x23465a,
  axles,
  profile: [
    [-2.04, -0.42],
    [-2.12, -0.28],
    [-2.12, 0.08],
    { q: [-2.1, 0.34], to: [-1.8, 0.44] },
    { q: [-1.3, 0.54], to: [-1.0, 0.56] },
    [-0.95, 0.58],
    [-0.45, 1.06],
    { q: [-0.3, 1.12], to: [0.0, 1.12] },
    [1.75, 1.1],
    { q: [1.98, 1.08], to: [2.02, 0.9] },
    [2.08, 0.4],
    [2.08, -0.3],
    [2.02, -0.42],
  ],
  halfWidth: 0.91,
  bottom: -0.42,
  belt: 0.58,
  roof: 1.12,
  taper: 0.1,
  endRound: 0.12,
  endLen: 0.5,
  arch,
  greenhouse: [
    [-0.95, 0.58],
    [-0.45, 1.06],
    [1.95, 1.02],
    [2.05, 0.62],
  ],
  marginRoof: 0.06,
  marginBelt: 0.03,
  pillarA: 0.08,
  pillarC: 0.1,
  pillars: [
    { z: 0.18, w: 0.1 },
    { z: 1.28, w: 0.12 },
  ],
  darkPillars: true,
  frontDoor: [-0.9, 0.16],
  rearDoor: [0.22, 1.22],
  stripes: [{ y0: -0.3, y1: -0.2, kind: 'dark' }],
  nose: -2.12,
  tail: 2.08,
  grille: 'egg',
  grilleY: 0.02,
  grilleW: 0.66,
  headlights: 'round',
  lightX: 0.66,
  lightY: 0.2,
  indicatorX: 0.68,
  indicatorY: 0.0,
  bumperH: 0.16,
  bumperY: -0.3,
  bumperChrome: false,
  tailLights: 'tall',
  tailY: 0.3,
  sign: { ...amberSign, z: -0.1, y: 1.12 },
  wheel: 'alloy',
};

export const londonDesigns: CabDesign[] = [fx, advert, heritage, electric];
export const defaultLondon: LondonStyleId = 'fx';
export const londonDesignById = (id: string) => londonDesigns.find((c) => c.id === id) ?? fx;
