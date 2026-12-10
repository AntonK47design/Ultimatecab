import * as THREE from 'three';
import { palette } from '../config/palette';
import { C, detail, doors, facePart, Kit, mirrors, shell, sideRect, vehicleMaterial, wheels, windows, type Body } from './carKit';

/**
 * Generic city vehicles (no real makes). Front points to −Z, the origin is the body centre,
 * white parts are tinted by the instance colour. `half` = collider half extents, `y` = centre height.
 */
export interface VehicleModel {
  name: string;
  half: [number, number, number];
  y: number;
  mass: number;
  trafficWeight: number;
  parkWeight: number;
  colors: number[];
  geometry: () => THREE.BufferGeometry;
}

/** Muted car colours: the city stays calmer than the taxi (art direction). */
const CAR = [0x8e9bab, 0x6f7f95, 0xb7b2a8, 0x9c6b6b, 0x6f8f7c, 0xd6d2c8, 0x5d6170, 0xa58e6e, 0x7b6f9c, 0x4f7f8f, 0xc98a6b];
/** ground frame helpers: every model is built with the road at y = 0, then centred on `y` */
const Y = { sedan: 0.62, compact: 0.64, suv: 0.87, pickup: 0.87, van: 1.07, truck: 1.62, bus: 1.62 };

function sedan() {
  const k = new Kit();
  const b = shell(k, {
    profile: [
      [-2.04, 0.3],
      { q: [-2.1, 0.66], to: [-1.9, 0.72] },
      { q: [-1.4, 0.84], to: [-0.92, 0.88] },
      [-0.34, 1.29],
      { q: [0.3, 1.36], to: [0.86, 1.28] },
      [1.38, 0.97],
      { q: [1.7, 0.95], to: [1.98, 0.92] },
      { q: [2.1, 0.88], to: [2.06, 0.55] },
      [2.04, 0.3],
    ],
    halfWidth: 0.86,
    bottom: 0.24,
    belt: 0.9,
    roof: 1.32,
    taper: 0.2,
    endRound: 0.12,
    endLen: 0.5,
    axles: [-1.35, 1.3],
    archR: 0.44,
    archY: 0.37,
  });
  windows(k, b, {
    poly: [
      [-0.92, 0.88],
      [-0.34, 1.29],
      [0.86, 1.28],
      [1.38, 0.97],
    ],
    marginRoof: 0.06,
    marginBelt: 0.03,
    pillarA: 0.07,
    pillarC: 0.12,
    pillars: [{ z: 0.24, w: 0.1 }],
  });
  doors(k, b, [-0.95, 0.24, 1.22], 0.3, 0.89, [0.1, 1.08], 0.8);
  mirrors(k, b, -0.82, 0.93);
  front(k, b, { lightY: 0.63, lightX: 0.55, lightW: 0.3, lightH: 0.12, grilleY: 0.5, grilleW: 0.62, grilleH: 0.12, bumperY: 0.32, bumperW: 1.5, plateY: 0.4 });
  rear(k, b, { lightY: 0.78, lightX: 0.58, lightW: 0.3, lightH: 0.12, bumperY: 0.33, bumperW: 1.5, plateY: 0.6 });
  wheels(k, b, 0.36, 0.24, [-1.35, 1.3]);
  return k.build(Y.sedan);
}

