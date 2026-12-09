import * as THREE from 'three';
import { ConvexGeometry } from 'three/examples/jsm/geometries/ConvexGeometry.js';
import { palette } from '../config/palette';

export interface TaxiMesh {
  root: THREE.Group; // follows the physics body
  bodyPivot: THREE.Group; // extra visual roll/pitch/heave (Karosserie)
  body: THREE.Group; // body geometry inside the pivot
  wheelPivots: THREE.Group[]; // steer (y rotation), positioned per suspension
  wheelSpins: THREE.Group[]; // spin (x rotation)
  /** body paint (garage colour) */
  paint: THREE.MeshLambertMaterial;
  /** underside of the wheel wells in body space (wheels are clamped below it) */
  wellTop: number;
}

/** Pivot height of the body sway (≈ wheel centre height), relative to the chassis origin. */
export const BODY_PIVOT_Y = -0.36;
/** Underside of the wheel-well roof in body space. Wheels are clamped below it. */
export const WELL_TOP_Y = 0.16;
/** Half length of each wheel-well opening (room for a 35° steered front wheel). */
const WELL_HALF = 0.56;

export const mat = (color: number, emissive = 0) => new THREE.MeshLambertMaterial({ color, emissive, flatShading: true });

/** Convex faceted solid. Points are given for x ≥ 0; with `mirror` they are mirrored to −x. */
export function hull(pts: [number, number, number][], m: THREE.Material, mirror = true) {
  const v: THREE.Vector3[] = [];
  for (const [x, y, z] of pts) {
    v.push(new THREE.Vector3(x, y, z));
    if (mirror && x !== 0) v.push(new THREE.Vector3(-x, y, z));
  }
  return new THREE.Mesh(new ConvexGeometry(v), m);
}

/** One side piece (x from xi to xo), mirrored to the other side as a second mesh. */
export function sidePair(pts: [number, number, number][], m: THREE.Material, parent: THREE.Object3D) {
  parent.add(hull(pts, m, false));
  parent.add(hull(pts.map(([x, y, z]) => [-x, y, z] as [number, number, number]), m, false));
}

export function box(w: number, h: number, d: number, m: THREE.Material, x = 0, y = 0, z = 0) {
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m);
  mesh.position.set(x, y, z);
  return mesh;
}

/**
 * Classic boxy yellow-cab sedan in faceted low poly: long hood, upright cabin,
 * roof sign, dark side stripe, chrome bumpers, oversized wheels in real wheel wells.
 * The wells are cut out of the side panels, so when the body rolls and pitches
 * the tyres tuck into the wells instead of cutting through the sheet metal.
 * Forward is −Z. Ground sits at y ≈ −0.8 relative to the chassis origin.
 */
