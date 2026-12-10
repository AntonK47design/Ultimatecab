import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { palette } from '../config/palette';
import type { CabDesign, P } from './cabDesigns';
import { BODY_PIVOT_Y, gloss, mat, type TaxiDoor, type TaxiMesh } from './taxiMesh';

/**
 * Builds a taxi from a CabDesign.
 *
 * The body is ONE piece: the side silhouette (with the wheel arches cut out) is extruded across
 * the car's width with rounded edges, then the greenhouse is narrowed towards the roof and the
 * corners are rounded in plan view. No stacked slabs, so nothing overlaps.
 * Windows, doors, stripes and trim sit a few millimetres proud of that surface.
 * The rear doors hang on hinge groups and can swing open (see Taxi.updateDoors).
 * Forward is −Z, ground at y ≈ −0.8 (same frame as the original taxi mesh).
 */

// ------------------------------------------------------------------ shared textures

const texCache = new Map<string, THREE.CanvasTexture>();
function canvasTex(key: string, w: number, h: number, draw: (g: CanvasRenderingContext2D) => void, nearest = false) {
  let t = texCache.get(key);
  if (t) return t;
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  draw(c.getContext('2d')!);
  t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  if (nearest) t.magFilter = THREE.NearestFilter;
  t.wrapS = THREE.RepeatWrapping;
  texCache.set(key, t);
  return t;
}

/** two rows of black and white squares; one texture repeat = 4 squares */
const checkerTex = () =>
  canvasTex(
    'checker',
    64,
    32,
    (g) => {
      for (let i = 0; i < 4; i++)
        for (let j = 0; j < 2; j++) {
          g.fillStyle = (i + j) % 2 ? '#f4f1e8' : '#1d1b22';
          g.fillRect(i * 16, j * 16, 16, 16);
        }
    },
    true,
  );

function signTex(text: string, bg: string, fg: string) {
  return canvasTex('sign:' + text + bg, 256, 64, (g) => {
    g.fillStyle = bg;
    g.fillRect(0, 0, 256, 64);
    g.fillStyle = fg;
    g.font = '900 46px Nunito, Arial Black, sans-serif';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText(text, 128, 35);
  });
}

// ------------------------------------------------------------------ geometry helpers

const smooth = (a: number, b: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/** Flat-shaded, non-indexed triangle soup with normals and uvs. */
function triGeo(pos: number[], uv?: number[]) {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv ?? new Array((pos.length / 3) * 2).fill(0), 2));
  g.computeVertexNormals();
  return g;
}

/** Mirror a right-side (x > 0) part to the left side, keeping its faces pointing outwards. */
function mirrorX(src: THREE.BufferGeometry) {
  const g = (src.index ? src.toNonIndexed() : src.clone()) as THREE.BufferGeometry;
  const p = g.getAttribute('position') as THREE.BufferAttribute;
  for (let i = 0; i < p.count; i++) p.setX(i, -p.getX(i));
  // swap the 2nd and 3rd vertex of every triangle (winding)
  for (const name of Object.keys(g.attributes)) {
    const a = g.getAttribute(name) as THREE.BufferAttribute;
    const n = a.itemSize;
    const arr = a.array as Float32Array;
    for (let t = 0; t < a.count; t += 3) {
      for (let k = 0; k < n; k++) {
        const i1 = (t + 1) * n + k;
        const i2 = (t + 2) * n + k;
        const tmp = arr[i1];
        arr[i1] = arr[i2];
        arr[i2] = tmp;
      }
    }
  }
  g.computeVertexNormals();
  return g;
}

/** Signed area of a polygon in (z, y). */
const area = (poly: P[]) => poly.reduce((s, [z, y], i) => s + z * poly[(i + 1) % poly.length][1] - poly[(i + 1) % poly.length][0] * y, 0) / 2;