function compact() {
  const k = new Kit();
  const b = shell(k, {
    profile: [
      [-1.75, 0.3],
      { q: [-1.8, 0.66], to: [-1.62, 0.72] },
      { q: [-1.2, 0.82], to: [-0.82, 0.88] },
      [-0.25, 1.32],
      { q: [0.6, 1.39], to: [1.42, 1.3] },
      [1.7, 1.05],
      { q: [1.79, 0.98], to: [1.77, 0.8] },
      [1.76, 0.3],
    ],
    halfWidth: 0.81,
    bottom: 0.24,
    belt: 0.9,
    roof: 1.36,
    taper: 0.2,
    endRound: 0.14,
    endLen: 0.45,
    axles: [-1.12, 1.12],
    archR: 0.41,
    archY: 0.34,
  });
  windows(k, b, {
    poly: [
      [-0.82, 0.88],
      [-0.25, 1.32],
      [1.42, 1.3],
      [1.7, 1.05],
    ],
    marginRoof: 0.06,
    marginBelt: 0.03,
    pillarA: 0.07,
    pillarC: 0.16,
    pillars: [{ z: 0.62, w: 0.12 }],
  });
  doors(k, b, [-0.85, 0.62], 0.3, 0.89, [0.46], 0.8);
  mirrors(k, b, -0.72, 0.93);
  front(k, b, { lightY: 0.63, lightX: 0.5, lightW: 0.3, lightH: 0.13, grilleY: 0.5, grilleW: 0.5, grilleH: 0.1, bumperY: 0.32, bumperW: 1.4, plateY: 0.4 });
  rear(k, b, { lightY: 0.86, lightX: 0.6, lightW: 0.16, lightH: 0.26, bumperY: 0.34, bumperW: 1.4, plateY: 0.6 });
  wheels(k, b, 0.33, 0.22, [-1.12, 1.12]);
  return k.build(Y.compact);
}

function suv() {
  const k = new Kit();
  const b = shell(k, {
    profile: [
      [-2.28, 0.4],
      { q: [-2.34, 0.9], to: [-2.18, 0.98] },
      { q: [-1.6, 1.08], to: [-1.18, 1.12] },
      [-0.62, 1.62],
      { q: [0.75, 1.7], to: [2.12, 1.62] },
      [2.26, 1.18],
      { q: [2.32, 1.1], to: [2.3, 0.9] },
      [2.28, 0.4],
    ],
    halfWidth: 0.95,
    bottom: 0.34,
    belt: 1.12,
    roof: 1.66,
    taper: 0.14,
    endRound: 0.12,
    endLen: 0.5,
    axles: [-1.45, 1.45],
    archR: 0.52,
    archY: 0.45,
  });
  windows(k, b, {
    poly: [
      [-1.18, 1.12],
      [-0.62, 1.62],
      [2.12, 1.62],
      [2.26, 1.18],
    ],
    marginRoof: 0.07,
    marginBelt: 0.03,
    pillarA: 0.08,
    pillarC: 0.12,
    pillars: [
      { z: 0.18, w: 0.12 },
      { z: 1.46, w: 0.16 },
    ],
    darkFrame: true,
  });
  doors(k, b, [-1.15, 0.18, 1.38], 0.4, 1.11, [0.04, 1.24], 1.02);
  for (const s of [-1, 1]) k.box(0.05, 0.05, 2.3, s * 0.66, 1.7, 0.75, C.trim);
  mirrors(k, b, -1.05, 1.17, false);
  front(k, b, { lightY: 0.9, lightX: 0.64, lightW: 0.34, lightH: 0.13, grilleY: 0.72, grilleW: 0.9, grilleH: 0.22, bumperY: 0.47, bumperW: 1.8, bumperH: 0.18, plateY: 0.6 });
  rear(k, b, { lightY: 1.0, lightX: 0.74, lightW: 0.18, lightH: 0.3, bumperY: 0.5, bumperW: 1.8, bumperH: 0.16, plateY: 0.74 });
  wheels(k, b, 0.43, 0.28, [-1.45, 1.45]);
  return k.build(Y.suv);
}

