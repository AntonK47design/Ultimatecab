import { cityConfig as cfg } from '../config/city';
import { decorConfig } from '../config/decor';
import type { District } from '../config/districts';
import { rng } from './Merger';

/**
 * Road features that sit on the grid without changing it: roundabouts in place of a crossing and
 * rounded block corners. Placed by hand per district (config/districts.ts); this module turns the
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

const N = cfg.blocks;
const key = (i: number, j: number) => `${i},${j}`;

export class RoadLayout {
  private rb = new Set<string>();
  private rounded = new Set<string>();
  readonly roundabouts: [number, number][];

  constructor(readonly district: District) {
    this.roundabouts = district.roundabouts.filter(([i, j]) => i > 0 && j > 0 && i < N && j < N);
    for (const [i, j] of this.roundabouts) {
      this.rb.add(key(i, j));
      this.rounded.add(key(i, j));
    }
    // a share of the other crossings gets rounded corners (own RNG: the rest of the city stays as it was)
    const rand = rng(district.seed + 303);
    for (let i = 0; i <= N; i++) for (let j = 0; j <= N; j++) if (rand() < district.roundCorners) this.rounded.add(key(i, j));
    for (const msg of checkLayout(district)) console.warn(`[roads] ${district.id}: ${msg}`);
  }

  /** Is the crossing at road node (i, j) a roundabout? */
  isRoundabout(i: number, j: number) {
    return this.rb.has(key(i, j));
  }

  /**
   * Corner radii of block (i, j) in canvas order: top-left (−x −z), top-right, bottom-right, bottom-left.
   * Park blocks keep square corners (their paved rim is drawn as straight strips).
   */
  blockCorners(i: number, j: number): [number, number, number, number] {
    const isPark = this.district.parkBlocks.some(([a, b]) => a === i && b === j);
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
  const h = N / 2;
  for (const [qi, qj] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
    const inQ = (i: number, j: number) => (qi < 0 ? i <= h : i >= h) && (qj < 0 ? j <= h : j >= h);
    if (!list.some(([i, j]) => inQ(i, j))) out.push(`no roundabout in the ${qj < 0 ? 'north' : 'south'}-${qi < 0 ? 'west' : 'east'} quarter`);
  }
  return out;
}
