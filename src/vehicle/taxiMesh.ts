import * as THREE from 'three';
import { palette } from '../config/palette';

export interface TaxiMesh {
  root: THREE.Group; // follows the physics body
  bodyPivot: THREE.Group; // extra visual roll/pitch/heave (Karosserie)
  wheelPivots: THREE.Group[]; // steer (y rotation), positioned per suspension
  wheelSpins: THREE.Group[]; // spin (x rotation)
}

const mat = (color: number, emissive = 0) =>
  new THREE.MeshLambertMaterial({ color, emissive, flatShading: true });

function box(w: number, h: number, d: number, m: THREE.Material, x = 0, y = 0, z = 0) {
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m);
  mesh.position.set(x, y, z);
  return mesh;
}

/**
 * Chunky low-poly yellow cab: squashed body, tall roof, oversized wheels.
 * Forward is −Z. Ground sits at y ≈ −0.8 relative to the chassis origin.
 */
export function buildTaxiMesh(wheelLocal: THREE.Vector3[], wheelRadius: number): TaxiMesh {
  const root = new THREE.Group();
  const bodyPivot = new THREE.Group();
  // Pivot near the floor so roll reads as leaning rather than sliding.
  bodyPivot.position.y = -0.35;
  root.add(bodyPivot);
  const body = new THREE.Group();
  body.position.y = 0.35;
  bodyPivot.add(body);

  const yellow = mat(palette.taxi);
  const dark = mat(palette.trim);
  const glass = mat(0x2d3346);
  const chrome = mat(0xd9d4c7);
  const light = mat(0xfff6d8, 0x6b6040);
  const tail = mat(0xff4a4a, 0x401010);
  const sign = mat(0xfff3c4, 0x3a3010);

  // lower body with slightly bulged wheel arches
  body.add(box(1.84, 0.62, 4.5, yellow, 0, -0.13, 0));
  body.add(box(1.9, 0.22, 1.1, yellow, 0, -0.2, -1.42));
  body.add(box(1.9, 0.22, 1.1, yellow, 0, -0.2, 1.38));
  // hood & trunk slopes (low poly wedges)
  const hood = box(1.7, 0.08, 1.2, yellow, 0, 0.2, -1.55);
  hood.rotation.x = -0.06;
  body.add(hood);
  // cabin
  body.add(box(1.62, 0.5, 2.2, yellow, 0, 0.43, 0.2));
  // windows: windscreen, rear, side bands
  const wind = box(1.5, 0.44, 0.06, glass, 0, 0.43, -0.92);
  wind.rotation.x = -0.35;
  body.add(wind);
  const rear = box(1.5, 0.42, 0.06, glass, 0, 0.43, 1.32);
  rear.rotation.x = 0.3;
  body.add(rear);
  body.add(box(1.64, 0.32, 1.9, glass, 0, 0.47, 0.2));
  // pillar between doors
  body.add(box(1.66, 0.34, 0.12, yellow, 0, 0.47, 0.15));
  // side stripe (plain dark band, no checker pattern)
  body.add(box(1.86, 0.08, 3.6, dark, 0, -0.05, 0));
  // bumpers
  body.add(box(1.9, 0.18, 0.18, chrome, 0, -0.38, -2.28));
  body.add(box(1.9, 0.18, 0.18, chrome, 0, -0.38, 2.28));
  // lights
  body.add(box(0.36, 0.16, 0.05, light, -0.62, -0.08, -2.26));
  body.add(box(0.36, 0.16, 0.05, light, 0.62, -0.08, -2.26));
  body.add(box(0.3, 0.14, 0.05, tail, -0.66, -0.08, 2.26));
  body.add(box(0.3, 0.14, 0.05, tail, 0.66, -0.08, 2.26));
  // roof sign
  body.add(box(0.72, 0.24, 0.32, sign, 0, 0.8, 0.15));
  body.add(box(0.76, 0.05, 0.36, dark, 0, 0.67, 0.15));

  // wheels
  const tireGeo = new THREE.CylinderGeometry(wheelRadius, wheelRadius, 0.34, 10);
  tireGeo.rotateZ(Math.PI / 2);
  const hubGeo = new THREE.CylinderGeometry(wheelRadius * 0.5, wheelRadius * 0.5, 0.36, 6);
  hubGeo.rotateZ(Math.PI / 2);
  const tireMat = mat(palette.tire);
  const hubMat = mat(0xb8b2a6);
  const wheelPivots: THREE.Group[] = [];
  const wheelSpins: THREE.Group[] = [];
  for (const p of wheelLocal) {
    const pivot = new THREE.Group();
    pivot.position.copy(p);
    const spin = new THREE.Group();
    spin.add(new THREE.Mesh(tireGeo, tireMat));
    spin.add(new THREE.Mesh(hubGeo, hubMat));
    pivot.add(spin);
    root.add(pivot);
    wheelPivots.push(pivot);
    wheelSpins.push(spin);
  }

  return { root, bodyPivot, wheelPivots, wheelSpins };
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
