import * as THREE from 'three';

/** a point in a side view: (z, y) */
export type P = [number, number];

// Small geometry helpers shared by the taxi builder and the city vehicles.

export const smooth = (a: number, b: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/** Flat-shaded, non-indexed triangle soup with normals and uvs. */
export function triGeo(pos: number[], uv?: number[]) {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv ?? new Array((pos.length / 3) * 2).fill(0), 2));
  g.computeVertexNormals();
  return g;
}

/** Mirror a right-side (x > 0) part to the left side, keeping its faces pointing outwards. */
export function mirrorX(src: THREE.BufferGeometry) {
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
  const nrm = g.getAttribute('normal') as THREE.BufferAttribute | undefined;
  if (nrm) for (let i = 0; i < nrm.count; i++) nrm.setX(i, -nrm.getX(i));
  else g.computeVertexNormals();
  return g;
}

/** Signed area of a polygon in (z, y). */
export const area = (poly: P[]) => poly.reduce((s, [z, y], i) => s + z * poly[(i + 1) % poly.length][1] - poly[(i + 1) % poly.length][0] * y, 0) / 2;

/** Sutherland–Hodgman: keep the part of a convex polygon with p[axis] ≥ v (keepGreater) or ≤ v. */
export function clip(poly: P[], axis: 0 | 1, v: number, keepGreater: boolean): P[] {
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
export function inset(poly: P[], margin: (a: P, b: P, cz: number, cy: number) => number): P[] {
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
