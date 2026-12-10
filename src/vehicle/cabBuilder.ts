import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { palette } from '../config/palette';
import type { CabDesign, P } from './cabDesigns';
import { area, clip, inset, mirrorX, smooth, triGeo } from './geomKit';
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

/** Mirror image of a right-side part; prints (material.userData.flipU) still read left to right. */
function mirrorFor(m: THREE.Material, g: THREE.BufferGeometry) {
  const r = mirrorX(g);
  const uv = r.getAttribute('uv') as THREE.BufferAttribute | undefined;
  if (m.userData.flipU && uv) for (let i = 0; i < uv.count; i++) uv.setX(i, 1 - uv.getX(i));
  return r;
}

/** advert printed along the side: big title, a line below, a crescent moon and stars */
function wrapTex(w: NonNullable<CabDesign['wrap']>) {
  return canvasTex('wrap:' + w.text + w.bg, 1024, 160, (g) => {
    g.fillStyle = w.bg;
    g.fillRect(0, 0, 1024, 160);
    g.fillStyle = w.accent;
    g.beginPath();
    g.arc(905, 70, 46, 0, Math.PI * 2);
    g.fill();
    g.fillStyle = w.bg;
    g.beginPath();
    g.arc(928, 56, 42, 0, Math.PI * 2);
    g.fill();
    g.fillStyle = w.accent;
    for (const [x, y, r] of [
      [820, 40, 5],
      [980, 120, 4],
      [850, 128, 3],
    ])
      g.fillRect(x - r, y - r, r * 2, r * 2);
    g.fillStyle = w.ink;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.font = '900 78px Nunito, Arial Black, sans-serif';
    g.fillText(w.text, 470, 66);
    g.font = '800 32px Nunito, Arial, sans-serif';
    g.fillStyle = w.accent;
    g.fillText(w.sub, 470, 126);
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
    if (both) list.push(mirrorFor(material, ng));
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
  // a warm sheen suits the yellow; dark paints get a neutral one (a warm one turns them brown)
  const paint = gloss(palette.taxi, d.paint === undefined ? 0x4a4436 : 0x3c3c40, 34);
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
  const gold = gloss(0xd9b45a, 0x9a8040, 50);
  const wrapM = d.wrap ? new THREE.MeshLambertMaterial({ map: wrapTex(d.wrap) }) : dark;
  if (d.wrap) {
    wrapM.map!.wrapS = THREE.ClampToEdgeWrapping;
    wrapM.userData.flipU = true;
  }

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
    const m = st.kind === 'checker' ? checker : st.kind === 'chrome' ? chrome : st.kind === 'gold' ? gold : st.kind === 'wrap' ? wrapM : dark;
    const h = st.y1 - st.y0;
    // the advert spans the whole band once (read from the rear to the front on the right side,
    // flipped on the left); patterns repeat every two band heights
    const uv = (z: number, y: number): [number, number] => (st.kind === 'wrap' ? [(zB - z) / (zB - zA), (y - st.y0) / h] : [z / (h * 2), (y - st.y0) / h]);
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
  // the front doors never open: both go into the body as one mesh per material (fewer draw calls)
  const fixed = new Bucket();
  for (const side of [-1, 1]) {
    for (const which of ['front', 'rear'] as const) {
      const [z0, z1] = which === 'rear' ? d.rearDoor : d.frontDoor;
      const pivot = new THREE.Group();
      const hx = side * (XO + 0.02);
      pivot.position.set(hx, 0, z0);
      const b = which === 'rear' ? new Bucket() : fixed;
      for (const { m, g } of doorParts[which]) {
        const gg = side > 0 ? g.clone() : mirrorFor(m, g);
        if (which === 'rear') gg.translate(-hx, 0, -z0);
        b.add(m, gg);
      }
      if (which === 'front') continue;
      const holder = new THREE.Group();
      b.flush(holder);
      for (const c of holder.children) {
        const mesh = c as THREE.Mesh;
        if (mesh.material === paint) white(mesh.geometry);
      }
      pivot.add(...holder.children);
      body.add(pivot);
      doors.push({ pivot, side, center: new THREE.Vector3(side * (XO + 0.55), d.bottom + 0.1, (z0 + z1) / 2), maxAngle: 1.2 });
    }
  }
  {
    const holder = new THREE.Group();
    fixed.flush(holder);
    for (const c of holder.children) {
      const mesh = c as THREE.Mesh;
      if (mesh.material === paint) white(mesh.geometry);
    }
    body.add(...holder.children);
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
  // one mesh per wheel: the parts are told apart by vertex colour (4 draw calls instead of up to 28)
  const tireC = new THREE.Color(palette.tire);
  const darkRim = new THREE.Color(0x3c3a42);
  const parts: [THREE.BufferGeometry, THREE.Color][] = [
    [tireGeo, tireC],
    [treadGeo, tireC],
  ];
  if (d.wheel === 'whitewall') parts.push([wallGeo, new THREE.Color(0xf1ede2)], [innerGeo, tireC]);
  parts.push(
    [rimGeo, d.wheel === 'alloy' ? new THREE.Color(0xb9bcc2) : darkRim],
    [hubGeo, d.wheel === 'alloy' ? new THREE.Color(0x3a3c44) : new THREE.Color(0xc9c3b6)],
    [capGeo, d.wheel === 'alloy' ? new THREE.Color(0xb9bcc2) : new THREE.Color(0x4a4752)],
  );
  const wheelGeo = mergeGeometries(
    parts.map(([g, c]) => {
      const n = g.getAttribute('position').count;
      const col = new Float32Array(n * 3);
      for (let i = 0; i < n; i++) col.set([c.r, c.g, c.b], i * 3);
      return g.clone().setAttribute('color', new THREE.BufferAttribute(col, 3));
    }),
  )!;
  for (const g of [tireGeo, treadGeo, wallGeo, innerGeo, rimGeo, hubGeo, capGeo]) g.dispose();
  const wheelMat = new THREE.MeshPhongMaterial({ vertexColors: true, shininess: 40, specular: 0x404040 });
  const wheelPivots: THREE.Group[] = [];
  const wheelSpins: THREE.Group[] = [];
  for (const p of wheelLocal) {
    const pivot = new THREE.Group();
    pivot.position.copy(p);
    const spin = new THREE.Group();
    spin.add(new THREE.Mesh(wheelGeo, wheelMat));
    pivot.add(spin);
    root.add(pivot);
    wheelPivots.push(pivot);
    wheelSpins.push(spin);
  }

  return { root, bodyPivot, body, wheelPivots, wheelSpins, paint, wellTop: archY + archR, doors, paintColor: d.paint };
}
