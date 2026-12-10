import { cityConfig as cfg, cityPitch as P } from '../config/city';
import { decorConfig } from '../config/decor';
import type { District } from '../config/districts';
import { rng } from './Merger';

/**
 * Road features that sit on the grid without changing it: roundabouts in place of a crossing,
 * rounded block corners, overpasses (one road climbs over a crossing, the other passes underneath),
 * bends (a road section swings sideways: the block on one side gives way, the other's sidewalk
 * follows) and medians (an island with trees, both directions swing round it). Placed by hand per district (config/districts.ts); this module turns the
 * config into a lookup for the city, the traffic and the minimap, and checks the placement rules.
 */
export const roundaboutConfig = {
  /** raised island with a curb (m from the crossing centre) */
  island: 4.4,
  /** painted apron around the island */
  apron: 5.6,
  /** radius traffic cars circle on */
  ring: 6.6,
  /** island curb height (low enough to bump over) */
  islandHeight: 0.22,
  /** block corners around a roundabout and the chosen crossings get this radius (m) */
  cornerRadius: 6,
};

/**
 * Overpass: the road along `axis` rises from the neighbouring crossings to a deck over the crossing;
 * the cross road stays on the ground and runs under the deck. Profile lengths are measured along
 * the road from the crossing centre.
 */
export const overpassConfig = {
  /** deck top (m); the clearance underneath is this minus the deck thickness */
  height: 5.4,
  deckThickness: 0.9,
  /** deck (flat) half length: just over the cross road */
  deckHalf: cfg.roadWidth / 2 + 1,
  /** the ramp ends at the edge of the neighbouring crossing */
  rampEnd: P - cfg.roadWidth / 2,
  /** share of the ramp that is rounded at the top and the bottom */
  blend: 0.2,
  /** parapet height on the ramps and the deck */
  parapet: 0.9,
};

/** Bends and medians: smooth bump profiles over the road section between two crossings. */
export const bendConfig = {
  /** largest sideways swing into a block (m): sidewalk 3.2 + buildings set back */
  maxBite: 6,
  /** median: how far each lane swings out round the island (m) */
  medianSwing: 2.2,
  /** median island half width = swing − this */
  medianGap: 0.4,
};

export type Axis = 'x' | 'z';
/** A road section: the road along `road` with index k (0..blocks), between crossings seg and seg + 1. */
export interface RoadSeg {
  road: Axis;
  k: number;
  seg: number;
}
/** A bend: the section's centre line swings by `amp` (m, + = towards +z / +x) in the middle. */
export interface Bend extends RoadSeg {
  amp: number;
}
/** 0 at both ends, 1 in the middle, flat at the ends (joins the crossings smoothly). */
export const bump = (t: number) => (t <= 0 || t >= 1 ? 0 : (1 - Math.cos(2 * Math.PI * t)) / 2);
const M = cfg.roadWidth / 2;
export interface Overpass {
  node: [number, number];
  axis: Axis;
  /** world centre of the crossing */
  x: number;
  z: number;
}

const N = cfg.blocks;
const key = (i: number, j: number) => `${i},${j}`;
const roadCoord = (k: number) => k * P - (N / 2) * P;

/** Height of an overpass road at distance d (along the road) from its crossing. */
export function overpassProfile(d: number) {
  const O = overpassConfig;
  d = Math.abs(d);
  if (d <= O.deckHalf) return O.height;
  if (d >= O.rampEnd) return 0;
  const s = (O.rampEnd - d) / (O.rampEnd - O.deckHalf);
  const a = O.blend;
  const f = s < a ? (s * s) / (2 * a * (1 - a)) : s > 1 - a ? 1 - ((1 - s) * (1 - s)) / (2 * a * (1 - a)) : (s - a / 2) / (1 - a);
  return O.height * f;
}