export function buildTaxiMesh(wheelLocal: THREE.Vector3[], wheelRadius: number, london = false): TaxiMesh {
  const root = new THREE.Group();
  const bodyPivot = new THREE.Group();
  bodyPivot.position.y = BODY_PIVOT_Y;
  root.add(bodyPivot);
  const body = new THREE.Group();
  body.position.y = -BODY_PIVOT_Y;
  bodyPivot.add(body);

  const yellow = mat(london ? 0x1e1e24 : palette.taxi);
  const dark = mat(palette.trim);
  const well = mat(0x1d1b22);
  const glass = mat(0x2d3346);
  const chrome = mat(0xd9d4c7);
  const light = mat(0xfff6d8, 0x7a6d48);
  const tail = mat(0xff4a4a, 0x401010);
  const sign = london ? mat(0xffb23a, 0x6a3a08) : mat(0xfff3c4, 0x4a3e14);

  const zF = wheelLocal[0].z; // front axle
  const zR = wheelLocal[2].z; // rear axle
  const fA = zF - WELL_HALF; // front well, front edge
  const fB = zF + WELL_HALF;
  const rA = zR - WELL_HALF;
  const rB = zR + WELL_HALF;
  const XI = 0.5; // inner core half-width (wheels' inner faces sit outside it)
  const XO = 0.93; // outer body half-width
  const bot = -0.42;
  const deck = 0.26;
  const zFront = london ? -2.12 : -2.24;
  const zBack = london ? 2.06 : 2.18;

  // dark core: the inside of the wheel wells
  body.add(hull([[XI, bot + 0.04, zFront + 0.1], [XI, bot + 0.04, zBack - 0.1], [XI, WELL_TOP_Y + 0.02, zFront + 0.15], [XI, WELL_TOP_Y + 0.02, zBack - 0.15]], well));

  // side panels between and outside the wells, slanted edges = low-poly arches
  const slope = 0.14;
  const panel = (z0: number, z1: number, cut0: boolean, cut1: boolean) =>
    sidePair(
      [
        [XI, bot, z0 + (cut0 ? slope : 0)],
        [XO, bot, z0 + (cut0 ? slope : 0)],
        [XI, bot, z1 - (cut1 ? slope : 0)],
        [XO, bot, z1 - (cut1 ? slope : 0)],
        [XI, WELL_TOP_Y, z0],
        [XO, WELL_TOP_Y, z0],
        [XI, WELL_TOP_Y, z1],
        [XO, WELL_TOP_Y, z1],
      ],
      yellow,
      body,
    );
  panel(zFront + 0.12, fA, false, true);
  panel(fB, rA, true, true);
  panel(rB, zBack - 0.1, true, false);

  // upper body (deck slab above the wells): full width, chamfered, sloped hood front
  body.add(
    hull(
      [
        [XO, WELL_TOP_Y, zFront + 0.12],
        [XO, WELL_TOP_Y, zBack - 0.1],
        [XO - 0.06, deck, zFront + 0.3],
        [XO - 0.04, deck, zBack - 0.16],
        [XO - 0.12, WELL_TOP_Y - 0.05, zFront],
        [XO - 0.12, WELL_TOP_Y - 0.05, zBack],
      ],
      yellow,
    ),
  );
  // front and rear ends below the deck (grille / trunk face)
  body.add(hull([[XO - 0.12, bot + 0.06, zFront], [XO - 0.12, WELL_TOP_Y - 0.05, zFront], [XO, bot, zFront + 0.12], [XO, WELL_TOP_Y, zFront + 0.12]], yellow));
  body.add(hull([[XO - 0.12, bot + 0.06, zBack], [XO - 0.12, WELL_TOP_Y - 0.05, zBack], [XO, bot, zBack - 0.1], [XO, WELL_TOP_Y, zBack - 0.1]], yellow));

  // side stripe (plain dark band, no checker pattern; chrome on the London cab) on the middle panel and fenders
  sidePair([[XO, -0.06, fB + 0.02], [XO + 0.015, -0.06, fB + 0.02], [XO, 0.02, fB], [XO + 0.015, 0.02, fB], [XO, -0.06, rA - 0.02], [XO + 0.015, -0.06, rA - 0.02], [XO, 0.02, rA], [XO + 0.015, 0.02, rA]], london ? chrome : dark, body);

  if (london) {
    // tall upright cabin with a high, long roof (room for a top hat)
    body.add(hull([[0.8, deck, -0.72], [0.8, deck, 1.32], [0.74, 0.92, -0.52], [0.74, 0.92, 1.22]], glass));
    body.add(hull([[0.78, 0.9, -0.6], [0.78, 0.9, 1.28], [0.7, 1.04, -0.5], [0.7, 1.04, 1.18]], yellow));
    sidePair([[0.795, deck, 0.2], [0.815, deck, 0.2], [0.795, deck, 0.38], [0.815, deck, 0.38], [0.74, 0.91, 0.22], [0.76, 0.91, 0.22], [0.74, 0.91, 0.38], [0.76, 0.91, 0.38]], yellow, body);
  } else {
    // cabin: glass trapezoid with yellow roof and B-pillar
    body.add(hull([[0.8, deck, -0.78], [0.8, deck, 1.25], [0.68, 0.62, -0.3], [0.68, 0.62, 0.95]], glass));
    body.add(hull([[0.72, 0.6, -0.36], [0.72, 0.6, 1.0], [0.66, 0.7, -0.28], [0.66, 0.7, 0.94]], yellow));
    sidePair([[0.795, deck, 0.12], [0.815, deck, 0.12], [0.795, deck, 0.3], [0.815, deck, 0.3], [0.68, 0.61, 0.14], [0.7, 0.61, 0.14], [0.68, 0.61, 0.3], [0.7, 0.61, 0.3]], yellow, body);
  }
  // belt line under the windows
  body.add(hull([[0.82, deck - 0.01, -0.8], [0.82, deck - 0.01, 1.27], [0.81, deck + 0.06, -0.76], [0.81, deck + 0.06, 1.24]], yellow));

  // bumpers, grille, lights
  body.add(box(1.92, 0.16, 0.16, chrome, 0, -0.34, zFront - 0.05));
  body.add(box(1.92, 0.16, 0.16, chrome, 0, -0.34, zBack + 0.05));
  if (london) body.add(box(0.62, 0.34, 0.06, chrome, 0, -0.02, zFront - 0.02)); // tall upright grille
  else body.add(box(0.8, 0.16, 0.05, dark, 0, -0.1, zFront - 0.01));
  body.add(box(0.3, 0.15, 0.05, light, -0.6, -0.08, zFront - 0.01));
  body.add(box(0.3, 0.15, 0.05, light, 0.6, -0.08, zFront - 0.01));
  body.add(box(0.26, 0.13, 0.05, tail, -0.62, -0.06, zBack + 0.01));
  body.add(box(0.26, 0.13, 0.05, tail, 0.62, -0.06, zBack + 0.01));
  // roof sign (London: small amber lamp at the front of the roof)
  const signMesh = london
    ? hull([[0.24, 1.04, -0.46], [0.24, 1.04, -0.26], [0.19, 1.17, -0.44], [0.19, 1.17, -0.28]], sign)
    : hull([[0.36, 0.7, 0.12], [0.36, 0.7, 0.44], [0.3, 0.94, 0.16], [0.3, 0.94, 0.4]], sign);
  signMesh.userData.sign = true;
  body.add(signMesh);

  // wheels: 8-sided tyres, 5-sided hubs
  const tireGeo = new THREE.CylinderGeometry(wheelRadius, wheelRadius, 0.32, 8);
  tireGeo.rotateZ(Math.PI / 2);
  const hubGeo = new THREE.CylinderGeometry(wheelRadius * 0.48, wheelRadius * 0.48, 0.34, 5);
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

  return { root, bodyPivot, body, wheelPivots, wheelSpins, paint: yellow, wellTop: WELL_TOP_Y };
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
