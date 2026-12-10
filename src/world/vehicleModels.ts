import * as THREE from 'three';
import { CARS_RENDER_ORDER } from './Targets';
import { ConvexGeometry } from 'three/examples/jsm/geometries/ConvexGeometry.js';
import { palette } from '../config/palette';
import { Merger } from './Merger';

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
const WHITE = 0xffffff;
const DARK = 0x2d3346;
const HEAD = 0xfff2c8;
const TAIL = 0xc94a4a;

function wheels(m: Merger, r: number, w: number, x: number, y: number, zs: number[]) {
  for (const z of zs)
    for (const s of [-1, 1]) {
      const g = new THREE.CylinderGeometry(r, r, w, 7);
      g.rotateZ(Math.PI / 2);
      m.add(g, palette.tire, new THREE.Matrix4().makeTranslation(s * x, y, z));
    }
}

function hull(m: Merger, pts: number[][], color: number) {
  const v: THREE.Vector3[] = [];
  for (const [x, y, z] of pts) {
    v.push(new THREE.Vector3(x, y, z));
    v.push(new THREE.Vector3(-x, y, z));
  }
  m.add(new ConvexGeometry(v), color);
}

const done = (m: Merger) => m.build(new THREE.MeshBasicMaterial())!.geometry;

function sedan() {
  const m = new Merger();
  m.box(1.72, 0.62, 4.1, 0, -0.18, 0, WHITE);
  hull(m, [[0.8, 0.12, -0.9], [0.8, 0.12, 1.1], [0.68, 0.6, -0.45], [0.68, 0.6, 0.85]], DARK);
  m.box(1.38, 0.08, 1.26, 0, 0.62, 0.2, WHITE);
  wheels(m, 0.36, 0.26, 0.82, -0.26, [-1.35, 1.3]);
  m.box(1.6, 0.12, 0.08, 0, -0.1, -2.06, HEAD);
  m.box(1.6, 0.12, 0.08, 0, -0.1, 2.06, TAIL);
  return done(m);
}

function compact() {
  const m = new Merger();
  m.box(1.62, 0.58, 3.5, 0, -0.2, 0, WHITE);
  // tall rounded hatchback cabin reaching the tail
  hull(m, [[0.78, 0.08, -0.7], [0.78, 0.08, 1.7], [0.66, 0.62, -0.2], [0.66, 0.62, 1.45]], DARK);
  m.box(1.34, 0.08, 1.6, 0, 0.64, 0.62, WHITE);
  wheels(m, 0.33, 0.24, 0.78, -0.31, [-1.12, 1.12]);
  m.box(1.4, 0.12, 0.08, 0, -0.12, -1.76, HEAD);
  m.box(1.4, 0.14, 0.08, 0, 0.0, 1.76, TAIL);
  return done(m);
}

function suv() {
  const m = new Merger();
  m.box(1.9, 0.82, 4.6, 0, -0.18, 0, WHITE);
  hull(m, [[0.9, 0.22, -1.2], [0.9, 0.22, 2.2], [0.86, 0.78, -0.75], [0.86, 0.78, 2.15]], DARK);
  m.box(1.74, 0.1, 2.85, 0, 0.82, 0.7, WHITE);
  for (const s of [-1, 1]) m.box(0.06, 0.06, 2.4, s * 0.72, 0.9, 0.7, 0x2b2733); // roof rails
  m.box(1.94, 0.18, 0.2, 0, -0.48, -2.3, 0x3a3742); // bumper
  wheels(m, 0.43, 0.3, 0.9, -0.44, [-1.45, 1.45]);
  m.box(1.7, 0.14, 0.08, 0, 0.0, -2.31, HEAD);
  m.box(1.7, 0.14, 0.08, 0, 0.05, 2.31, TAIL);
  return done(m);
}

function pickup() {
  const m = new Merger();
  m.box(1.9, 0.66, 5.2, 0, -0.27, 0, WHITE); // lower body
  m.box(1.86, 0.66, 1.8, 0, 0.39, -0.6, WHITE); // cab
  m.box(1.88, 0.4, 1.55, 0, 0.45, -0.62, DARK); // cab windows
  m.box(1.62, 0.04, 2.5, 0, 0.07, 1.3, 0x3a3742); // bed floor
  for (const s of [-1, 1]) m.box(0.12, 0.38, 2.6, s * 0.89, 0.25, 1.3, WHITE);
  m.box(1.9, 0.38, 0.12, 0, 0.25, 2.55, WHITE); // tailgate
  m.box(1.96, 0.18, 0.22, 0, -0.55, -2.6, 0xd9d4c7); // chrome bumper
  wheels(m, 0.44, 0.3, 0.9, -0.43, [-1.6, 1.6]);
  m.box(1.7, 0.14, 0.08, 0, -0.18, -2.61, HEAD);
  m.box(0.22, 0.3, 0.08, -0.82, 0.05, 2.62, TAIL);
  m.box(0.22, 0.3, 0.08, 0.82, 0.05, 2.62, TAIL);
  return done(m);
}

function van() {
  const m = new Merger();
  m.box(1.96, 1.7, 3.6, 0, 0.05, 0.7, WHITE);
  m.box(1.9, 1.0, 1.5, 0, -0.3, -1.85, WHITE);
  m.box(1.84, 0.55, 0.9, 0, 0.42, -1.7, DARK);
  m.box(1.98, 0.14, 0.12, 0, -0.55, 2.52, TAIL);
  m.box(1.8, 0.14, 0.08, 0, -0.45, -2.6, HEAD);
  m.box(2.0, 0.08, 3.6, 0, 0.92, 0.7, 0xe9e2d0);
  wheels(m, 0.42, 0.28, 0.9, -0.65, [-1.7, 1.6]);
  return done(m);
}