export class RoadLayout {
  private rb = new Set<string>();
  private rounded = new Set<string>();
  readonly roundabouts: [number, number][];
  readonly overpasses: Overpass[];
  readonly bends: Bend[];
  readonly medians: RoadSeg[];

  constructor(readonly district: District) {
    this.overpasses = district.overpasses.map((o) => ({ ...o, x: roadCoord(o.node[0]), z: roadCoord(o.node[1]) }));
    this.bends = district.bends;
    this.medians = district.medians;
    this.roundabouts = district.roundabouts.filter(([i, j]) => i > 0 && j > 0 && i < N && j < N);
    for (const [i, j] of this.roundabouts) {
      this.rb.add(key(i, j));
      this.rounded.add(key(i, j));
    }
    // a share of the other crossings gets rounded corners (own RNG: the rest of the city stays as it was)
    const rand = rng(district.seed + 303);
    for (let i = 0; i <= N; i++) for (let j = 0; j <= N; j++) if (rand() < district.roundCorners) this.rounded.add(key(i, j));
    // the ramps fill the road right up to the block corners there
    for (const o of this.overpasses) this.rounded.delete(key(...o.node));
    for (const msg of checkLayout(district)) console.warn(`[roads] ${district.id}: ${msg}`);
  }

  /** Is the crossing at road node (i, j) a roundabout? */
  isRoundabout(i: number, j: number) {
    return this.rb.has(key(i, j));
  }

  /** The axis of the overpass at road node (i, j), or null. */
  overpassAt(i: number, j: number): Axis | null {
    return this.overpasses.find((o) => o.node[0] === i && o.node[1] === j)?.axis ?? null;
  }

  /** The bend on this road section, if any. */
  bendOn(road: Axis, k: number, seg: number) {
    return this.bends.find((b) => b.road === road && b.k === k && b.seg === seg);
  }

  hasMedian(road: Axis, k: number, seg: number) {
    return this.medians.some((m) => m.road === road && m.k === k && m.seg === seg);
  }

  /** Where (x, z) lies relative to a section: t along it (0..1 between the crossings' edges) and the lateral offset. */
  static local(sg: RoadSeg, x: number, z: number) {
    const c = roadCoord(sg.k);
    const a0 = roadCoord(sg.seg) + M;
    const along = sg.road === 'x' ? x : z;
    const lat = sg.road === 'x' ? z - c : x - c;
    return { t: (along - a0) / cfg.blockSize, lat };
  }

  /** Is (x, z) on the roadway of a bend section (where a block used to be, too)? Keeps sidewalk props off it. */
  inRoad(x: number, z: number, margin = 0.6) {
    for (const b of this.bends) {
      const { t, lat } = RoadLayout.local(b, x, z);
      if (t < 0 || t > 1) continue;
      if (Math.abs(lat - b.amp * bump(t)) < M + margin) return true;
    }
    return false;
  }

  /**
   * How far the curb on side `side` of block (i, j) moves outwards at fraction f along it
   * (f runs with +x on the n/s sides and +z on the w/e sides): + the sidewalk grows into the road,
   * − the road bites into the block.
   */
  edgeOffset(i: number, j: number, side: 'n' | 'e' | 's' | 'w', f: number) {
    const [road, k, seg, sign]: [Axis, number, number, number] =
      side === 'n' ? ['x', j, i, -1] : side === 's' ? ['x', j + 1, i, 1] : side === 'w' ? ['z', i, j, -1] : ['z', i + 1, j, 1];
    const b = this.bendOn(road, k, seg);
    return b ? sign * b.amp * bump(f) : 0;
  }

  /** Does block (i, j) have a bent side? */
  blockBent(i: number, j: number) {
    return !!(this.bendOn('x', j, i) || this.bendOn('x', j + 1, i) || this.bendOn('z', i, j) || this.bendOn('z', i + 1, j));
  }

