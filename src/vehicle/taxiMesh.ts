import * as THREE from 'three';
import { ConvexGeometry } from 'three/examples/jsm/geometries/ConvexGeometry.js';
import { palette } from '../config/palette';

/** A rear door that can swing open (hinge at its front edge). */
export interface TaxiDoor {
  pivot: THREE.Group;
  /** −1 left, +1 right */
  side: number;
  /** body-space point on the pavement just outside the door (where passengers get in) */
  center: THREE.Vector3;
  /** fully open angle (rad) */
  maxAngle: number;
}

export interface TaxiMesh {
  root: THREE.Group; // follows the physics body
  bodyPivot: THREE.Group; // extra visual roll/pitch/heave (Karosserie)
  body: THREE.Group; // body geometry inside the pivot
  wheelPivots: THREE.Group[]; // steer (y rotation), positioned per suspension
  wheelSpins: THREE.Group[]; // spin (x rotation)
  /** body paint (garage colour) */
  paint: THREE.MeshLambertMaterial | THREE.MeshPhongMaterial;
  /** underside of the wheel wells in body space (wheels are clamped below it) */
  wellTop: number;
  /** body colour of the chosen design (else the vehicle's colour from cars.ts) */
  paintColor?: number;
  /** rear doors that open for passengers (none on the older models) */
  doors?: TaxiDoor[];
}

/** Pivot height of the body sway (≈ wheel centre height), relative to the chassis origin. */
export const BODY_PIVOT_Y = -0.36;

export const mat = (color: number, emissive = 0) => new THREE.MeshLambertMaterial({ color, emissive, flatShading: true });
/** Glossy faceted material (paint, glass, chrome): each facet catches its own sun highlight. */
export const gloss = (color: number, specular: number, shininess: number) =>
  new THREE.MeshPhongMaterial({ color, specular, shininess, flatShading: true });

/** Convex hull of the points (mirrored to −x unless `mirror` is false). */
export function hull(pts: [number, number, number][], m: THREE.Material, mirror = true) {
  const v: THREE.Vector3[] = [];
  for (const [x, y, z] of pts) {
    v.push(new THREE.Vector3(x, y, z));
    if (mirror && x !== 0) v.push(new THREE.Vector3(-x, y, z));
  }
  return new THREE.Mesh(new ConvexGeometry(v), m);
}

export function box(w: number, h: number, d: number, m: THREE.Material, x = 0, y = 0, z = 0) {
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m);
  mesh.position.set(x, y, z);
  return mesh;
}

/** Soft round blob shadow (no shadow maps). */
export function buildBlobShadow(width: number, length: number): THREE.Mesh {
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const g = c.getContext('2d')!;
  const grad = g.createRadialGradient(32, 32, 4, 32, 32, 32);
  grad.addColorStop(0, 'rgba(0,0,0,0.75)');
  grad.addColorStop(1, 'rgba(0,0,0,0)');
  g.fillStyle = grad;
  g.fillRect(0, 0, 64, 64);
  const tex = new THREE.CanvasTexture(c);
  const m = new THREE.MeshBasicMaterial({
    map: tex,
    transparent: true,
    depthWrite: false,
    color: palette.shadow,
  });
  const geo = new THREE.PlaneGeometry(width, length);
  geo.rotateX(-Math.PI / 2);
  const mesh = new THREE.Mesh(geo, m);
  mesh.renderOrder = 1;
  return mesh;
}