function pickup() {
  const k = new Kit();
  const b = shell(k, {
    profile: [
      [-2.58, 0.42],
      { q: [-2.64, 0.98], to: [-2.46, 1.04] },
      { q: [-1.9, 1.12], to: [-1.3, 1.15] },
      [-0.78, 1.68],
      { q: [-0.2, 1.72], to: [0.28, 1.68] },
      [0.36, 1.18],
      [0.44, 1.12],
      [2.58, 1.12],
      [2.6, 0.42],
    ],
    halfWidth: 0.95,
    bottom: 0.34,
    belt: 1.15,
    roof: 1.7,
    taper: 0.14,
    endRound: 0.08,
    endLen: 0.4,
    axles: [-1.6, 1.6],
    archR: 0.53,
    archY: 0.46,
  });
  windows(k, b, {
    poly: [
      [-1.3, 1.15],
      [-0.78, 1.68],
      [0.28, 1.68],
      [0.36, 1.18],
    ],
    marginRoof: 0.07,
    marginBelt: 0.03,
    pillarA: 0.08,
    pillarC: 0.12,
    pillars: [],
  });
  // tonneau cover over the bed
  k.box(1.74, 0.03, 2.08, 0, 1.12, 1.5, C.trim);
  doors(k, b, [-1.28, 0.3], 0.42, 1.14, [0.16], 1.05);
  mirrors(k, b, -1.2, 1.2, false);
  front(k, b, { lightY: 0.9, lightX: 0.64, lightW: 0.32, lightH: 0.14, grilleY: 0.72, grilleW: 1.0, grilleH: 0.26, grille: C.chrome, bumperY: 0.46, bumperW: 1.86, bumperH: 0.18, bumper: C.chrome, plateY: 0.6 });
  rear(k, b, { lightY: 0.88, lightX: 0.82, lightW: 0.14, lightH: 0.3, bumperY: 0.46, bumperW: 1.86, bumperH: 0.16, bumper: C.chrome, plateY: 0.66 });
  wheels(k, b, 0.44, 0.28, [-1.6, 1.6]);
  return k.build(Y.pickup);
}

function van() {
  const k = new Kit();
  const b = shell(k, {
    profile: [
      [-2.53, 0.42],
      { q: [-2.6, 0.95], to: [-2.4, 1.02] },
      { q: [-2.1, 1.08], to: [-1.9, 1.15] },
      [-1.3, 1.95],
      { q: [-1.12, 2.1], to: [-0.7, 2.1] },
      [2.42, 2.1],
      { q: [2.55, 2.1], to: [2.55, 1.94] },
      [2.55, 0.42],
    ],
    halfWidth: 1.0,
    bottom: 0.34,
    belt: 1.15,
    roof: 2.1,
    taper: 0.07,
    endRound: 0.1,
    endLen: 0.5,
    axles: [-1.7, 1.6],
    archR: 0.51,
    archY: 0.44,
  });
  windows(
    k,
    b,
    {
      poly: [
        [-1.9, 1.15],
        [-1.3, 1.95],
        [-0.72, 1.95],
        [-0.72, 1.15],
      ],
      marginRoof: 0.08,
      marginBelt: 0.03,
      pillarA: 0.08,
      pillarC: 0.08,
      pillars: [],
    },
    { rear: false },
  );
  doors(k, b, [-1.8, -0.64], 0.42, 1.14, [-0.8], 1.05);
  doors(k, b, [0.0, 1.3], 0.42, 1.95, [0.14], 1.1);
  // sliding door rail
  k.add(sideRect(b, 0.0, 2.3, 1.6, 1.63, 0.004), C.trim, false, true);
  mirrors(k, b, -1.78, 1.28, false);
  front(k, b, { lightY: 0.92, lightX: 0.66, lightW: 0.34, lightH: 0.14, grilleY: 0.74, grilleW: 1.0, grilleH: 0.2, bumperY: 0.48, bumperW: 1.96, bumperH: 0.18, plateY: 0.62 });
  rear(k, b, { lightY: 1.0, lightX: 0.9, lightW: 0.12, lightH: 0.5, bumperY: 0.48, bumperW: 1.96, bumperH: 0.16, plateY: 0.7 });
  facePart(k, b, 1, 0.46, 1.62, 0.7, 0.42, C.glass);
  facePart(k, b, 1, 0, 1.2, 0.025, 1.5, C.trim, false, 0.052);
  wheels(k, b, 0.42, 0.26, [-1.7, 1.6]);
  return k.build(Y.van);
}

