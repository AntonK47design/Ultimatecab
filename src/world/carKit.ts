import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { area, clip, inset, mirrorX, smooth, triGeo, type P } from '../vehicle/geomKit';

/**
 * Builds the city's vehicles the same way as the taxi, but cheap enough for instancing:
 * one extruded side silhouette per body (wheel arches cut out, rounded edges, narrowing
 * greenhouse), glass and trim a few millimetres proud of it, everything merged into ONE
 * geometry per model.
 *
 * Colours are per vertex, RGBA: rgb is the colour, a = 1 marks paint that the instance colour
 * tints (see vehicleMaterial). Glass, tyres, lights and trim keep their own colour on every car.
 *
 * Built in a ground frame (y = 0 on the road, forward −Z) and moved to the collider centre at the end.
 */

export type Step = P | { q: P; to: P };

export interface BodySpec {
  /** side silhouette (z, y) from the front bottom corner over the roof to the rear bottom corner */
  profile: Step[];
  halfWidth: number;
  /** underside of the sills (the arches are cut from here) */
  bottom: number;
  /** greenhouse narrows from belt … */
  belt: number;
  /** … to roof by `taper` of the half width */
  roof: number;
  taper: number;
  /** plan-view rounding of the corners */
  endRound: number;
  endLen: number;
  /** wheel arches: z of each axle */
  axles: number[];
  archR: number;
  archY: number;
  bevel?: number;
}

/** set while building the far-away version of a model: fewer segments, no small details */
export const detail = { low: false };

export const C = {
  paint: 0xffffff,
  glass: 0x2b3547,
  trim: 0x2a2830,
  under: 0x1c1b20,
  chrome: 0xcfccc4,
  head: 0xfff4d0,
  tail: 0xd8343c,
  amber: 0xf2a33a,
  plate: 0xeeeae0,
  tyre: 0x26252b,
  rim: 0x9ea3ab,
};

const tmp = new THREE.Color();

/** Collects parts with one RGBA colour each and merges them. */
export class Kit {
  private parts: THREE.BufferGeometry[] = [];

  /** add a part; `both` also adds its mirror image on the left (parts are built for +x) */
  add(geo: THREE.BufferGeometry, color: number, paint = false, both = false, m?: THREE.Matrix4) {
    let g = geo.index ? geo.toNonIndexed() : geo;
    if (m) g.applyMatrix4(m);
    if (!g.getAttribute('normal')) g.computeVertexNormals();
    tmp.set(color);
    const n = g.getAttribute('position').count;
    const c = new Float32Array(n * 4);
    for (let i = 0; i < n; i++) c.set([tmp.r, tmp.g, tmp.b, paint ? 1 : 0], i * 4);
    g.setAttribute('color', new THREE.BufferAttribute(c, 4));
    for (const k of Object.keys(g.attributes)) if (!['position', 'normal', 'color'].includes(k)) g.deleteAttribute(k);
    this.parts.push(g);
    if (both) this.parts.push(mirrorX(g));
  }

  /** a part that already carries an RGBA colour attribute */
  addColored(g: THREE.BufferGeometry) {
    for (const k of Object.keys(g.attributes)) if (!['position', 'normal', 'color'].includes(k)) g.deleteAttribute(k);
    this.parts.push(g);
  }

  box(w: number, h: number, d: number, x: number, y: number, z: number, color: number, paint = false, both = false) {
    this.add(new THREE.BoxGeometry(w, h, d), color, paint, both, new THREE.Matrix4().makeTranslation(x, y, z));
  }

  /** merged geometry, moved down by `centreY` so the origin is the collider centre */
  build(centreY: number) {
    const g = mergeGeometries(this.parts, false)!;
    this.parts.forEach((p) => p.dispose());
    this.parts = [];
    g.translate(0, -centreY, 0);
    g.computeBoundingSphere();
    return g;
  }
}

export interface Body {
  /** half width of the surface at height y and length z */
  hw: (y: number, z: number) => number;
  /** z of the front (side −1) or rear (side 1) face at height y */
  faceZ: (y: number, side: -1 | 1) => number;
  spec: BodySpec;
  /** give a part lying on the right side the smooth normals of the body surface */
  sideNormals: (g: THREE.BufferGeometry) => void;
}

