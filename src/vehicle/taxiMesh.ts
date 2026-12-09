import * as THREE from 'three';
import { ConvexGeometry } from 'three/examples/jsm/geometries/ConvexGeometry.js';
import { palette } from '../config/palette';

export interface TaxiMesh {
  root: THREE.Group; // follows the physics body
  bodyPivot: THREE.Group; // extra visual roll/pitch/heave (Karosserie)
  wheelPivots: THREE.Group[]; // steer (y rotation), positioned per suspension
  wheelSpins: THREE.Group[]; // spin (x rotation)
}

/** Pivot height of the body sway (≈ wheel centre height), relative to the chassis origin. */
export const BODY_PIVOT_Y = -0.36;

const mat = (color: number, emissive = 0) => new THREE.MeshLambertMaterial({ color, emissive, flatShading: true });

const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);

/** Convex faceted solid, symmetric in x: give the right-hand points (x ≥ 0) only. */
function hull(rightSide: [number, number, number][], m: THREE.Material) {
  const pts: THREE.Vector3[] = [];
  for (const [x, y, z] of rightSide) {
    pts.push(V(x, y, z));
    if (x !== 0) pts.push(V(-x, y, z));
  }
  return new THREE.Mesh(new ConvexGeometry(pts), m);
}

function box(w: number, h: number, d: number, m: THREE.Material, x = 0, y = 0, z = 0) {
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m);
  mesh.position.set(x, y, z);
  return mesh;
}

/**
 * Chunky faceted toy cab: narrow body on a wide stance, oversized wheels that sit
 * outside the body with their own mudguards. Because nothing of the body hangs
 * over the wheels, the strong visual body roll never cuts through a tyre.
 * Forward is −Z. Ground sits at y ≈ −0.8 relative to the chassis origin.
 *
 * Clearance budget: body half-width ≤ 0.6, max roll ≈ 12.6° around BODY_PIVOT_Y
 * shifts the lower body ≤ 0.11 sideways → 0.71; a front wheel at x = 1.12 steered
 * 35° reaches in to ≈ 0.73.
 */
export function buildTaxiMesh(wheelLocal: THREE.Vector3[], wheelRadius: number, wheelVisualX: [number, number]): TaxiMesh {
  const root = new THREE.Group();
  const bodyPivot = new THREE.Group();
  bodyPivot.position.y = BODY_PIVOT_Y;
  root.add(bodyPivot);
  const body = new THREE.Group();
  body.position.y = -BODY_PIVOT_Y;
  bodyPivot.add(body);

  const yellow = mat(palette.taxi);
  const dark = mat(palette.trim);
  const glass = mat(0x2d3346);
  const chrome = mat(0xd9d4c7);
  const light = mat(0xfff6d8, 0x7a6d48);
  const tail = mat(0xff4a4a, 0x401010);
  const sign = mat(0xfff3c4, 0x4a3e14);

  // lower hull: chamfered, sloped hood, flat deck
  body.add(
    hull(
      [
        [0.52, -0.44, -2.05],
        [0.52, -0.44, 2.0],
        [0.6, -0.18, -2.22],
        [0.6, -0.18, 2.16],
        [0.54, 0.08, -2.12], // hood front edge (lower = sloped hood)
        [0.56, 0.2, -0.85],
        [0.56, 0.2, 2.02],
      ],
      yellow,
    ),
  );
  // dark belt stripe as a slightly larger thin hull
  body.add(
    hull(
      [
        [0.605, -0.22, -2.2],
        [0.605, -0.22, 2.14],
        [0.605, -0.14, -2.21],
        [0.605, -0.14, 2.15],
      ],
      dark,
    ),
  );
  // cabin glass (trapezoid), then roof slab and pillars in yellow
  body.add(
    hull(
      [
        [0.54, 0.19, -0.8],
        [0.54, 0.19, 1.25],
        [0.46, 0.56, -0.35],
        [0.46, 0.56, 0.95],
      ],
      glass,
    ),
  );
  body.add(
    hull(
      [
        [0.5, 0.55, -0.42],
        [0.5, 0.55, 1.0],
        [0.46, 0.65, -0.36],
        [0.46, 0.65, 0.95],
      ],
      yellow,
    ),
  );
  const bPillar = hull(
    [
      [0.55, 0.19, 0.12],
      [0.55, 0.19, 0.3],
      [0.47, 0.56, 0.12],
      [0.47, 0.56, 0.3],
    ],
    yellow,
  );
  body.add(bPillar);

  // bumpers (full width – they sit fore/aft of the wheels)
  body.add(box(1.5, 0.16, 0.16, chrome, 0, -0.36, -2.28));
  body.add(box(1.5, 0.16, 0.16, chrome, 0, -0.36, 2.24));
  // lights
  body.add(box(0.3, 0.14, 0.06, light, -0.36, -0.08, -2.2));
  body.add(box(0.3, 0.14, 0.06, light, 0.36, -0.08, -2.2));
  body.add(box(0.26, 0.12, 0.06, tail, -0.4, -0.06, 2.15));
  body.add(box(0.26, 0.12, 0.06, tail, 0.4, -0.06, 2.15));
  // roof sign: small trapezoid
  body.add(
    hull(
      [
        [0.32, 0.65, 0.0],
        [0.32, 0.65, 0.34],
        [0.28, 0.88, 0.04],
        [0.28, 0.88, 0.3],
      ],
      sign,
    ),
  );

  // wheels: 8-sided tyres, 5-sided hubs, mudguards that ride with the wheel
  const tireGeo = new THREE.CylinderGeometry(wheelRadius, wheelRadius, 0.34, 8);
  tireGeo.rotateZ(Math.PI / 2);
  const hubGeo = new THREE.CylinderGeometry(wheelRadius * 0.48, wheelRadius * 0.48, 0.36, 5);
  hubGeo.rotateZ(Math.PI / 2);
  const tireMat = mat(palette.tire);
  const hubMat = mat(0xb8b2a6);
  const wheelPivots: THREE.Group[] = [];
  const wheelSpins: THREE.Group[] = [];
  wheelLocal.forEach((p, i) => {
    const front = i < 2;
    const pivot = new THREE.Group();
    pivot.position.set(Math.sign(p.x) * wheelVisualX[front ? 0 : 1], p.y, p.z);
    const spin = new THREE.Group();
    spin.add(new THREE.Mesh(tireGeo, tireMat));
    spin.add(new THREE.Mesh(hubGeo, hubMat));
    pivot.add(spin);
    pivot.add(buildMudguard(wheelRadius, yellow));
    root.add(pivot);
    wheelPivots.push(pivot);
    wheelSpins.push(spin);
  });

  return { root, bodyPivot, wheelPivots, wheelSpins };
}

/** Three flat segments arching over the tyre (does not spin, steers with the wheel). */
function buildMudguard(r: number, m: THREE.Material) {
  const g = new THREE.Group();
  const rr = r + 0.1;
  const seg = (angle: number, len: number) => {
    const s = box(0.4, 0.06, len, m);
    s.position.set(0, Math.cos(angle) * rr, -Math.sin(angle) * rr);
    s.rotation.x = -angle;
    g.add(s);
  };
  seg(0, 0.42);
  seg(0.75, 0.4);
  seg(-0.75, 0.4);
  return g;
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