function boxTruck() {
  const k = new Kit();
  const b = shell(k, {
    profile: [
      [-3.58, 0.55],
      { q: [-3.64, 1.2], to: [-3.6, 1.32] },
      [-3.45, 2.5],
      { q: [-3.4, 2.72], to: [-3.1, 2.72] },
      [-1.72, 2.72],
      [-1.7, 0.55],
    ],
    halfWidth: 1.1,
    bottom: 0.5,
    belt: 1.4,
    roof: 2.72,
    taper: 0.05,
    endRound: 0.1,
    endLen: 0.4,
    axles: [-2.6],
    archR: 0.6,
    archY: 0.5,
  });
  windows(
    k,
    b,
    {
      poly: [
        [-3.6, 1.32],
        [-3.45, 2.5],
        [-2.62, 2.5],
        [-2.62, 1.5],
      ],
      marginRoof: 0.1,
      marginBelt: 0.06,
      pillarA: 0.1,
      pillarC: 0.08,
      pillars: [],
    },
    { rear: false },
  );
  doors(k, b, [-3.5, -2.5], 0.6, 1.5, [-2.62], 1.35);
  // big mirrors on arms
  for (const s of [-1, 1]) {
    k.box(0.3, 0.04, 0.04, s * 1.22, 2.1, -3.25, C.trim);
    k.box(0.06, 0.42, 0.14, s * 1.36, 2.0, -3.25, C.trim);
  }
  front(k, b, { lightY: 1.0, lightX: 0.78, lightW: 0.32, lightH: 0.16, grilleY: 1.02, grilleW: 0.86, grilleH: 0.36, bumperY: 0.62, bumperW: 2.2, bumperH: 0.22, plateY: 0.82 });
  // chassis, cargo box, livery
  k.box(1.3, 0.35, 5.2, 0, 0.88, 1.0, C.under);
  k.box(2.3, 2.17, 5.1, 0, 2.135, 1.05, C.paint, true);
  k.box(2.32, 0.32, 5.12, 0, 1.45, 1.05, 0x1fa39a);
  k.box(2.31, 0.06, 5.11, 0, 3.2, 1.05, 0xdedad2);
  // rear doors of the box
  k.box(0.03, 2.0, 0.02, 0, 2.12, 3.61, C.trim);
  for (const s of [-1, 1]) k.box(0.04, 1.9, 0.03, s * 0.5, 2.12, 3.615, C.chrome);
  // mud guards and rear bumper with lights
  for (const s of [-1, 1]) k.box(0.34, 0.05, 1.95, s * 0.95, 1.06, 2.15, C.trim);
  k.box(2.2, 0.16, 0.12, 0, 0.62, 3.55, C.trim);
  for (const s of [-1, 1]) k.box(0.3, 0.12, 0.03, s * 0.85, 0.62, 3.62, C.tail);
  wheels(k, b, 0.5, 0.32, [-2.6, 1.6, 2.7]);
  return k.build(Y.truck);
}

function bus() {
  const k = new Kit();
  const b = shell(k, {
    profile: [
      [-5.48, 0.45],
      { q: [-5.56, 1.0], to: [-5.52, 1.12] },
      [-5.44, 2.6],
      { q: [-5.4, 3.12], to: [-4.9, 3.12] },
      [5.0, 3.12],
      { q: [5.5, 3.12], to: [5.5, 2.7] },
      [5.5, 0.45],
    ],
    halfWidth: 1.25,
    bottom: 0.42,
    belt: 1.5,
    roof: 3.12,
    taper: 0.04,
    endRound: 0.08,
    endLen: 0.5,
    axles: [-3.8, 3.4],
    archR: 0.65,
    archY: 0.55,
  });
  windows(
    k,
    b,
    {
      poly: [
        [-5.52, 1.12],
        [-5.44, 2.6],
        [5.2, 2.6],
        [5.2, 1.5],
        [-4.6, 1.5],
      ],
      marginRoof: 0.06,
      marginBelt: 0.02,
      pillarA: 0.1,
      pillarC: 0.12,
      pillars: [-4.5, -3.0, -1.6, -0.2, 1.3, 2.7, 4.0].map((z) => ({ z, w: 0.12 })),
      darkFrame: true,
    },
    { rear: false },
  );
  // doors on the kerb side (right): glass down to the step
  for (const [z0, z1] of [
    [-4.9, -3.95],
    [0.35, 1.3],
  ])
    k.add(sideRect(b, z0, z1, 0.5, 2.5, 0.006), C.glass);
  k.add(sideRect(b, -5.3, 5.3, 1.24, 1.4, 0.003), 0xe8e2d6, false, true);
  facePart(k, b, -1, 0, 2.84, 1.6, 0.24, 0xffd27a, false);
  k.box(1.7, 0.3, 3.2, 0, 3.25, 0.8, 0xd6d2c8);
  mirrors(k, b, -5.2, 2.4, false);
  front(k, b, { lightY: 0.8, lightX: 0.86, lightW: 0.4, lightH: 0.16, grilleY: 0.62, grilleW: 1.2, grilleH: 0.14, bumperY: 0.5, bumperW: 2.4, bumperH: 0.22, plateY: 0.84 });
  rear(k, b, { lightY: 0.92, lightX: 0.98, lightW: 0.2, lightH: 0.5, bumperY: 0.5, bumperW: 2.4, bumperH: 0.22, plateY: 0.86 });
  facePart(k, b, 1, 0, 2.25, 1.8, 0.7, C.glass, false);
  wheels(k, b, 0.55, 0.34, [-3.8, 3.4]);
  return k.build(Y.bus);
}