/** The one-piece shell; adds it to the kit (paint, dark arches and underside). */
export function shell(kit: Kit, s: BodySpec, segs = detail.low ? 2 : 5): Body {
  const XO = s.halfWidth;
  const shape = new THREE.Shape();
  const first = s.profile[0] as P;
  shape.moveTo(first[0], first[1]);
  for (const st of s.profile.slice(1)) {
    if (Array.isArray(st)) shape.lineTo(st[0], st[1]);
    else shape.quadraticCurveTo(st.q[0], st.q[1], st.to[0], st.to[1]);
  }
  const bw = Math.sqrt(s.archR * s.archR - (s.bottom - s.archY) ** 2);
  const a0 = Math.atan2(s.bottom - s.archY, bw);
  for (const za of [...s.axles].sort((a, b) => b - a)) {
    shape.lineTo(za + bw, s.bottom);
    shape.absarc(za, s.archY, s.archR, a0, Math.PI - a0, false);
  }
  shape.lineTo(first[0], first[1]);

  // outline for faceZ lookups
  const outline = shape.getPoints(segs).map((v) => [v.x, v.y] as P);
  const zs = outline.map((p) => p[0]);
  const zMin = Math.min(...zs);
  const zMax = Math.max(...zs);
  const faceZ = (y: number, side: -1 | 1) => {
    let best = side < 0 ? Infinity : -Infinity;
    for (let i = 0; i < outline.length; i++) {
      const a = outline[i];
      const b = outline[(i + 1) % outline.length];
      if ((a[1] - y) * (b[1] - y) > 0 || a[1] === b[1]) continue;
      const z = a[0] + ((y - a[1]) / (b[1] - a[1])) * (b[0] - a[0]);
      best = side < 0 ? Math.min(best, z) : Math.max(best, z);
    }
    return best;
  };

  const taperK = (y: number) => 1 - s.taper * smooth(s.belt, s.roof, y);
  const tuck = (y: number) => 1 - 0.05 * (1 - smooth(s.bottom, s.bottom + 0.12, y));
  const ends = (z: number) => {
    const k = Math.max(1 - smooth(zMin, zMin + s.endLen, z), smooth(zMax - s.endLen, zMax, z));
    return 1 - s.endRound * k * k;
  };
  const hw = (y: number, z: number) => XO * taperK(y) * tuck(y) * ends(z);

  const bev = s.bevel ?? 0.05;
  const depth = 2 * XO - 2 * bev;
  const g = new THREE.ExtrudeGeometry(shape, {
    depth,
    bevelEnabled: true,
    bevelThickness: bev,
    bevelSize: bev,
    bevelOffset: -bev,
    bevelSegments: 1,
    curveSegments: segs,
  });
  g.rotateY(-Math.PI / 2);
  g.translate(depth / 2, 0, 0);
  g.deleteAttribute('uv');
  const ng = g.index ? g.toNonIndexed() : g;
  // ExtrudeGeometry: group 0 holds the two caps (the car's flat sides)
  const capEnd = ng.groups.length ? ng.groups[0].start + ng.groups[0].count : 0;
  if (ng !== g) g.dispose();
  const p = ng.getAttribute('position') as THREE.BufferAttribute;
  for (let i = 0; i < p.count; i++) p.setX(i, (p.getX(i) / XO) * hw(p.getY(i), p.getZ(i)));
  ng.computeVertexNormals();
  const nrm = ng.getAttribute('normal') as THREE.BufferAttribute;
  // smooth side normal: only the tumblehome tilts it (a function of y alone), so the long
  // triangles of the flat side interpolate without streaks
  const setSideNormal = (attr: THREE.BufferAttribute, i: number, x: number, y: number) => {
    const e = 0.01;
    const dy = (XO * (taperK(y + e) - taperK(y - e))) / (2 * e);
    const l = Math.hypot(1, dy);
    attr.setXYZ(i, Math.sign(x) / l, -dy / l, 0);
  };

  const col = new Float32Array(p.count * 4);
  const va = new THREE.Vector3();
  const vb = new THREE.Vector3();
  const vc = new THREE.Vector3();
  const n = new THREE.Vector3();
  tmp.set(C.under);
  for (let t = 0; t < p.count; t += 3) {
    va.fromBufferAttribute(p, t);
    vb.fromBufferAttribute(p, t + 1);
    vc.fromBufferAttribute(p, t + 2);
    const cy = (va.y + vb.y + vc.y) / 3;
    const cz = (va.z + vb.z + vc.z) / 3;
    n.subVectors(vb, va).cross(vc.sub(va)).normalize();
    let dark = n.y < -0.85 && cy < s.bottom + 0.02;
    for (const za of s.axles) if (Math.hypot(cz - za, cy - s.archY) < s.archR + 0.012 && Math.abs(n.x) < 0.5) dark = true;
    for (let k = 0; k < 3; k++) col.set(dark ? [tmp.r, tmp.g, tmp.b, 0] : [1, 1, 1, 1], (t + k) * 4);
    // the flat sides get the smooth normal of the curved surface (no faceted streaks across the doors)
    if (t < capEnd) for (let k = 0; k < 3; k++) setSideNormal(nrm, t + k, p.getX(t + k), p.getY(t + k));
  }
  ng.setAttribute('color', new THREE.BufferAttribute(col, 4));
  kit.addColored(ng);
  const sideNormals = (g: THREE.BufferGeometry) => {
    const pp = g.getAttribute('position') as THREE.BufferAttribute;
    const nn = g.getAttribute('normal') as THREE.BufferAttribute;
    for (let i = 0; i < pp.count; i++) setSideNormal(nn, i, 1, pp.getY(i));
  };
  return { hw, faceZ, spec: s, sideNormals };
}

