import * as THREE from 'three';
import { cityConfig as cfg, cityPitch as P } from '../config/city';
import type { District } from '../config/districts';
import { bendConfig, bump, type RoadLayout } from './RoadFeatures';

/**
 * The road network of a district: nodes (crossings, roundabouts, overpass crossings, dead ends),
 * edges (roads of any shape between two nodes: a centre-line polyline) and blocks (the areas between
 * the roads: curb polygons). Traffic, pedestrians, the minimap and the city's roads are built from it,
 * so a district does not have to be a square grid. `RoadNet.grid` makes the classic 10 × 10 grid.
 */
export type NodeKind = 'cross' | 'roundabout' | 'overpass' | 'end';
export type BlockKind = 'lot' | 'park' | 'plaza' | 'site' | 'yard' | 'landmark' | 'water';

export interface NetNode {
  id: number;
  x: number;
  z: number;
  kind: NodeKind;
  /** edges meeting here */
  edges: number[];
  /** clearance (m): lanes stop this far from the node centre, the crossing lies inside */
  r: number;
}

export interface NetEdge {
  id: number;
  a: number;
  b: number;
  /** centre line from node a to node b (both node centres included) */
  pts: THREE.Vector2[];
  /** running length along pts */
  cum: number[];
  len: number;
  width: number;
  name: string;
  /** island in the middle: the lanes swing out round it */
  median: boolean;
  /** no traffic on it (a raised bascule bridge: taxi only, with a jump) */
  closed?: boolean;
}

/** A road drawn as a line through points; crossings with other strokes are found automatically. */
export interface Stroke {
  name: string;
  pts: [number, number][];
  width?: number;
  /** no traffic: a raised bascule bridge the taxi has to jump */
  closed?: boolean;
}

/** A district's road network as drawn strokes, plus what goes where. */
export interface NetworkSpec {
  strokes: Stroke[];
  /** crossings (x, z) that are roundabouts */
  roundabouts: [number, number][];
  /** the block containing each point gets that kind (all others are lots) */
  tags: { kind: BlockKind; at: [number, number] }[];
  /** blocks whose centre lies in a rectangle [x0, z0, x1, z1] get that kind (when no tag says otherwise) */
  zones?: { kind: BlockKind; rect: [number, number, number, number] }[];
  /** name of the stroke an elevated railway runs above */
  elevated?: string;
}

/** Points on a circular arc round (cx, cz), angles in radians (atan2(z, x)), n segments. */
export function arc(cx: number, cz: number, r: number, a0: number, a1: number, n = 16): [number, number][] {
  const out: [number, number][] = [];
  for (let k = 0; k <= n; k++) {
    const a = a0 + ((a1 - a0) * k) / n;
    out.push([cx + Math.cos(a) * r, cz + Math.sin(a) * r]);
  }
  return out;
}

export function pointInPoly(poly: THREE.Vector2[], x: number, z: number) {
  let r = false;
  for (let k = 0, j = poly.length - 1; k < poly.length; j = k++) {
    const a = poly[k];
    const b = poly[j];
    if (a.y > z !== b.y > z && x < ((b.x - a.x) * (z - a.y)) / (b.y - a.y) + a.x) r = !r;
  }
  return r;
}

export interface NetBlock {
  id: number;
  /** curb line, counter-clockwise seen from above (x right, z down on the map: clockwise there) */
  poly: THREE.Vector2[];
  kind: BlockKind;
  /** grid cell for blocks of a grid layout (their content builders are grid based) */
  cell: [number, number] | null;
}

const v2 = (x = 0, y = 0) => new THREE.Vector2(x, y);

/** Signed area (x right, z down: > 0 when the points run clockwise on the map). */
export function polyArea(poly: THREE.Vector2[]) {
  let a = 0;
  for (let k = 0; k < poly.length; k++) {
    const p = poly[k];
    const q = poly[(k + 1) % poly.length];
    a += p.x * q.y - q.x * p.y;
  }
  return a / 2;
}