interface FrontSpec {
  lightY: number;
  lightX: number;
  lightW: number;
  lightH: number;
  grilleY: number;
  grilleW: number;
  grilleH: number;
  grille?: number;
  bumperY: number;
  bumperW: number;
  bumperH?: number;
  bumper?: number;
  plateY: number;
}

function front(k: Kit, b: Body, f: FrontSpec) {
  facePart(k, b, -1, f.lightX, f.lightY, f.lightW, f.lightH, C.head);
  facePart(k, b, -1, f.lightX + f.lightW / 2 + 0.04, f.lightY, 0.07, f.lightH * 0.8, C.amber);
  facePart(k, b, -1, 0, f.grilleY, f.grilleW, f.grilleH, f.grille ?? C.trim, false);
  if (f.grille === C.chrome) for (const o of [-0.22, 0.22]) facePart(k, b, -1, 0, f.grilleY + o * f.grilleH, f.grilleW * 0.86, f.grilleH * 0.2, C.trim, false, 0.064);
  facePart(k, b, -1, 0, f.bumperY, f.bumperW, f.bumperH ?? 0.12, f.bumper ?? C.trim, false, 0.08);
  facePart(k, b, -1, 0, f.bumperY, 0.36, Math.min(0.1, (f.bumperH ?? 0.12) - 0.02), C.plate, false, 0.1);
}

interface RearSpec {
  lightY: number;
  lightX: number;
  lightW: number;
  lightH: number;
  bumperY: number;
  bumperW: number;
  bumperH?: number;
  bumper?: number;
  plateY: number;
}

function rear(k: Kit, b: Body, r: RearSpec) {
  facePart(k, b, 1, r.lightX, r.lightY, r.lightW, r.lightH, C.tail);
  facePart(k, b, 1, 0, r.bumperY, r.bumperW, r.bumperH ?? 0.12, r.bumper ?? C.trim, false, 0.08);
  facePart(k, b, 1, 0, r.plateY, 0.36, 0.11, C.plate, false, 0.06);
}

export const VEHICLES: VehicleModel[] = [
  { name: 'sedan', half: [0.86, 0.6, 2.05], y: 0.62, mass: 1100, trafficWeight: 4, parkWeight: 4, colors: CAR, geometry: sedan },
  { name: 'compact', half: [0.81, 0.62, 1.76], y: 0.64, mass: 900, trafficWeight: 2.5, parkWeight: 3, colors: CAR, geometry: compact },
  { name: 'suv', half: [0.95, 0.86, 2.3], y: 0.87, mass: 1700, trafficWeight: 2, parkWeight: 2, colors: CAR, geometry: suv },
  { name: 'pickup', half: [0.95, 0.85, 2.6], y: 0.87, mass: 1600, trafficWeight: 1.2, parkWeight: 1.2, colors: CAR, geometry: pickup },
  { name: 'van', half: [1.0, 1.05, 2.55], y: 1.07, mass: 1800, trafficWeight: 1.2, parkWeight: 0.8, colors: [0xe9e4dc, 0xd6d2c8, 0x8e9bab, 0x6f8f7c], geometry: van },
  { name: 'truck', half: [1.15, 1.6, 3.6], y: 1.62, mass: 5000, trafficWeight: 0.7, parkWeight: 0, colors: [0xe9e4dc, 0xd6d2c8, 0xb7c4cf], geometry: boxTruck },
  { name: 'bus', half: [1.25, 1.5, 5.5], y: 1.62, mass: 9000, trafficWeight: 0.45, parkWeight: 0, colors: [0x2f6fb5, 0x3a8a6a, 0x5b5ea6], geometry: bus },
];