/** Sutherland–Hodgman: keep the part of a convex polygon with p[axis] ≥ v (keepGreater) or ≤ v. */
function clip(poly: P[], axis: 0 | 1, v: number, keepGreater: boolean): P[] {
  const out: P[] = [];
  const inside = (p: P) => (keepGreater ? p[axis] >= v : p[axis] <= v);
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i];
    const b = poly[(i + 1) % poly.length];
    const ia = inside(a);
    const ib = inside(b);
    if (ia) out.push(a);
    if (ia !== ib) {
      const t = (v - a[axis]) / (b[axis] - a[axis]);
      out.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]);
    }
  }
  return out;
}

/** Shrink a convex polygon: each edge moves inwards by margin(edge). Negative margins grow it. */
function inset(poly: P[], margin: (a: P, b: P, cz: number, cy: number) => number): P[] {
  const ccw = area(poly) > 0;
  const n = poly.length;
  const cz = poly.reduce((s, p) => s + p[0], 0) / n;
  const cy = poly.reduce((s, p) => s + p[1], 0) / n;
  const lines = poly.map((a, i) => {
    const b = poly[(i + 1) % n];
    const ez = b[0] - a[0];
    const ey = b[1] - a[1];
    const l = Math.hypot(ez, ey);
    // inward normal
    const nz = (ccw ? -ey : ey) / l;
    const ny = (ccw ? ez : -ez) / l;
    const m = margin(a, b, cz, cy);
    return { pz: a[0] + nz * m, py: a[1] + ny * m, dz: ez / l, dy: ey / l };
  });
  return lines.map((L1, i) => {
    const L0 = lines[(i - 1 + n) % n];
    const den = L0.dz * L1.dy - L0.dy * L1.dz;
    if (Math.abs(den) < 1e-6) return [L1.pz, L1.py] as P;
    const t = ((L1.pz - L0.pz) * L1.dy - (L1.py - L0.py) * L1.dz) / den;
    return [L0.pz + L0.dz * t, L0.py + L0.dy * t] as P;
  });
}

/** Collects parts per material and merges them into one mesh each (few draw calls). */
class Bucket {
  private m = new Map<THREE.Material, THREE.BufferGeometry[]>();
  add(material: THREE.Material, g: THREE.BufferGeometry, both = false) {
    const list = this.m.get(material) ?? [];
    const ng = g.index ? g.toNonIndexed() : g;
    for (const k of Object.keys(ng.attributes)) if (!['position', 'normal', 'uv'].includes(k)) ng.deleteAttribute(k);
    list.push(ng);
    if (both) list.push(mirrorX(ng));
    this.m.set(material, list);
  }
  flush(parent: THREE.Object3D) {
    for (const [material, list] of this.m) {
      const g = mergeGeometries(list);
      if (g) parent.add(new THREE.Mesh(g, material));
      list.forEach((x) => x.dispose());
    }
    this.m.clear();
  }
}

// ------------------------------------------------------------------ the builder