/**
 * A polygon moved inwards: side k (from point k to k + 1) by d[k] (or d), neighbouring sides intersected.
 * Fine for convex and mildly concave outlines.
 */
export function insetPolygon(poly: THREE.Vector2[], d: number | number[]) {
  const n = poly.length;
  const sgn = polyArea(poly) > 0 ? 1 : -1;
  const dist = (k: number) => (typeof d === 'number' ? d : d[k]);
  const sides = poly.map((p, k) => {
    const q = poly[(k + 1) % n];
    const t = v2().subVectors(q, p).normalize();
    const nor = v2(-t.y, t.x).multiplyScalar(sgn);
    return { o: p.clone().addScaledVector(nor, dist(k)), t, nor };
  });
  return poly.flatMap((p, k) => {
    const a = sides[(k + n - 1) % n];
    const b = sides[k];
    const den = a.t.x * b.t.y - a.t.y * b.t.x;
    if (Math.abs(den) < 1e-3 && a.t.dot(b.t) < 0) {
      // the line turns straight back (the tip of a dead end): a square cap past the end
      const ahead = p.clone().addScaledVector(a.t, dist(k));
      return [ahead.clone().addScaledVector(a.nor, dist((k + n - 1) % n)), ahead.addScaledVector(b.nor, dist(k))];
    }
    if (Math.abs(den) < 1e-3) return p.clone().addScaledVector(b.nor, dist(k));
    // a.o + a.t·u = b.o + b.t·w
    const u = ((b.o.x - a.o.x) * b.t.y - (b.o.y - a.o.y) * b.t.x) / den;
    return a.o.clone().addScaledVector(a.t, u);
  });
}

export class RoadNet {
  readonly nodes: NetNode[] = [];
  readonly edges: NetEdge[] = [];
  readonly blocks: NetBlock[] = [];

  addNode(x: number, z: number, kind: NodeKind = 'cross', r = cfg.roadWidth / 2) {
    const n: NetNode = { id: this.nodes.length, x, z, kind, edges: [], r };
    this.nodes.push(n);
    return n;
  }

  /** A road from node a to node b; `via` are extra centre-line points in between (curves). */
  addEdge(a: number, b: number, name: string, via: THREE.Vector2[] = [], width: number = cfg.roadWidth, median = false) {
    const A = this.nodes[a];
    const B = this.nodes[b];
    const pts = [v2(A.x, A.z), ...via, v2(B.x, B.z)];
    const cum = [0];
    for (let k = 1; k < pts.length; k++) cum.push(cum[k - 1] + pts[k].distanceTo(pts[k - 1]));
    const e: NetEdge = { id: this.edges.length, a, b, pts, cum, len: cum[cum.length - 1], width, name, median };
    this.edges.push(e);
    A.edges.push(e.id);
    B.edges.push(e.id);
    return e;
  }

  other(e: NetEdge, node: number) {
    return e.a === node ? e.b : e.a;
  }

  /** Point and unit direction on an edge's centre line at distance s from node a. */
  at(e: NetEdge, s: number, out = v2(), dir?: THREE.Vector2) {
    const c = e.cum;
    s = Math.max(0, Math.min(e.len, s));
    let k = 0;
    while (k < c.length - 2 && c[k + 1] < s) k++;
    const l = c[k + 1] - c[k];
    const f = l > 1e-6 ? (s - c[k]) / l : 0;
    out.copy(e.pts[k]).lerp(e.pts[k + 1], f);
    if (dir) dir.subVectors(e.pts[k + 1], e.pts[k]).normalize();
    return out;
  }

