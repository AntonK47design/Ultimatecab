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
  /** rear doors that open for passengers (none on the older models) */
  doors?: TaxiDoor[];
}

/** Pivot height of the body sway (≈ wheel centre height), relative to the chassis origin. */
export const BODY_PIVOT_Y = -0.36;
/** Underside of the wheel-well roof in body space. Wheels are clamped below it. */
export const WELL_TOP_Y = 0.16;
/** Half length of each wheel-well opening (room for a 35° steered front wheel). */
const WELL_HALF = 0.56;

export const mat = (color: number, emissive = 0) => new THREE.MeshLambertMaterial({ color, emissive, flatShading: true });
/** Glossy faceted material (paint, glass, chrome): each facet catches its own sun highlight. */
export const gloss = (color: number, specular: number, shininess: number) =>
  new THREE.MeshPhongMaterial({ color, specular, shininess, flatShading: true });

/** "TAXI" lettering for the roof sign, drawn once. */
let signTex: THREE.CanvasTexture | null = null;
function signTexture() {
  if (signTex) return signTex;
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 40;
  const g = c.getContext('2d')!;
  g.fillStyle = '#fff3c4';
  g.fillRect(0, 0, 128, 40);
  g.fillStyle = '#2b2733';
  g.font = '900 30px Nunito, Arial Black, sans-serif';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText('TAXI', 64, 22);
  signTex = new THREE.CanvasTexture(c);
  signTex.colorSpace = THREE.SRGBColorSpace;
  signTex.anisotropy = 4;
  return signTex;
}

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

  const yellow = gloss(london ? 0x1e1e24 : palette.taxi, 0x3a3630, 28);
  const dark = mat(palette.trim);
  const well = mat(0x1d1b22);
  const glass = gloss(0x2d3346, 0x8a9ab0, 70);
  const chrome = gloss(0xd9d4c7, 0x9a968e, 50);
  const light = mat(0xfff6d8, 0x7a6d48);
  const tail = mat(0xff4a4a, 0x401010);
  const amber = mat(0xffa53a, 0x5a2e08);
  const plate = mat(0xf2eee4);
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
  // belt line under the windows, with a thin chrome trim
  body.add(hull([[0.82, deck - 0.01, -0.8], [0.82, deck - 0.01, 1.27], [0.81, deck + 0.06, -0.76], [0.81, deck + 0.06, 1.24]], yellow));
  sidePair([[0.815, deck + 0.055, -0.74], [0.83, deck + 0.055, -0.74], [0.815, deck + 0.075, -0.74], [0.83, deck + 0.075, -0.74], [0.815, deck + 0.055, 1.22], [0.83, deck + 0.055, 1.22], [0.815, deck + 0.075, 1.22], [0.83, deck + 0.075, 1.22]], chrome, body);

  // door seams and handles on the middle panel, side mirrors at the windscreen
  const seam = (z: number) =>
    sidePair([[XO, bot + 0.08, z], [XO + 0.012, bot + 0.08, z], [XO, bot + 0.08, z + 0.025], [XO + 0.012, bot + 0.08, z + 0.025], [XO - 0.02, deck, z], [XO - 0.008, deck, z], [XO - 0.02, deck, z + 0.025], [XO - 0.008, deck, z + 0.025]], well, body);
  const doors = london ? [fB + 0.08, 0.5] : [fB + 0.06, 0.28, rA - 0.06];
  doors.forEach(seam);
  for (const z of london ? [0.36] : [0.12, 0.62]) for (const s of [-1, 1]) body.add(box(0.03, 0.035, 0.12, chrome, s * (XO + 0.01), 0.16, z));
  for (const s of [-1, 1]) {
    body.add(box(0.06, 0.05, 0.05, dark, s * 0.84, deck + 0.08, -0.66));
    body.add(box(0.12, 0.1, 0.05, dark, s * 0.92, deck + 0.1, -0.66));
  }

  // bumpers, grille, lights
  body.add(box(1.92, 0.16, 0.16, chrome, 0, -0.34, zFront - 0.05));
  body.add(box(1.92, 0.16, 0.16, chrome, 0, -0.34, zBack + 0.05));
  if (london) body.add(box(0.62, 0.34, 0.06, chrome, 0, -0.02, zFront - 0.02)); // tall upright grille
  else body.add(box(0.8, 0.16, 0.05, dark, 0, -0.1, zFront - 0.01));
  if (!london) for (const y of [-0.13, -0.07]) body.add(box(0.74, 0.018, 0.02, chrome, 0, y, zFront - 0.04)); // grille bars
  body.add(box(0.3, 0.15, 0.05, light, -0.6, -0.08, zFront - 0.01));
  body.add(box(0.3, 0.15, 0.05, light, 0.6, -0.08, zFront - 0.01));
  body.add(box(0.12, 0.08, 0.05, amber, -0.83, -0.08, zFront + 0.04));
  body.add(box(0.12, 0.08, 0.05, amber, 0.83, -0.08, zFront + 0.04));
  body.add(box(0.3, 0.18, 0.05, tail, -0.6, -0.06, zBack + 0.01));
  body.add(box(0.3, 0.18, 0.05, tail, 0.6, -0.06, zBack + 0.01));
  // rear: licence plate and the trunk lid's gap
  body.add(box(0.42, 0.13, 0.03, plate, 0, -0.1, zBack + 0.02));
  body.add(box(1.5, 0.018, 0.02, well, 0, WELL_TOP_Y - 0.06, zBack + 0.005));
  // roof sign (London: small amber lamp at the front of the roof)
  const signMesh = london
    ? hull([[0.24, 1.04, -0.46], [0.24, 1.04, -0.26], [0.19, 1.17, -0.44], [0.19, 1.17, -0.28]], sign)
    : hull([[0.36, 0.7, 0.12], [0.36, 0.7, 0.44], [0.3, 0.94, 0.16], [0.3, 0.94, 0.4]], sign);
  signMesh.userData.sign = true;
  // origin at the middle of its base (the damage code tilts it about that point)
  const sb = (signMesh.geometry.computeBoundingBox(), signMesh.geometry.boundingBox!);
  const base = new THREE.Vector3((sb.min.x + sb.max.x) / 2, sb.min.y, (sb.min.z + sb.max.z) / 2);
  signMesh.geometry.translate(-base.x, -base.y, -base.z);
  signMesh.position.copy(base);
  body.add(signMesh);
  // lettering on the front and back faces
  const sw = london ? 0.34 : 0.56;
  const sh = london ? 0.1 : 0.17;
  const signH = sb.max.y - sb.min.y;
  const halfD = (sb.max.z - sb.min.z) / 2;
  const tilt = Math.atan2(london ? 0.02 : 0.04, signH);
  const letters = new THREE.MeshBasicMaterial({ map: signTexture() });
  for (const s of [-1, 1]) {
    const p = new THREE.Mesh(new THREE.PlaneGeometry(sw, sh), letters);
    p.position.set(0, signH * 0.5, s * (halfD - (london ? 0.01 : 0.02)) + s * 0.006);
    p.rotation.set(-s * tilt, s < 0 ? Math.PI : 0, 0);
    p.userData.noDent = true;
    signMesh.add(p);
  }

  // wheels: 12-sided tyres with a bevelled shoulder, dark rims, 6-sided chrome hubcaps
  const tireGeo = new THREE.CylinderGeometry(wheelRadius * 0.93, wheelRadius * 0.93, 0.34, 12);
  tireGeo.rotateZ(Math.PI / 2);
  const treadGeo = new THREE.CylinderGeometry(wheelRadius, wheelRadius, 0.26, 12);
  treadGeo.rotateZ(Math.PI / 2);
  const rimGeo = new THREE.CylinderGeometry(wheelRadius * 0.62, wheelRadius * 0.62, 0.35, 12);
  rimGeo.rotateZ(Math.PI / 2);
  const hubGeo = new THREE.CylinderGeometry(wheelRadius * 0.42, wheelRadius * 0.42, 0.37, 6);
  hubGeo.rotateZ(Math.PI / 2);
  const tireMat = mat(palette.tire);
  const rimMat = mat(0x4a4752);
  const hubMat = gloss(0xc9c3b6, 0xb0aaa0, 60);
  const wheelPivots: THREE.Group[] = [];
  const wheelSpins: THREE.Group[] = [];
  for (const p of wheelLocal) {
    const pivot = new THREE.Group();
    pivot.position.copy(p);
    const spin = new THREE.Group();
    spin.add(new THREE.Mesh(tireGeo, tireMat));
    spin.add(new THREE.Mesh(treadGeo, tireMat));
    spin.add(new THREE.Mesh(rimGeo, rimMat));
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