  /**
   * Road height at (x, z) for something driving along x (`alongX`) or along z: an overpass only lifts
   * traffic on its own road, the cross road underneath stays at 0.
   */
  height(x: number, z: number, alongX: boolean) {
    for (const o of this.overpasses) {
      if ((o.axis === 'x') !== alongX) continue;
      const along = o.axis === 'x' ? x - o.x : z - o.z;
      const lat = o.axis === 'x' ? z - o.z : x - o.x;
      if (Math.abs(lat) <= cfg.roadWidth / 2 + 0.5 && Math.abs(along) < overpassConfig.rampEnd) return overpassProfile(along);
    }
    return 0;
  }

  /** Is (x, z) on an overpass road (ramps and deck, the road along `axis`, or any if omitted)? */
  onOverpass(x: number, z: number, axis?: Axis) {
    return this.overpasses.some((o) => {
      if (axis && o.axis !== axis) return false;
      const along = o.axis === 'x' ? x - o.x : z - o.z;
      const lat = o.axis === 'x' ? z - o.z : x - o.x;
      return Math.abs(lat) <= cfg.roadWidth / 2 + 0.6 && Math.abs(along) <= overpassConfig.rampEnd + 0.5;
    });
  }

  /**
   * Corner radii of block (i, j) in canvas order: top-left (−x −z), top-right, bottom-right, bottom-left.
   * Park blocks keep square corners (their paved rim is drawn as straight strips).
   */
  blockCorners(i: number, j: number): [number, number, number, number] {
    const isPark = this.district.parkBlocks.some(([a, b]) => a === i && b === j) || this.blockBent(i, j);
    const r = (ni: number, nj: number) => (!isPark && this.rounded.has(key(ni, nj)) ? roundaboutConfig.cornerRadius : 0);
    return [r(i, j), r(i + 1, j), r(i + 1, j + 1), r(i, j + 1)];
  }
}