  /**
   * The right-hand lane of edge e when leaving node `from`: a polyline between the two nodes'
   * clearances, `offset` m right of the centre line (plus the swing round a median).
   */
  lane(e: NetEdge, from: number, offset: number) {
    const fwd = e.a === from;
    const s0 = this.nodes[from].r;
    const s1 = e.len - this.nodes[this.other(e, from)].r;
    const span = Math.max(0.1, s1 - s0);
    // sample: every polyline joint plus enough points for a smooth median swing
    const n = e.median ? 24 : Math.max(1, e.pts.length - 1) * (e.pts.length > 2 ? 6 : 1);
    const out: THREE.Vector2[] = [];
    const p = v2();
    const d = v2();
    for (let q = 0; q <= n; q++) {
      const f = q / n;
      const s = fwd ? s0 + f * span : e.len - (s0 + f * span);
      this.at(e, s, p, d);
      if (!fwd) d.negate();
      const swing = e.median ? bendConfig.medianSwing * bump(f) : 0;
      // right of the direction of travel (x right, z down): (−dz, dx)
      out.push(v2(p.x - d.y * (offset + swing), p.y + d.x * (offset + swing)));
    }
    return out;
  }

  /**
   * Blocks from the network itself: every enclosed face of the (planar) road graph, its outline
   * moved in by half the width of each road along it. `kindAt` names what a block is (park, plaza …).
   */
  faceBlocks(kindAt: (centre: THREE.Vector2, poly: THREE.Vector2[]) => BlockKind = () => 'lot') {
    // outgoing edges of each node, sorted by the angle they leave at
    const leave = (e: NetEdge, from: number) => (e.a === from ? v2().subVectors(e.pts[1], e.pts[0]) : v2().subVectors(e.pts[e.pts.length - 2], e.pts[e.pts.length - 1]));
    const around = this.nodes.map((n) =>
      n.edges
        .map((id) => ({ id, ang: leave(this.edges[id], n.id).angle() }))
        .sort((p, q) => p.ang - q.ang)
        .map((o) => o.id),
    );
    const used = new Set<string>();
    const faces: { pts: THREE.Vector2[]; widths: number[] }[] = [];
    for (const e0 of this.edges) {
      for (const start of [e0.a, e0.b]) {
        if (used.has(`${e0.id}:${start}`)) continue;
        const pts: THREE.Vector2[] = [];
        const widths: number[] = [];
        let e = e0;
        let from = start;
        for (let guard = 0; guard < 1000; guard++) {
          used.add(`${e.id}:${from}`);
          const line = e.a === from ? e.pts : [...e.pts].reverse();
          for (let k = 0; k < line.length - 1; k++) {
            pts.push(line[k].clone());
            widths.push(e.width / 2);
          }
          const to = this.other(e, from);
          const list = around[to];
          const i = list.indexOf(e.id);
          const next = this.edges[list[(i + list.length - 1) % list.length]];
          from = to;
          e = next;
          if (e.id === e0.id && from === start) break;
        }
        faces.push({ pts, widths });
      }
    }
    // the outer face is the one with the largest area; the others share its opposite orientation
    const areas = faces.map((f) => polyArea(f.pts));
    let outer = 0;
    areas.forEach((a, k) => (Math.abs(a) > Math.abs(areas[outer]) ? (outer = k) : 0));
    const inner = Math.sign(areas[outer]) * -1;
    faces.forEach((f, k) => {
      if (k === outer || Math.sign(areas[k]) !== inner) return;
      let poly = insetPolygon(f.pts, f.widths);
      // drop points that the inset folded onto their neighbours
      poly = poly.filter((p, q) => p.distanceTo(poly[(q + 1) % poly.length]) > 0.05);
      // same winding as the grid blocks (clockwise on the map)
      if (polyArea(poly) < 0) poly.reverse();
      const c = v2();
      poly.forEach((p) => c.add(p));
      c.divideScalar(poly.length);
      this.blocks.push({ id: this.blocks.length, poly, kind: kindAt(c, poly), cell: null });
    });
    return this;
  }