/** polygon (z, y) lying on the right body side, `off` proud of it */
export function sidePoly(b: Body, poly: P[], off: number) {
  const tris = THREE.ShapeUtils.triangulateShape(
    poly.map(([z, y]) => new THREE.Vector2(z, y)),
    [],
  );
  const pos: number[] = [];
  for (const tri of tris) {
    const [p0, p1, p2] = tri.map((i) => poly[i]);
    const cross = (p1[0] - p0[0]) * (p2[1] - p0[1]) - (p1[1] - p0[1]) * (p2[0] - p0[0]);
    for (const [z, y] of cross < 0 ? [p0, p1, p2] : [p0, p2, p1]) pos.push(b.hw(y, z) + off, y, z);
  }
  const g = triGeo(pos);
  b.sideNormals(g);
  return g;
}

/** a thin band [z0, z1] × [y0, y1] on the right side */
export const sideRect = (b: Body, z0: number, z1: number, y0: number, y1: number, off: number) =>
  sidePoly(
    b,
    [
      [z0, y0],
      [z1, y0],
      [z1, y1],
      [z0, y1],
    ],
    off,
  );

/** glass across a sloped face between profile points lo and hi (windscreen / rear window) */
export function slopePane(b: Body, lo: P, hi: P, side: -1 | 1, inX: number, trimLo = 0.04, trimHi = 0.06, off = 0.012) {
  const pt = (t: number): P => [lo[0] + (hi[0] - lo[0]) * t, lo[1] + (hi[1] - lo[1]) * t];
  const a = pt(trimLo);
  const c = pt(1 - trimHi);
  const ez = hi[0] - lo[0];
  const ey = hi[1] - lo[1];
  const l = Math.hypot(ez, ey);
  let nz = ey / l;
  let ny = -ez / l;
  if (Math.sign(nz) !== side) {
    nz = -nz;
    ny = -ny;
  }
  const corner = ([z, y]: P, sx: number) => [sx * (b.hw(y, z) - inX), y + ny * off, z + nz * off];
  const q = [corner(a, -1), corner(a, 1), corner(c, 1), corner(c, -1)];
  const order = side > 0 ? [0, 1, 2, 0, 2, 3] : [0, 2, 1, 0, 3, 2];
  const pos: number[] = [];
  for (const i of order) pos.push(...q[i]);
  return triGeo(pos);
}

export interface Greenhouse {
  /** convex outline of the glass area: windscreen base, windscreen top, roof …, rear window top, rear window base */
  poly: P[];
  marginRoof: number;
  marginBelt: number;
  pillarA: number;
  pillarC: number;
  pillars: { z: number; w: number }[];
  /** black frame around the glass instead of paint */
  darkFrame?: boolean;
}

/** Side glass split by the pillars (both sides) and the glass on the sloped front and rear faces. */
export function windows(kit: Kit, b: Body, gh: Greenhouse, opts: { front?: boolean; rear?: boolean } = {}) {
  const dlo = inset(gh.poly, (a, c, cz, cy) => {
    const horiz = Math.abs(c[0] - a[0]) > Math.abs(c[1] - a[1]) * 1.2;
    if (horiz) return (a[1] + c[1]) / 2 > cy ? gh.marginRoof : gh.marginBelt;
    return (a[0] + c[0]) / 2 < cz ? gh.pillarA : gh.pillarC;
  });
  if (gh.darkFrame) kit.add(sidePoly(b, inset(dlo, () => -0.035), 0.004), C.trim, false, true);
  const cuts = [...gh.pillars].sort((x, y) => x.z - y.z);
  let lo = -Infinity;
  for (const c of [...cuts, { z: Infinity, w: 0 }]) {
    let piece = dlo;
    if (lo > -Infinity) piece = clip(piece, 0, lo, true);
    if (c.z < Infinity) piece = clip(piece, 0, c.z - c.w / 2, false);
    if (piece.length >= 3 && Math.abs(area(piece)) > 0.01) kit.add(sidePoly(b, piece, 0.008), C.glass, false, true);
    lo = c.z + c.w / 2;
  }
  const n = gh.poly.length;
  const inX = gh.pillarA * 0.9;
  if (opts.front !== false) kit.add(slopePane(b, gh.poly[0], gh.poly[1], -1, inX), C.glass);
  if (opts.rear !== false) kit.add(slopePane(b, gh.poly[n - 1], gh.poly[n - 2], 1, inX), C.glass);
}