function boxTruck() {
  const m = new Merger();
  m.box(1.6, 0.3, 6.9, 0, -1.0, 0.2, 0x2b2733); // chassis
  m.box(2.2, 1.75, 1.9, 0, -0.32, -2.6, WHITE); // cab
  m.box(2.14, 0.7, 0.12, 0, 0.05, -3.52, DARK); // windscreen
  for (const s of [-1, 1]) m.box(0.06, 0.6, 1.0, s * 1.1, 0.05, -2.8, DARK);
  m.box(2.3, 2.65, 5.0, 0, 0.27, 1.05, WHITE); // cargo box
  m.box(2.32, 0.35, 5.02, 0, -0.55, 1.05, 0x1fa39a); // livery stripe
  m.box(2.2, 0.16, 0.2, 0, -1.0, -3.55, 0x3a3742);
  wheels(m, 0.5, 0.34, 0.95, -1.12, [-2.6, 1.6, 2.7]);
  m.box(2.0, 0.16, 0.08, 0, -0.78, -3.54, HEAD);
  m.box(2.2, 0.14, 0.08, 0, -0.95, 3.57, TAIL);
  return done(m);
}

function bus() {
  const m = new Merger();
  m.box(2.5, 2.7, 11, 0, 0.12, 0, WHITE);
  m.box(2.54, 0.95, 9.4, 0, 0.62, 0.55, DARK); // window band
  m.box(2.3, 1.4, 0.08, 0, 0.45, -5.52, DARK); // windscreen
  m.box(1.5, 0.3, 0.06, 0, 1.25, -5.53, 0xffd27a); // destination sign
  m.box(2.54, 0.28, 11.02, 0, -0.55, 0, 0xe8e2d6); // stripe
  m.box(1.7, 0.32, 3.2, 0, 1.62, 0.8, 0xd6d2c8); // roof unit
  m.box(0.9, 1.8, 0.04, 1.26, -0.25, -4.2, DARK); // door
  m.box(0.9, 1.8, 0.04, 1.26, -0.25, 0.6, DARK);
  wheels(m, 0.55, 0.36, 1.08, -1.07, [-3.8, 3.4]);
  m.box(2.2, 0.16, 0.08, 0, -0.8, -5.52, HEAD);
  m.box(2.2, 0.16, 0.08, 0, -0.8, 5.52, TAIL);
  return done(m);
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

/** One InstancedMesh per model plus a shared shadow mesh. */
export class VehicleMeshes {
  readonly meshes = new Map<VehicleModel, THREE.InstancedMesh>();
  readonly shadows: THREE.InstancedMesh;
  private counts = new Map<VehicleModel, number>();
  private m4 = new THREE.Matrix4();
  private q = new THREE.Quaternion();
  private p = new THREE.Vector3();
  private s = new THREE.Vector3();
  private one = new THREE.Vector3(1, 1, 1);
  private up = new THREE.Vector3(0, 1, 0);
  private shadowCount = 0;

  constructor(
    models: VehicleModel[],
    private capacity: number,
    dynamic: boolean,
  ) {
    for (const v of models) {
      // transparent pass at full opacity: drawn after the direction arrow (see Targets)
      const mesh = new THREE.InstancedMesh(v.geometry(), new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true, transparent: true }), capacity);
      mesh.count = 0;
      mesh.renderOrder = CARS_RENDER_ORDER; // over the direction arrow
      mesh.frustumCulled = false;
      if (dynamic) mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      this.meshes.set(v, mesh);
      this.counts.set(v, 0);
    }
    this.shadows = new THREE.InstancedMesh(shadowGeometry(), shadowMaterial(), capacity);
    this.shadows.renderOrder = 1;
    this.shadows.frustumCulled = false;
    if (dynamic) this.shadows.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  }

  /** Reserve an instance slot of a model with a colour; returns slot and shadow index. */
  add(v: VehicleModel, color: number) {
    const mesh = this.meshes.get(v)!;
    const slot = this.counts.get(v)!;
    this.counts.set(v, slot + 1);
    mesh.count = slot + 1;
    mesh.setColorAt(slot, new THREE.Color(color));
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    const shadow = this.shadowCount++;
    this.shadows.count = Math.min(this.capacity, this.shadowCount);
    return { slot, shadow };
  }

  write(v: VehicleModel, slot: number, shadow: number, pos: { x: number; y: number; z: number }, rot: { x: number; y: number; z: number; w: number }) {
    this.q.set(rot.x, rot.y, rot.z, rot.w);
    this.p.set(pos.x, pos.y, pos.z);
    this.m4.compose(this.p, this.q, this.one);
    this.meshes.get(v)!.setMatrixAt(slot, this.m4);
    const yaw = 2 * Math.atan2(rot.y, rot.w);
    this.q.setFromAxisAngle(this.up, yaw);
    this.p.set(pos.x, 0.03, pos.z);
    this.m4.compose(this.p, this.q, shadowScale(v, this.s));
    this.shadows.setMatrixAt(shadow, this.m4);
  }

  flag() {
    for (const m of this.meshes.values()) m.instanceMatrix.needsUpdate = true;
    this.shadows.instanceMatrix.needsUpdate = true;
  }

  addTo(scene: THREE.Scene) {
    for (const m of this.meshes.values()) if (m.count > 0) scene.add(m);
    scene.add(this.shadows);
  }
}