export function buildCab(d: CabDesign, wheelLocal: THREE.Vector3[], wheelRadius: number): TaxiMesh {
  const root = new THREE.Group();
  const bodyPivot = new THREE.Group();
  bodyPivot.position.y = BODY_PIVOT_Y;
  root.add(bodyPivot);
  const body = new THREE.Group();
  body.position.y = -BODY_PIVOT_Y;
  bodyPivot.add(body);

  const XO = d.halfWidth;
  const zF = wheelLocal[0].z;
  const zR = wheelLocal[2].z;
  const zs = d.profile.map((s) => (Array.isArray(s) ? s[0] : s.to[0]));
  const zMin = Math.min(...zs);
  const zMax = Math.max(...zs);

  // ---------------- materials
  const paint = gloss(palette.taxi, 0x4a4436, 34);
  paint.vertexColors = true;
  const glass = gloss(0x263044, 0x9aaac0, 80);
  const frame = mat(0x1d1b22);
  const chrome = gloss(0xdcd8cf, 0xbab6ae, 60);
  const dark = mat(palette.trim);
  const interior = mat(0x24212b);
  const light = mat(0xfff6d8, 0x9a8a58);
  const tail = mat(0xff4a4a, 0x501414);
  const amber = mat(0xffa53a, 0x6a3a08);
  const plateM = mat(0xf2eee4);
  const checker = new THREE.MeshLambertMaterial({ map: checkerTex() });

  // ---------------- width of the body at height y and length z
  const taperK = (y: number) => 1 - d.taper * smooth(d.belt, d.roof, y);
  const tuck = (y: number) => 1 - 0.05 * (1 - smooth(d.bottom, d.bottom + 0.12, y));
  const ends = (z: number) => {
    const k = Math.max(1 - smooth(zMin, zMin + d.endLen, z), smooth(zMax - d.endLen, zMax, z));
    return 1 - d.endRound * k * k;
  };
  const hw = (y: number, z: number) => XO * taperK(y) * tuck(y) * ends(z);

  // ---------------- body shell
  const shape = new THREE.Shape();
  const first = d.profile[0] as P;
  shape.moveTo(first[0], first[1]);
  for (const s of d.profile.slice(1)) {
    if (Array.isArray(s)) shape.lineTo(s[0], s[1]);
    else shape.quadraticCurveTo(s.q[0], s.q[1], s.to[0], s.to[1]);
  }
  const { r: archR, cy: archY } = d.arch;
  const bw = Math.sqrt(archR * archR - (d.bottom - archY) ** 2);
  const a0 = Math.atan2(d.bottom - archY, bw);
  for (const za of [zR, zF]) {
    shape.lineTo(za + bw, d.bottom);
    shape.absarc(za, archY, archR, a0, Math.PI - a0, false);
  }
  shape.lineTo(first[0], first[1]);
  const bev = 0.06;
  const depth = 2 * XO - 2 * bev;
  const shell = new THREE.ExtrudeGeometry(shape, {
    depth,
    bevelEnabled: true,
    bevelThickness: bev,
    bevelSize: bev,
    bevelOffset: -bev,
    bevelSegments: 3,
    curveSegments: 10,
  });
  shell.rotateY(-Math.PI / 2); // (u, v, w) → (−w, v, u): profile u becomes z, extrusion becomes −x
  shell.translate(depth / 2, 0, 0);
  const sp = shell.getAttribute('position') as THREE.BufferAttribute;
  for (let i = 0; i < sp.count; i++) {
    const x = sp.getX(i);
    const y = sp.getY(i);
    const z = sp.getZ(i);
    sp.setX(i, (x / XO) * hw(y, z));
  }
  shell.computeVertexNormals();
  // vertex colours: paint × 1, the inside of the wheel arches and the underside dark
  {
    const n = sp.count;
    const col = new Float32Array(n * 3);
    const va = new THREE.Vector3();
    const vb = new THREE.Vector3();
    const vc = new THREE.Vector3();
    const nrm = new THREE.Vector3();
    for (let t = 0; t < n; t += 3) {
      va.fromBufferAttribute(sp, t);
      vb.fromBufferAttribute(sp, t + 1);
      vc.fromBufferAttribute(sp, t + 2);
      nrm.subVectors(vb, va).cross(vc.clone().sub(va)).normalize();
      const cy = (va.y + vb.y + vc.y) / 3;
      const cz = (va.z + vb.z + vc.z) / 3;
      const cx = Math.abs(va.x + vb.x + vc.x) / 3;
      let inArch = false;
      for (const za of [zF, zR]) if (Math.hypot(cz - za, cy - archY) < archR + 0.012 && cx < XO - bev * 0.6) inArch = true;
      const under = nrm.y < -0.85 && cy < d.bottom + 0.02;
      const c = inArch || under ? 0.14 : 1;
      for (let k = 0; k < 3; k++) col.set([c, c, c], (t + k) * 3);
    }
    shell.setAttribute('color', new THREE.BufferAttribute(col, 3));
  }
  body.add(new THREE.Mesh(shell, paint));

  // ---------------- parts on the side surface (built for the right side, mirrored)
  /** polygon (z, y) lying on the right body side, `off` metres proud */
  const sidePoly = (poly: P[], off: number, uv?: (z: number, y: number) => [number, number]) => {
    const tris = THREE.ShapeUtils.triangulateShape(
      poly.map(([z, y]) => new THREE.Vector2(z, y)),
      [],
    );
    const pos: number[] = [];
    const uvs: number[] = [];
    for (const tri of tris) {
      const pts = tri.map((i) => poly[i]);
      // outward (+x) facing: in (z, y) seen from +x, counter-clockwise means z decreasing... check with a cross product
      const [p0, p1, p2] = pts;
      const cross = (p1[0] - p0[0]) * (p2[1] - p0[1]) - (p1[1] - p0[1]) * (p2[0] - p0[0]);
      const order = cross < 0 ? [p0, p1, p2] : [p0, p2, p1];
      for (const [z, y] of order) {
        pos.push(hw(y, z) + off, y, z);
        if (uv) uvs.push(...uv(z, y));
      }
    }
    return triGeo(pos, uv ? uvs : undefined);
  };

  /** glass pane across a sloped face (windscreen / rear window) between profile points a (low) and b (high) */
  const slopePane = (a: P, b: P, side: number, top: number, bottom: number, off: number) => {
    const pt = (t: number): P => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
    const lo = pt(bottom);
    const hi = pt(1 - top);
    const ez = b[0] - a[0];
    const ey = b[1] - a[1];
    const l = Math.hypot(ez, ey);
    // outward normal in (z, y): away from the cabin (front face → −z, rear face → +z)
    let nz = ey / l;
    let ny = -ez / l;
    if (Math.sign(nz) !== Math.sign(side)) {
      nz = -nz;
      ny = -ny;
    }
    const corner = ([z, y]: P, sx: number) => [sx * (XO * taperK(y) - d.pillarA), y + ny * off, z + nz * off];
    const c = [corner(lo, -1), corner(lo, 1), corner(hi, 1), corner(hi, -1)];
    const pos: number[] = [];
    const quad = side > 0 ? [c[0], c[1], c[2], c[0], c[2], c[3]] : [c[0], c[2], c[1], c[0], c[3], c[2]];
    for (const v of quad) pos.push(...v);
    return triGeo(pos);
  };

  const trims = new Bucket();

  // ---------------- windows: daylight opening split by the pillars
  const gh = d.greenhouse;
  const dlo = inset(gh, (a, b, cz, cy) => {
    const mz = (a[0] + b[0]) / 2;
    const my = (a[1] + b[1]) / 2;
    const horiz = Math.abs(b[0] - a[0]) > Math.abs(b[1] - a[1]) * 1.2;
    if (horiz) return my > cy ? d.marginRoof : d.marginBelt;
    return mz < cz ? d.pillarA : d.pillarC;
  });
  const cuts = [...d.pillars].sort((a, b) => a.z - b.z);
  const pieces: P[][] = [];
  let lo = -Infinity;
  for (const c of [...cuts, { z: Infinity, w: 0 }]) {
    let piece = dlo;
    if (lo > -Infinity) piece = clip(piece, 0, lo, true);
    if (c.z < Infinity) piece = clip(piece, 0, c.z - c.w / 2, false);
    if (piece.length >= 3 && Math.abs(area(piece)) > 0.01) pieces.push(piece);
    lo = c.z + c.w / 2;
  }
  const doorOf = (poly: P[]) => {
    const cz = poly.reduce((s, p) => s + p[0], 0) / poly.length;
    if (cz > d.rearDoor[0] && cz < d.rearDoor[1]) return 'rear';
    if (cz > d.frontDoor[0] && cz < d.frontDoor[1]) return 'front';
    return null;
  };
  /** parts that swing with each door (right side; mirrored for the left) */
  const doorParts: Record<'front' | 'rear', { m: THREE.Material; g: THREE.BufferGeometry }[]> = { front: [], rear: [] };
  const put = (where: 'front' | 'rear' | null, m: THREE.Material, g: THREE.BufferGeometry) => {
    if (where) doorParts[where].push({ m, g });
    else trims.add(m, g, true);
  };
  if (d.darkPillars) trims.add(frame, sidePoly(inset(dlo, () => -0.04), 0.003), true);
  for (const piece of pieces) {
    const where = doorOf(piece);
    // the door window needs its own rubber frame (it leaves with the door)
    if (!d.darkPillars || where) put(where, frame, sidePoly(inset(piece, () => -0.02), where ? 0.006 : 0.003));
    put(where, glass, sidePoly(piece, where ? 0.009 : 0.006));
  }
  // windscreen and rear window
  const ghTopFront = gh[1];
  const ghTopRear = gh[gh.length - 2];
  for (const [a, b, side] of [
    [gh[0], ghTopFront, -1],
    [gh[gh.length - 1], ghTopRear, 1],
  ] as [P, P, number][]) {
    trims.add(frame, slopePane(a, b, side, 0.04, 0.02, 0.004));
    trims.add(glass, slopePane(a, b, side, 0.08, 0.06, 0.008));
  }

  // ---------------- doors
  const doorTop = d.belt + d.marginBelt * 0.4;
  const doorBottom = d.bottom + 0.13;
  const gap = 0.007;
  const doorSlab = (z0: number, z1: number) => {
    const s = new THREE.Shape();
    s.moveTo(z0 + gap, doorBottom);
    s.lineTo(z1 - gap, doorBottom);
    s.lineTo(z1 - gap, doorTop);
    s.lineTo(z0 + gap, doorTop);
    const g = new THREE.ExtrudeGeometry(s, { depth: 0.03, bevelEnabled: true, bevelThickness: 0.006, bevelSize: 0.012, bevelOffset: -0.012, bevelSegments: 1 });
    g.rotateY(-Math.PI / 2);
    g.translate(XO + 0.004, 0, 0); // outer face 4 mm proud of the body side
    return g;
  };
  // dark opening behind each door (seen when it is open)
  for (const which of ['front', 'rear'] as const) {
    const [z0, z1] = which === 'rear' ? d.rearDoor : d.frontDoor;
    trims.add(
      interior,
      sidePoly(
        [
          [z0 + 0.02, doorBottom + 0.02],
          [z1 - 0.02, doorBottom + 0.02],
          [z1 - 0.02, doorTop],
          [z0 + 0.02, doorTop],
        ],
        0.001,
      ),
      true,
    );
    for (const piece of pieces) if (doorOf(piece) === which) trims.add(interior, sidePoly(piece, 0.002), true);
    doorParts[which].push({ m: paint, g: doorSlab(z0, z1) });
    // handle near the rear edge
    const hg = new RoundedBoxGeometry(0.03, 0.035, 0.13, 1, 0.012);
    hg.translate(XO + 0.024, doorTop - 0.09, z1 - 0.14);
    doorParts[which].push({ m: chrome, g: hg });
  }
  // paint slab colour on the doors: vertex colours white
  const white = (g: THREE.BufferGeometry) => {
    const n = g.getAttribute('position').count;
    g.setAttribute('color', new THREE.BufferAttribute(new Float32Array(n * 3).fill(1), 3));
    return g;
  };

  // ---------------- stripes along the sides (split at the doors so they swing along)
  const zA = zMin + d.endLen;
  const zB = zMax - d.endLen;
  for (const st of d.stripes) {
    const m = st.kind === 'checker' ? checker : st.kind === 'chrome' ? chrome : dark;
    const h = st.y1 - st.y0;
    const uv = (z: number, y: number): [number, number] => [z / (h * 2), (y - st.y0) / h];
    const segs: [number, number, 'front' | 'rear' | null][] = [
      [zA, d.frontDoor[0] + gap, null],
      [d.frontDoor[0] + gap, d.frontDoor[1] - gap, 'front'],
      [d.rearDoor[0] + gap, d.rearDoor[1] - gap, 'rear'],
      [d.rearDoor[1] + gap, zB, null],
    ];
    if (d.rearDoor[0] - d.frontDoor[1] > 0.03) segs.push([d.frontDoor[1], d.rearDoor[0], null]);
    for (const [z0, z1, where] of segs) {
      // keep clear of the wheel arches (where the band runs lower than their tops)
      let parts: [number, number][] = [[z0, z1]];
      for (const za of [zF, zR]) {
        const dy = Math.max(0, st.y0 - archY);
        if (dy >= archR + 0.03) continue;
        const half = Math.sqrt((archR + 0.03) ** 2 - dy * dy);
        parts = parts.flatMap(([a, b]): [number, number][] => [
          [a, Math.min(b, za - half)],
          [Math.max(a, za + half), b],
        ]);
      }
      for (const [a, b] of parts) {
        if (b - a < 0.03) continue;
        const poly: P[] = [
          [a, st.y0],
          [b, st.y0],
          [b, st.y1],
          [a, st.y1],
        ];
        put(where, m, sidePoly(poly, where ? 0.014 : 0.003, uv));
      }
    }
  }
  // checker band along the top edge of the greenhouse
  if (d.roofChecker) {
    const band = clip(clip(inset(gh, () => 0.012), 1, d.roofChecker[0], true), 1, d.roofChecker[1], false);
    const h = d.roofChecker[1] - d.roofChecker[0];
    trims.add(checker, sidePoly(band, 0.004, (z, y) => [z / (h * 2), (y - d.roofChecker![0]) / h]), true);
  }

  // ---------------- mirrors
  {
    const stalk = new THREE.BoxGeometry(0.1, 0.025, 0.025);
    stalk.translate(XO * taperK(d.belt) + 0.05, d.belt + 0.06, d.frontDoor[0] + 0.12);
    trims.add(chrome, stalk, true);
    const head = new THREE.CylinderGeometry(0.06, 0.06, 0.03, 10);
    head.rotateX(Math.PI / 2);
    head.translate(XO * taperK(d.belt) + 0.11, d.belt + 0.08, d.frontDoor[0] + 0.12);
    trims.add(chrome, head, true);
  }

  // ---------------- front: grille, lights, bumper
  const nose = d.nose;
  const tailZ = d.tail;
  const add = (g: THREE.BufferGeometry, m: THREE.Material, x: number, y: number, z: number, opts?: { noDent?: boolean }) => {
    const mesh = new THREE.Mesh(g, m);
    mesh.position.set(x, y, z);
    if (opts?.noDent) mesh.userData.noDent = true;
    body.add(mesh);
    return mesh;
  };
  const gy = d.grilleY;
  if (d.grille === 'egg') {
    trims.add(frame, new THREE.BoxGeometry(0.84, 0.3, 0.03).translate(0, gy, nose - 0.005));
    trims.add(chrome, new RoundedBoxGeometry(0.92, 0.04, 0.04, 1, 0.015).translate(0, gy + 0.17, nose - 0.01));
    trims.add(chrome, new RoundedBoxGeometry(0.92, 0.04, 0.04, 1, 0.015).translate(0, gy - 0.17, nose - 0.01));
    for (let i = 0; i <= 8; i++) trims.add(chrome, new THREE.BoxGeometry(0.018, 0.3, 0.03).translate(-0.42 + i * 0.105, gy, nose - 0.02));
    for (const y of [-0.07, 0.0, 0.07]) trims.add(chrome, new THREE.BoxGeometry(0.84, 0.014, 0.025).translate(0, gy + y, nose - 0.02));
  } else if (d.grille === 'bars') {
    const w = d.grilleW;
    trims.add(frame, new THREE.BoxGeometry(w, 0.18, 0.03).translate(0, gy, nose - 0.005));
    for (const y of [-0.06, -0.02, 0.02, 0.06]) trims.add(chrome, new RoundedBoxGeometry(w + 0.04, 0.02, 0.03, 1, 0.008).translate(0, gy + y, nose - 0.02));
  } else {
    trims.add(frame, new RoundedBoxGeometry(1.3, 0.07, 0.03, 1, 0.02).translate(0, gy, nose - 0.005));
    trims.add(frame, new RoundedBoxGeometry(0.9, 0.12, 0.03, 1, 0.03).translate(0, gy - 0.2, nose - 0.005));
  }
  const ly = d.lightY;
  if (d.headlights === 'twin' || d.headlights === 'round') {
    const r = d.headlights === 'twin' ? 0.075 : 0.105;
    const xs = d.headlights === 'twin' ? [d.lightX - 0.1, d.lightX + 0.1] : [d.lightX];
    const lamp = () => new THREE.CylinderGeometry(r, r, 0.04, 16).rotateX(Math.PI / 2);
    const bezel = () => new THREE.CylinderGeometry(r + 0.022, r + 0.022, 0.03, 16).rotateX(Math.PI / 2);
    for (const s of [-1, 1])
      for (const x of xs) {
        add(bezel(), chrome, s * x, ly, nose + 0.0, { noDent: true });
        add(lamp(), light, s * x, ly, nose - 0.012);
      }
  } else {
    const w = d.headlights === 'rect' ? 0.3 : 0.34;
    const h = d.headlights === 'rect' ? 0.13 : 0.07;
    for (const s of [-1, 1]) {
      add(new RoundedBoxGeometry(w + 0.04, h + 0.04, 0.03, 1, 0.012), d.headlights === 'rect' ? chrome : frame, s * d.lightX, ly, nose + 0.004, { noDent: true });
      add(new RoundedBoxGeometry(w, h, 0.04, 1, 0.012), light, s * d.lightX, ly, nose - 0.01);
    }
  }
  for (const s of [-1, 1]) add(new RoundedBoxGeometry(0.12, 0.06, 0.04, 1, 0.015), amber, s * d.indicatorX, d.indicatorY, nose - 0.005);

  // bumpers (loose parts for the damage code: wide, low, at the very ends)
  const bumper = (z: number) => add(new RoundedBoxGeometry(2 * XO + 0.06, d.bumperH, 0.16, 2, 0.05), d.bumperChrome ? chrome : dark, 0, d.bumperY, z);
  bumper(zMin - 0.02);
  bumper(zMax + 0.02);

  // rear: lights and plate
  for (const s of [-1, 1]) {
    if (d.tailLights === 'tall') add(new RoundedBoxGeometry(0.12, 0.26, 0.04, 1, 0.02), tail, s * 0.72, d.tailY, tailZ + 0.01);
    else add(new RoundedBoxGeometry(0.32, 0.12, 0.04, 1, 0.02), tail, s * 0.6, d.tailY, tailZ + 0.01);
  }
  // licence plates on the bumpers' faces
  trims.add(plateM, new THREE.BoxGeometry(0.42, Math.min(0.13, d.bumperH - 0.02), 0.02).translate(0, d.bumperY, zMax + 0.02 + 0.08 + 0.01));
  trims.add(plateM, new THREE.BoxGeometry(0.42, Math.min(0.13, d.bumperH - 0.02), 0.02).translate(0, d.bumperY, zMin - 0.02 - 0.08 - 0.01));

  // ---------------- roof sign
  {
    const s = d.sign;
    const m = mat(s.color, s.glow);
    const g = new RoundedBoxGeometry(s.w, s.h, s.d, 2, Math.min(0.04, s.h * 0.3));
    g.translate(0, s.h / 2, 0); // origin at the middle of its base (the damage code tilts it about that point)
    const sign = add(g, m, 0, s.y, s.z);
    sign.userData.sign = true;
    const letters = new THREE.MeshBasicMaterial({ map: signTex(s.text, '#' + new THREE.Color(s.color).getHexString(), s.ink) });
    for (const side of [-1, 1]) {
      const p = new THREE.Mesh(new THREE.PlaneGeometry(s.w * 0.86, s.h * 0.72), letters);
      p.position.set(0, s.h / 2, side * (s.d / 2 + 0.003));
      if (side < 0) p.rotation.y = Math.PI;
      sign.add(p);
    }
    if (s.lamp) {
      const lamp = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.08, 10), amber);
      lamp.position.set(s.w / 2 - 0.08, s.h + 0.04, 0);
      sign.add(lamp);
    }
  }

  trims.flush(body);

  // ---------------- door groups (hinge at the front edge of each door)
  const doors: TaxiDoor[] = [];
  for (const side of [-1, 1]) {
    for (const which of ['front', 'rear'] as const) {
      const [z0, z1] = which === 'rear' ? d.rearDoor : d.frontDoor;
      const pivot = new THREE.Group();
      const hx = side * (XO + 0.02);
      pivot.position.set(hx, 0, z0);
      const b = new Bucket();
      for (const { m, g } of doorParts[which]) {
        const gg = side > 0 ? g.clone() : mirrorX(g);
        gg.translate(-hx, 0, -z0);
        b.add(m, gg);
      }
      const holder = new THREE.Group();
      b.flush(holder);
      for (const c of holder.children) {
        const mesh = c as THREE.Mesh;
        if (mesh.material === paint) white(mesh.geometry);
      }
      pivot.add(...holder.children);
      body.add(pivot);
      if (which === 'rear') doors.push({ pivot, side, center: new THREE.Vector3(side * (XO + 0.55), d.bottom + 0.1, (z0 + z1) / 2), maxAngle: 1.2 });
    }
  }
  for (const { g } of [...doorParts.front, ...doorParts.rear]) g.dispose();

  // ---------------- wheels
  const tireGeo = new THREE.CylinderGeometry(wheelRadius * 0.94, wheelRadius * 0.94, 0.34, 16).rotateZ(Math.PI / 2);
  const treadGeo = new THREE.CylinderGeometry(wheelRadius, wheelRadius, 0.27, 16).rotateZ(Math.PI / 2);
  // concentric discs, each a little wider than the last so its face shows: tyre, (whitewall ring), rim, hubcap, centre
  const disc = (r: number, w: number, seg = 16) => new THREE.CylinderGeometry(wheelRadius * r, wheelRadius * r, w, seg).rotateZ(Math.PI / 2);
  const wallGeo = disc(0.8, 0.345);
  const innerGeo = disc(0.7, 0.35);
  const rimGeo = disc(0.6, 0.355);
  const hubGeo = disc(d.wheel === 'alloy' ? 0.5 : 0.52, 0.365, d.wheel === 'alloy' ? 5 : 12);
  const capGeo = disc(0.16, 0.375, 8);
  const tireMat = mat(palette.tire);
  const wallMat = mat(0xf1ede2);
  const rimMat = d.wheel === 'alloy' ? gloss(0xb9bcc2, 0x8c9098, 40) : chrome;
  const hubMat = d.wheel === 'alloy' ? mat(0x3a3c44) : gloss(0xc9c3b6, 0xb0aaa0, 60);
  const wheelPivots: THREE.Group[] = [];
  const wheelSpins: THREE.Group[] = [];
  for (const p of wheelLocal) {
    const pivot = new THREE.Group();
    pivot.position.copy(p);
    const spin = new THREE.Group();
    spin.add(new THREE.Mesh(tireGeo, tireMat));
    spin.add(new THREE.Mesh(treadGeo, tireMat));
    if (d.wheel === 'whitewall') {
      spin.add(new THREE.Mesh(wallGeo, wallMat));
      spin.add(new THREE.Mesh(innerGeo, tireMat));
    }
    spin.add(new THREE.Mesh(rimGeo, d.wheel === 'alloy' ? rimMat : mat(0x3c3a42)));
    spin.add(new THREE.Mesh(hubGeo, hubMat));
    spin.add(new THREE.Mesh(capGeo, d.wheel === 'alloy' ? rimMat : mat(0x4a4752)));
    pivot.add(spin);
    root.add(pivot);
    wheelPivots.push(pivot);
    wheelSpins.push(spin);
  }

  return { root, bodyPivot, body, wheelPivots, wheelSpins, paint, wellTop: archY + archR, doors };
}