/** Placement rules for roundabouts; returns what is wrong (empty = fine). */
export function checkLayout(d: District): string[] {
  const out: string[] = [];
  const [ci, cj] = decorConfig.timesSquare;
  const list = d.roundabouts;
  list.forEach(([i, j], k) => {
    if (i <= 0 || j <= 0 || i >= N || j >= N) out.push(`roundabout ${i},${j} is on the city edge (gates, boundary)`);
    if (Math.max(Math.abs(i - ci), Math.abs(j - cj)) <= 1) out.push(`roundabout ${i},${j} is at the centre crossing or next to it`);
    if (i === d.elevatedAvenue) out.push(`roundabout ${i},${j} is under the elevated train`);
    for (const [a, b] of list.slice(k + 1)) {
      if (Math.max(Math.abs(i - a), Math.abs(j - b)) < 2) out.push(`roundabouts ${i},${j} and ${a},${b} are next to each other`);
    }
  });
  const isRb = (i: number, j: number) => list.some(([a, b]) => a === i && b === j);
  const ops = d.overpasses;
  const opBlocks = new Set<string>();
  ops.forEach(({ node: [i, j], axis }, k) => {
    const name = `overpass ${i},${j} (${axis})`;
    const [ai, aj] = axis === 'x' ? [1, 0] : [0, 1];
    // the ramps run to the neighbouring crossings, which must be plain ones inside the city
    if (i - ai <= 0 || j - aj <= 0 || i + ai >= N || j + aj >= N || i <= 0 || j <= 0 || i >= N || j >= N) out.push(`${name} reaches the city edge`);
    if (Math.max(Math.abs(i - ci), Math.abs(j - cj)) <= 1) out.push(`${name} is at the centre crossing or next to it`);
    if (isRb(i, j) || isRb(i - ai, j - aj) || isRb(i + ai, j + aj)) out.push(`${name} meets a roundabout`);
    if (d.elevatedAvenue >= 0 && (axis === 'z' ? i === d.elevatedAvenue : Math.abs(i - d.elevatedAvenue) <= 1)) out.push(`${name} runs into the elevated train`);
    for (const o of ops.slice(k + 1)) {
      if (Math.abs(o.node[0] - i) + Math.abs(o.node[1] - j) < 3) out.push(`${name} and overpass ${o.node} are too close`);
    }
    for (const [bi, bj] of [[i - 1, j - 1], [i, j - 1], [i - 1, j], [i, j]]) opBlocks.add(key(bi, bj));
  });
  const special = [...d.parkBlocks, ...d.plazaBlocks, ...d.constructionBlocks, ...d.yardBlocks, d.landmarkBlock];
  const isSpecial = (i: number, j: number) => special.some(([a, b]) => a === i && b === j) || ((i === ci || i === ci - 1) && (j === cj || j === cj - 1));
  const used = new Set<string>();
  const sections = [...d.bends.map((b) => ({ ...b, kind: 'bend' })), ...d.medians.map((m) => ({ ...m, amp: 0, kind: 'median' }))];
  for (const sg of sections) {
    const name = `${sg.kind} ${sg.road}${sg.k}/${sg.seg}`;
    const id = `${sg.road},${sg.k},${sg.seg}`;
    if (used.has(id)) out.push(`${name} is used twice`);
    used.add(id);
    if (sg.seg < 0 || sg.seg >= N || sg.k < 0 || sg.k > N) out.push(`${name} is outside the grid`);
    // the two crossings at the ends of the section
    const ends: [number, number][] = sg.road === 'x' ? [[sg.seg, sg.k], [sg.seg + 1, sg.k]] : [[sg.k, sg.seg], [sg.k, sg.seg + 1]];
    for (const o of ops) {
      const along = o.axis === sg.road && (o.axis === 'x' ? o.node[1] === sg.k : o.node[0] === sg.k);
      if (ends.some(([a, b]) => a === o.node[0] && b === o.node[1])) out.push(`${name} touches overpass ${o.node}`);
      else if (along && Math.abs((o.axis === 'x' ? o.node[0] : o.node[1]) - (sg.seg + 0.5)) < 1.6) out.push(`${name} is on an overpass ramp`);
    }
    if (sg.k === ci && (sg.seg === ci - 1 || sg.seg === ci)) out.push(`${name} is at the centre crossing`);
    if (sg.road === 'z' && sg.k === d.elevatedAvenue) out.push(`${name} is under the elevated train`);
    if (sg.kind !== 'bend') continue;
    // blocks either side: (−lateral, +lateral)
    const [bm, bp]: [number, number][] = sg.road === 'x' ? [[sg.seg, sg.k - 1], [sg.seg, sg.k]] : [[sg.k - 1, sg.seg], [sg.k, sg.seg]];
    const inGrid = ([i, j]: [number, number]) => i >= 0 && j >= 0 && i < N && j < N;
    // the block the road swings into gives way (must be a plain lot); the other's sidewalk follows
    const into = sg.amp > 0 ? bp : bm;
    const away = sg.amp > 0 ? bm : bp;
    if (Math.abs(sg.amp) > bendConfig.maxBite && inGrid(into)) out.push(`${name} swings more than ${bendConfig.maxBite} m into a block`);
    if (inGrid(into) && isSpecial(...into)) out.push(`${name} swings into a park, plaza, site, yard, landmark or the centre`);
    if (!inGrid(into) && !(d.theme === 'harbor' && sg.road === 'x' && sg.k === N && sg.amp > 0)) out.push(`${name} swings out of the city (only the harbour quay has room)`);
    if (!inGrid(away) && !inGrid(into)) out.push(`${name} has no block`);
  }
  const h = N / 2;
  for (const [qi, qj] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
    const inQ = (i: number, j: number) => (qi < 0 ? i <= h : i >= h) && (qj < 0 ? j <= h : j >= h);
    if (!list.some(([i, j]) => inQ(i, j))) out.push(`no roundabout in the ${qj < 0 ? 'north' : 'south'}-${qi < 0 ? 'west' : 'east'} quarter`);
  }
  return out;
}