/** the far-away version of a model */
function lowDetail(build: () => THREE.BufferGeometry) {
  detail.low = true;
  try {
    return build();
  } finally {
    detail.low = false;
  }
}

/** Pick a model by weight; r in [0, 1). */
export function pickVehicle(r: number, weight: 'trafficWeight' | 'parkWeight') {
  const total = VEHICLES.reduce((a, v) => a + v[weight], 0);
  let x = r * total;
  for (const v of VEHICLES) {
    x -= v[weight];
    if (x < 0) return v;
  }
  return VEHICLES[0];
}

export function shadowGeometry() {
  const g = new THREE.PlaneGeometry(2.3, 4.8);
  g.rotateX(-Math.PI / 2);
  return g;
}

/** Shadow plane scale for a model (base plane fits the sedan). */
export function shadowScale(v: VehicleModel, out: THREE.Vector3) {
  return out.set((v.half[0] * 2 + 0.6) / 2.3, 1, (v.half[2] * 2 + 0.7) / 4.8);
}

export function shadowMaterial() {
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const g = c.getContext('2d')!;
  const grad = g.createRadialGradient(32, 32, 6, 32, 32, 32);
  grad.addColorStop(0, 'rgba(0,0,0,0.6)');
  grad.addColorStop(1, 'rgba(0,0,0,0)');
  g.fillStyle = grad;
  g.fillRect(0, 0, 64, 64);
  return new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(c), transparent: true, depthWrite: false, color: palette.shadow });
}

/** within this distance a car uses its detailed model, further away the simple one */
const LOD_DIST = 42;
/** cars this close are drawn even outside the view (their shadows can fall into it) */
const KEEP_DIST = 16;

interface Bank {
  hi: THREE.InstancedMesh;
  lo: THREE.InstancedMesh;
  /** every car's matrix and colour; `cull` copies the visible ones into hi / lo */
  mats: Float32Array;
  cols: Float32Array;
  n: number;
  radius: number;
}

/**
 * Two InstancedMeshes per model (detailed near the camera, simple far away) plus a shared
 * shadow mesh. Cars are written into staging arrays; `cull` sorts them each frame into the
 * near and far mesh and drops the ones outside the view.
 */
export class VehicleMeshes {
  readonly shadows: THREE.InstancedMesh;
  private banks = new Map<VehicleModel, Bank>();
  private m4 = new THREE.Matrix4();
  private q = new THREE.Quaternion();
  private p = new THREE.Vector3();
  private s = new THREE.Vector3();
  private c = new THREE.Color();
  private one = new THREE.Vector3(1, 1, 1);
  private up = new THREE.Vector3(0, 1, 0);
  private frustum = new THREE.Frustum();
  private pm = new THREE.Matrix4();
  private sphere = new THREE.Sphere();
  private shadowCount = 0;