/** a flat part on the front (side −1) or rear (1) face, centred at x, mirrored when `both` */
export function facePart(kit: Kit, b: Body, side: -1 | 1, x: number, y: number, w: number, h: number, color: number, both = true, d = 0.05, paint = false) {
  const z = b.faceZ(y, side);
  // keep the part inside the (rounded) end face
  const edge = b.hw(y, z) - 0.02;
  if (x === 0) w = Math.min(w, edge * 2);
  else if (Math.abs(x) + w / 2 > edge) {
    const right = edge;
    const left = Math.abs(x) - w / 2;
    w = Math.max(0.04, right - left);
    x = Math.sign(x) * (left + w / 2);
  }
  kit.box(w, h, d, x, y, z + (side * d) / 2 - side * 0.018, color, paint, both);
}

/** tyres with a rim disc on the outer face */
export function wheels(kit: Kit, b: Body, r: number, w: number, zs: number[], inset = 0.03, segs = detail.low ? 6 : 10) {
  const x = b.spec.halfWidth - inset - w / 2;
  const tyre = new THREE.CylinderGeometry(r, r, w, segs, 1);
  tyre.rotateZ(Math.PI / 2);
  const rim = new THREE.CircleGeometry(r * 0.58, segs);
  rim.rotateY(Math.PI / 2);
  const cap = new THREE.CylinderGeometry(r * 0.2, r * 0.2, 0.03, 6, 1);
  cap.rotateZ(Math.PI / 2);
  for (const z of zs) {
    kit.add(tyre.clone(), C.tyre, false, true, new THREE.Matrix4().makeTranslation(x, r, z));
    kit.add(rim.clone(), C.rim, false, true, new THREE.Matrix4().makeTranslation(x + w / 2 + 0.005, r, z));
    if (!detail.low) kit.add(cap.clone(), C.trim, false, true, new THREE.Matrix4().makeTranslation(x + w / 2 + 0.01, r, z));
  }
  tyre.dispose();
  rim.dispose();
  cap.dispose();
}

/** door shut lines and handles on both sides */
export function doors(kit: Kit, b: Body, cuts: number[], y0: number, y1: number, handles: number[] = [], handleY = 0) {
  if (detail.low) return;
  const s = b.spec;
  for (const z of cuts) {
    let lo = y0;
    for (const za of s.axles) if (Math.abs(z - za) < s.archR + 0.02) lo = Math.max(lo, s.archY + Math.sqrt(Math.max(0, (s.archR + 0.03) ** 2 - (z - za) ** 2)));
    if (y1 - lo > 0.1) kit.add(sideRect(b, z - 0.008, z + 0.008, lo, y1, 0.003), C.trim, false, true);
  }
  for (const z of handles) kit.add(sideRect(b, z - 0.09, z + 0.03, handleY - 0.022, handleY + 0.022, 0.01), C.trim, false, true);
}

/** wing mirrors at (z, y) */
export function mirrors(kit: Kit, b: Body, z: number, y: number, paint = true) {
  if (detail.low) return;
  const x = b.hw(y, z);
  kit.box(0.08, 0.05, 0.06, x + 0.03, y - 0.02, z, C.trim, false, true);
  kit.box(0.06, 0.1, 0.14, x + 0.09, y + 0.02, z, paint ? C.paint : C.trim, paint, true);
}

/**
 * Instanced vehicle material: vertex colours, with the instance colour applied only where the
 * vertex alpha marks paint.
 */
export function vehicleMaterial() {
  const m = new THREE.MeshPhongMaterial({ vertexColors: true, specular: 0x3a3a40, shininess: 38 });
  m.onBeforeCompile = (sh) => {
    sh.vertexShader = sh.vertexShader.replace(
      '#include <color_vertex>',
      `vColor = vec4( 1.0 );
#if defined( USE_COLOR_ALPHA )
  vColor.rgb = color.rgb;
  #ifdef USE_INSTANCING_COLOR
  vColor.rgb *= mix( vec3( 1.0 ), instanceColor.rgb, color.a );
  #endif
#endif`,
    );
  };
  m.customProgramCacheKey = () => 'vehicle-paint-mask';
  return m;
}