  /**
   * Crossing clearance of every node from the angles its roads meet at: a lane has to stop where the
   * other road's edge crosses its own edge, so sharp angles need much more room than right angles.
   */
  computeClearances() {
    const leave = (e: NetEdge, from: number) => (e.a === from ? v2().subVectors(e.pts[1], e.pts[0]) : v2().subVectors(e.pts[e.pts.length - 2], e.pts[e.pts.length - 1])).normalize();
    for (const n of this.nodes) {
      let r = cfg.roadWidth / 2;
      const es = n.edges.map((id) => ({ e: this.edges[id], d: leave(this.edges[id], n.id) }));
      for (const a of es) {
        for (const b of es) {
          if (a === b) continue;
          const sin = Math.abs(a.d.x * b.d.y - a.d.y * b.d.x);
          const cos = a.d.dot(b.d);
          if (sin < 0.2 || cos < -0.85) continue; // the same road carrying on (straight or with a slight bend)
          r = Math.max(r, b.e.width / 2 / sin + (a.e.width / 2) * Math.abs(cos / sin));
        }
      }
      n.r = Math.min(r, 22);
    }
  }

  /** A network from drawn strokes: every crossing and T-junction becomes a node, blocks are the faces. */
  static fromSpec(spec: NetworkSpec) {
    const net = new RoadNet();
    const strokes = spec.strokes.map((st) => {
      const pts = st.pts.map(([x, z]) => v2(x, z));
      const cum = [0];
      for (let k = 1; k < pts.length; k++) cum.push(cum[k - 1] + pts[k].distanceTo(pts[k - 1]));
      return { ...st, pts, cum, cuts: [] as { t: number; p: THREE.Vector2 }[] };
    });
    // a loose end within 6 m of another road is pulled onto it (a T-junction, without exact numbers in the drawing)
    for (const st of strokes) {
      for (const end of [0, st.pts.length - 1]) {
        const p = st.pts[end];
        let best = 6;
        let to: THREE.Vector2 | null = null;
        for (const o of strokes) {
          if (o === st) continue;
          for (let k = 0; k < o.pts.length - 1; k++) {
            const a = o.pts[k];
            const ab = v2().subVectors(o.pts[k + 1], a);
            const t = Math.max(0, Math.min(1, v2().subVectors(p, a).dot(ab) / ab.lengthSq()));
            const q = a.clone().addScaledVector(ab, t);
            const d = q.distanceTo(p);
            if (d < best) {
              best = d;
              to = q;
            }
          }
        }
        if (to && best > 0.01) p.copy(to);
      }
      st.cum.length = 1;
      for (let k = 1; k < st.pts.length; k++) st.cum.push(st.cum[k - 1] + st.pts[k].distanceTo(st.pts[k - 1]));
    }
    const eps = 0.6;
    // crossings of every pair of segments (touching ends count: T-junctions)
    for (let i = 0; i < strokes.length; i++) {
      const A = strokes[i];
      A.cuts.push({ t: 0, p: A.pts[0] }, { t: A.cum[A.cum.length - 1], p: A.pts[A.pts.length - 1] });
      for (let j = i + 1; j < strokes.length; j++) {
        const B = strokes[j];
        for (let a = 0; a < A.pts.length - 1; a++) {
          for (let b = 0; b < B.pts.length - 1; b++) {
            const p = A.pts[a];
            const r = v2().subVectors(A.pts[a + 1], p);
            const q = B.pts[b];
            const sv = v2().subVectors(B.pts[b + 1], q);
            const den = r.x * sv.y - r.y * sv.x;
            if (Math.abs(den) < 1e-9) continue;
            const qp = v2().subVectors(q, p);
            const t = (qp.x * sv.y - qp.y * sv.x) / den;
            const u = (qp.x * r.y - qp.y * r.x) / den;
            const la = r.length();
            const lb = sv.length();
            if (t * la < -eps || t * la > la + eps || u * lb < -eps || u * lb > lb + eps) continue;
            const x = p.clone().addScaledVector(r, t);
            A.cuts.push({ t: A.cum[a] + Math.max(0, Math.min(1, t)) * la, p: x });
            B.cuts.push({ t: B.cum[b] + Math.max(0, Math.min(1, u)) * lb, p: x });
          }
        }
      }
    }
    const nodeAt = (p: THREE.Vector2) => {
      const hit = net.nodes.find((n) => Math.hypot(n.x - p.x, n.z - p.y) < 2.5);
      return hit ?? net.addNode(p.x, p.y);
    };
    for (const st of strokes) {
      st.cuts.sort((a, b) => a.t - b.t);
      let prev: { t: number; n: NetNode } | null = null;
      for (const c of st.cuts) {
        const n = nodeAt(c.p);
        if (prev && prev.n.id !== n.id) {
          const via = st.pts.filter((_, k) => st.cum[k] > prev!.t + 0.5 && st.cum[k] < c.t - 0.5).map((p) => p.clone());
          const e = net.addEdge(prev.n.id, n.id, st.name, via, st.width ?? cfg.roadWidth);
          if (st.closed) e.closed = true;
        }
        if (!prev || prev.n.id !== n.id) prev = { t: c.t, n };
      }
    }
    for (const n of net.nodes) {
      if (n.edges.length === 1) n.kind = 'end';
      if (spec.roundabouts.some(([x, z]) => Math.hypot(x - n.x, z - n.z) < 3)) n.kind = 'roundabout';
    }
    net.computeClearances();
    net.faceBlocks(
      (c, poly) =>
        spec.tags.find((t) => pointInPoly(poly, t.at[0], t.at[1]))?.kind ??
        spec.zones?.find(({ rect: [x0, z0, x1, z1] }) => c.x > x0 && c.x < x1 && c.y > z0 && c.y < z1)?.kind ??
        'lot',
    );
    return net;
  }