  constructor(
    models: VehicleModel[],
    private capacity: number,
    dynamic: boolean,
  ) {
    const material = vehicleMaterial();
    const mesh = (geo: THREE.BufferGeometry, cast: boolean) => {
      const m = new THREE.InstancedMesh(geo, material, capacity);
      m.count = 0;
      m.frustumCulled = false;
      m.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      m.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(capacity * 3), 3);
      m.instanceColor.setUsage(THREE.DynamicDrawUsage);
      m.castShadow = cast;
      m.receiveShadow = true;
      m.userData.noShadow = true; // flags set here, not by the lighting scan
      return m;
    };
    for (const v of models) {
      const hi = v.geometry();
      hi.computeBoundingSphere();
      this.banks.set(v, {
        hi: mesh(hi, true),
        lo: mesh(lowDetail(v.geometry), false),
        mats: new Float32Array(capacity * 16),
        cols: new Float32Array(capacity * 3),
        n: 0,
        radius: hi.boundingSphere!.radius + hi.boundingSphere!.center.length(),
      });
    }
    this.shadows = new THREE.InstancedMesh(shadowGeometry(), shadowMaterial(), capacity);
    this.shadows.renderOrder = 1;
    this.shadows.frustumCulled = false;
    if (dynamic) this.shadows.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  }

  /** Reserve an instance slot of a model with a colour; returns slot and shadow index. */
  add(v: VehicleModel, color: number) {
    const b = this.banks.get(v)!;
    const slot = b.n++;
    this.c.set(color).toArray(b.cols, slot * 3);
    const shadow = this.shadowCount++;
    this.shadows.count = Math.min(this.capacity, this.shadowCount);
    return { slot, shadow };
  }

  write(v: VehicleModel, slot: number, shadow: number, pos: { x: number; y: number; z: number }, rot: { x: number; y: number; z: number; w: number }) {
    this.q.set(rot.x, rot.y, rot.z, rot.w);
    this.p.set(pos.x, pos.y, pos.z);
    this.m4.compose(this.p, this.q, this.one);
    this.m4.toArray(this.banks.get(v)!.mats, slot * 16);
    const yaw = 2 * Math.atan2(rot.y, rot.w);
    this.q.setFromAxisAngle(this.up, yaw);
    this.p.set(pos.x, 0.03, pos.z);
    this.m4.compose(this.p, this.q, shadowScale(v, this.s));
    this.shadows.setMatrixAt(shadow, this.m4);
  }

  flag() {
    this.shadows.instanceMatrix.needsUpdate = true;
  }

  /** Once per frame before rendering: near cars detailed, far ones simple, unseen ones skipped. */
  cull(camera: THREE.Camera) {
    camera.updateMatrixWorld();
    this.frustum.setFromProjectionMatrix(this.pm.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
    const cx = camera.position.x;
    const cy = camera.position.y;
    const cz = camera.position.z;
    for (const b of this.banks.values()) {
      const hm = b.hi.instanceMatrix.array as Float32Array;
      const hc = b.hi.instanceColor!.array as Float32Array;
      const lm = b.lo.instanceMatrix.array as Float32Array;
      const lc = b.lo.instanceColor!.array as Float32Array;
      let h = 0;
      let l = 0;
      for (let i = 0; i < b.n; i++) {
        const x = b.mats[i * 16 + 12];
        const y = b.mats[i * 16 + 13];
        const z = b.mats[i * 16 + 14];
        const d2 = (x - cx) ** 2 + (y - cy) ** 2 + (z - cz) ** 2;
        if (d2 > KEEP_DIST * KEEP_DIST) {
          this.sphere.center.set(x, y, z);
          this.sphere.radius = b.radius;
          if (!this.frustum.intersectsSphere(this.sphere)) continue;
        }
        const m = b.mats.subarray(i * 16, i * 16 + 16);
        const c = b.cols.subarray(i * 3, i * 3 + 3);
        if (d2 < LOD_DIST * LOD_DIST) {
          hm.set(m, h * 16);
          hc.set(c, h * 3);
          h++;
        } else {
          lm.set(m, l * 16);
          lc.set(c, l * 3);
          l++;
        }
      }
      b.hi.count = h;
      b.lo.count = l;
      // an empty instanced mesh still costs a draw call (and one in the shadow pass)
      b.hi.visible = h > 0;
      b.lo.visible = l > 0;
      b.hi.instanceMatrix.needsUpdate = b.hi.instanceColor!.needsUpdate = true;
      b.lo.instanceMatrix.needsUpdate = b.lo.instanceColor!.needsUpdate = true;
    }
  }

  addTo(scene: THREE.Scene) {
    for (const b of this.banks.values()) if (b.n > 0) scene.add(b.hi, b.lo);
    scene.add(this.shadows);
  }
}
