import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

/**
 * Collects many small geometries (each with one flat colour) and merges them
 * into a single vertex-coloured geometry: one draw call for a whole city layer.
 * With `uvMode: 'facade'` it writes metre-based UVs so a window-grid texture
 * repeats correctly on every building size; roofs get a plain texel.
 * With `'keep'` each part keeps its own UVs (texture atlases).
 */
export class Merger {
  private parts: THREE.BufferGeometry[] = [];
  private col = new THREE.Color();

  /**
   * @param chunk if > 0, parts are grouped into square chunks of this size (m) by their centre,
   *   and `buildChunks` makes one mesh per chunk, so the camera frustum can skip what is off screen.
   */
  constructor(
    private uvMode: 'none' | 'facade' | 'keep' = 'none',
    private chunk = 0,
  ) {}

  add(geo: THREE.BufferGeometry, color: number | THREE.Color, matrix?: THREE.Matrix4) {
    let g = geo.index ? geo.toNonIndexed() : geo.clone();
    if (matrix) g.applyMatrix4(matrix);
    if (!g.getAttribute('normal')) g.computeVertexNormals();
    const n = g.getAttribute('position').count;
    this.col.set(color);
    const c = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) c.set([this.col.r, this.col.g, this.col.b], i * 3);
    g.setAttribute('color', new THREE.BufferAttribute(c, 3));
    if (this.uvMode === 'facade') this.facadeUVs(g);
    else if (this.uvMode === 'none') g.deleteAttribute('uv');
    // keep only the attributes every part has
    for (const name of Object.keys(g.attributes)) {
      if (!['position', 'normal', 'color', 'uv'].includes(name)) g.deleteAttribute(name);
    }
    this.parts.push(g);
    if (g !== geo) geo.dispose();
  }

  box(w: number, h: number, d: number, x: number, y: number, z: number, color: number | THREE.Color, rotY = 0) {
    const m = new THREE.Matrix4().compose(
      new THREE.Vector3(x, y, z),
      new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), rotY),
      new THREE.Vector3(1, 1, 1),
    );
    this.add(new THREE.BoxGeometry(w, h, d), color, m);
  }

  private facadeUVs(g: THREE.BufferGeometry) {
    const p = g.getAttribute('position');
    const nrm = g.getAttribute('normal');
    const uv = new Float32Array(p.count * 2);
    for (let i = 0; i < p.count; i++) {
      const nx = Math.abs(nrm.getX(i));
      const ny = Math.abs(nrm.getY(i));
      let u: number;
      let v: number;
      if (ny > 0.5) {
        // roof: a plain texel at the cell corner; v < 0 also tells the facade shader "no window"
        u = 0.03;
        v = -0.97;
      } else if (nx > 0.995) {
        u = p.getZ(i) / 3.2;
        v = p.getY(i) / 3.6;
      } else if (nx > 0.005) {
        // a wall at an angle: metres along the wall
        const nz = nrm.getZ(i);
        const l = Math.hypot(nrm.getX(i), nz) || 1;
        u = (p.getX(i) * -nz + p.getZ(i) * nrm.getX(i)) / l / 3.2;
        v = p.getY(i) / 3.6;
      } else {
        u = p.getX(i) / 3.2;
        v = p.getY(i) / 3.6;
      }
      uv[i * 2] = u;
      uv[i * 2 + 1] = v;
    }
    g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  }

  /** One mesh per chunk (see constructor), all sharing the material. */
  buildChunks(material: THREE.Material): THREE.Group {
    const group = new THREE.Group();
    const size = this.chunk || 1e9;
    const byKey = new Map<string, THREE.BufferGeometry[]>();
    const box = new THREE.Box3();
    const c = new THREE.Vector3();
    for (const p of this.parts) {
      box.setFromBufferAttribute(p.getAttribute('position') as THREE.BufferAttribute).getCenter(c);
      const key = `${Math.floor(c.x / size)},${Math.floor(c.z / size)}`;
      let list = byKey.get(key);
      if (!list) byKey.set(key, (list = []));
      list.push(p);
    }
    for (const list of byKey.values()) {
      const merged = mergeGeometries(list, false)!;
      merged.computeBoundingSphere();
      group.add(new THREE.Mesh(merged, material));
    }
    this.parts.forEach((p) => p.dispose());
    this.parts = [];
    return group;
  }

  build(material: THREE.Material): THREE.Mesh | null {
    if (!this.parts.length) return null;
    const merged = mergeGeometries(this.parts, false)!;
    this.parts.forEach((p) => p.dispose());
    this.parts = [];
    merged.computeBoundingSphere();
    return new THREE.Mesh(merged, material);
  }
}

/** Small deterministic RNG so the city looks the same every run. */
export function rng(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