  /** Classic layout: blocks × blocks square blocks on a regular road grid. */
  static grid(d: District, roads: RoadLayout) {
    const net = new RoadNet();
    const N = cfg.blocks;
    const coord = (k: number) => k * P - (N / 2) * P;
    const id = (i: number, j: number) => i * (N + 1) + j;
    for (let i = 0; i <= N; i++) {
      for (let j = 0; j <= N; j++) {
        const kind: NodeKind = roads.isRoundabout(i, j) ? 'roundabout' : roads.overpassAt(i, j) ? 'overpass' : 'cross';
        net.addNode(coord(i), coord(j), kind);
      }
    }
    for (let i = 0; i <= N; i++) {
      for (let j = 0; j <= N; j++) {
        // along x (a street at z = coord(j)) and along z (an avenue at x = coord(i))
        if (i < N) net.addEdge(id(i, j), id(i + 1, j), d.streets[j] ?? '', [], cfg.roadWidth, roads.hasMedian('x', j, i));
        if (j < N) net.addEdge(id(i, j), id(i, j + 1), d.avenues[i] ?? '', [], cfg.roadWidth, roads.hasMedian('z', i, j));
      }
    }
    const has = (list: [number, number][], i: number, j: number) => list.some(([a, b]) => a === i && b === j);
    const h = cfg.blockSize / 2;
    for (let i = 0; i < N; i++) {
      for (let j = 0; j < N; j++) {
        const cx = coord(i) + P / 2;
        const cz = coord(j) + P / 2;
        const kind: BlockKind = has(d.parkBlocks, i, j)
          ? 'park'
          : has(d.plazaBlocks, i, j)
            ? 'plaza'
            : has(d.constructionBlocks, i, j)
              ? 'site'
              : has(d.yardBlocks, i, j)
                ? 'yard'
                : d.landmarkBlock[0] === i && d.landmarkBlock[1] === j
                  ? 'landmark'
                  : 'lot';
        net.blocks.push({
          id: net.blocks.length,
          poly: [v2(cx - h, cz - h), v2(cx + h, cz - h), v2(cx + h, cz + h), v2(cx - h, cz + h)],
          kind,
          cell: [i, j],
        });
      }
    }
    return net;
  }
}
