/**
 * Districts (M5): every district is its own map on the same road grid (same block size, so traffic
 * and pedestrians work unchanged), with its own look, landmark, money multiplier and star goals.
 * Districts unlock with stars; stars come from money per round. M6: each district drives differently
 * (road surface), has its own rule, passengers, ride lengths and sound; later ones pay more.
 */
import type { Wish } from './rules';
import type { Surface } from '../world/physics';

export type DistrictId = 'midtown' | 'brooklyn' | 'bronx' | 'docks';
/**
 * Each district's own rule, shown on its card and at the start of a round.
 * rushHour: rush passengers on time tip double · careful: every hard crash costs tip, a ride
 * without one pays extra · jumps: jump tips double · express: the time bonus pays double.
 */
export type DistrictRule = 'rushHour' | 'careful' | 'jumps' | 'express';
export const ruleConfig = {
  rushHourTip: 2, // × rush tip
  carefulCrashFee: 6, // $ (× district money) off the ride's tips per hard crash
  carefulCleanBonus: 0.3, // × fare extra for a ride without a hard crash
  jumpsTip: 2, // × jump tips
  expressTimeBonus: 2, // × time bonus
};

export interface DistrictSound {
  /** street bed: city traffic, or quieter with birds, or the harbour */
  bed: 'city' | 'birds' | 'harbor';
  /** car horns in the distance per minute */
  horns: number;
  /** distant sirens × the audio config rate */
  sirens: number;
  /** music: tempo (pitch kept) and a low-pass tint (Hz, 0 = none) */
  musicRate: number;
  musicTone: number;
}
export type Landmark = 'artDeco' | 'bridgeTower' | 'stadium' | 'gantry' | 'exchange';
/** visual style: facades, lamps, centre crossing, ground (see world/DistrictDress.ts, world/CityDecor.ts) */
export type Theme = 'midtown' | 'brownstone' | 'harbor' | 'finance';

export interface District {
  id: DistrictId;
  name: string;
  nameDe: string;
  theme: Theme;
  /** road surface between the blocks (grip in physics.ts) and its colour */
  road: Surface;
  roadColor: number;
  /** passenger wishes (relative weights) and ride length in blocks */
  wishes: Record<Wish, number>;
  rideBlocks: [number, number];
  rule: DistrictRule;
  sound: DistrictSound;
  /** one line on the district card (key in i18n) */
  blurb: string;
  seed: number;
  /** building heights (m) and the extra towards the centre */
  minHeight: number;
  maxHeight: number;
  centreBoost: number;
  /** building colours with weights */
  colors: [number, number][];
  /** colour of the backdrop ring */
  ringHeight: [number, number];
  parkBlocks: [number, number][];
  plazaBlocks: [number, number][];
  constructionBlocks: [number, number][];
  /** container yards with stacked boxes and ramps (docks) */
  yardBlocks: [number, number][];
  landmarkBlock: [number, number];
  landmark: Landmark;
  /** billboard crossing in the centre */
  timesSquare: boolean;
  /** elevated train on this avenue (road index), -1 = none */
  elevatedAvenue: number;
  /** roundabouts in place of these crossings (road node i, j; rules in world/RoadFeatures.ts) */
  roundabouts: [number, number][];
  /** share of the other crossings whose block corners are rounded (0..1) */
  roundCorners: number;
  /** overpasses: the road along `axis` climbs over this crossing, the cross road runs under it */
  overpasses: { node: [number, number]; axis: 'x' | 'z' }[];
  /**
   * bends: the road along `road` ('x' = a street, 'z' = an avenue) with index k swings sideways by
   * `amp` m between crossings seg and seg + 1 (+ towards +z / +x); rules in world/RoadFeatures.ts
   */
  bends: { road: 'x' | 'z'; k: number; seg: number; amp: number }[];
  /** medians: an island with trees on this road section, both directions swing round it */
  medians: { road: 'x' | 'z'; k: number; seg: number }[];
  /** glass towers: their colours (drawn with a shiny curtain-wall texture) and share of buildings */
  glassColors: number[];
  glassShare: number;
  /** buildings at the centre crossing are at least this tall (m) */
  centreMinHeight: number;
  /** foliage colours of the street trees */
  treeColors: number[];
  /** street trees along the curbs (0..1) */
  streetTrees: number;
  /** water tanks on low roofs (0..1) */
  waterTanks: number;
  shopSignChance: number;
  fireEscapeChance: number;
  scaffoldChance: number;
  parkedCarChance: number;
  /** traffic / pedestrians relative to the quality setting */
  trafficFactor: number;
  pedFactor: number;
  /** all money in the district (fares, tips) × this */
  moneyFactor: number;
  /** stars: money per round minute for 1, 2, 3 stars */
  starGoals: [number, number, number];
  /** total stars needed to unlock */
  unlockStars: number;
  avenues: string[];
  streets: string[];
  /** tint of the fog / horizon */
  fog: number;
}

const ord = (n: number) => {
  const t = n % 100;
  const s = t >= 11 && t <= 13 ? 'th' : ['th', 'st', 'nd', 'rd'][n % 10] ?? 'th';
  return `${n}${s ?? 'th'} St`;
};
const nums = (from: number, step: number) => Array.from({ length: 11 }, (_, i) => ord(from + i * step));

export const districts: District[] = [
  {
    id: 'midtown',
    name: 'Midtown',
    nameDe: 'Midtown',
    theme: 'midtown',
    road: 'asphalt',
    roadColor: 0x3b3842,
    wishes: { none: 2, rush: 3, cake: 0.6, party: 1, tourist: 1, grandpa: 0.6 },
    rideBlocks: [2, 5],
    rule: 'rushHour',
    sound: { bed: 'city', horns: 6, sirens: 1.3, musicRate: 1, musicTone: 0 },
    blurb: 'blurb_midtown',
    seed: 7,
    minHeight: 8,
    maxHeight: 40,
    centreBoost: 38,
    colors: [[0xe8cba7, 34], [0xb5654a, 28], [0x7c9bb5, 23], [0xd9c9b8, 15]],
    ringHeight: [18, 58],
    parkBlocks: [[1, 6], [2, 6], [1, 7], [2, 7]],
    plazaBlocks: [[7, 1], [3, 8]],
    constructionBlocks: [[7, 6], [1, 2]],
    yardBlocks: [],
    landmarkBlock: [6, 3],
    landmark: 'artDeco',
    timesSquare: true,
    elevatedAvenue: -1,
    roundabouts: [[2, 3], [7, 2], [8, 7], [2, 7], [5, 8]],
    roundCorners: 0.35,
    overpasses: [{ node: [3, 5], axis: 'z' }, { node: [7, 4], axis: 'x' }],
    bends: [
      { road: 'z', k: 7, seg: 8, amp: 5 },
      { road: 'x', k: 2, seg: 4, amp: -5 },
      { road: 'z', k: 2, seg: 3, amp: 5 },
      { road: 'x', k: 7, seg: 4, amp: 5 },
      { road: 'x', k: 9, seg: 1, amp: -5 },
    ],
    medians: [{ road: 'z', k: 6, seg: 0 }, { road: 'x', k: 1, seg: 2 }, { road: 'z', k: 8, seg: 4 }, { road: 'x', k: 8, seg: 6 }],
    glassColors: [],
    glassShare: 0,
    centreMinHeight: 26,
    treeColors: [0x5a9e4c, 0x6aae58],
    streetTrees: 0.08,
    waterTanks: 0.15,
    shopSignChance: 0.75,
    fireEscapeChance: 0.5,
    scaffoldChance: 0.14,
    parkedCarChance: 0.32,
    trafficFactor: 1.2,
    pedFactor: 1.1,
    moneyFactor: 1,
    starGoals: [40, 80, 130],
    unlockStars: 0,
    avenues: ['Harbor Ave', 'Maple Ave', 'Liberty Ave', 'Grand Ave', 'Union Ave', 'Park Ave', 'Pine Ave', 'Lexton Ave', 'Bayside Ave', 'River Ave', 'Ferry Ave'],
    streets: ['60th St', '56th St', '52nd St', '48th St', '44th St', '40th St', '36th St', '32nd St', '28th St', '24th St', 'Canal St'],
    fog: 0xffd3a8,
  },  {
    id: 'brooklyn',
    name: 'Brownstones',
    nameDe: 'Brownstones',
    theme: 'brownstone',
    road: 'cobble',
    roadColor: 0x5e5651,
    wishes: { none: 1, rush: 0.3, cake: 3, party: 0.5, tourist: 1, grandpa: 3 },
    rideBlocks: [2, 7],
    rule: 'careful',
    sound: { bed: 'birds', horns: 1, sirens: 0.5, musicRate: 0.94, musicTone: 2600 },
    blurb: 'blurb_brooklyn',
    seed: 23,
    minHeight: 9,
    maxHeight: 17,
    centreBoost: 6,
    colors: [[0x8a4b3a, 30], [0xa8644a, 25], [0x6e3e33, 15], [0xd8c3a5, 15], [0x9a8f86, 15]],
    ringHeight: [12, 30],
    parkBlocks: [[6, 6], [7, 6], [6, 7], [7, 7], [2, 2]],
    plazaBlocks: [[3, 6], [8, 2]],
    constructionBlocks: [[1, 8]],
    yardBlocks: [],
    landmarkBlock: [4, 3],
    landmark: 'bridgeTower',
    timesSquare: false,
    elevatedAvenue: -1,
    roundabouts: [[2, 4], [8, 2], [7, 7], [3, 8]],
    roundCorners: 0.35,
    overpasses: [{ node: [3, 3], axis: 'z' }, { node: [7, 4], axis: 'z' }, { node: [5, 8], axis: 'x' }],
    bends: [
      { road: 'z', k: 2, seg: 5, amp: 5 },
      { road: 'x', k: 2, seg: 6, amp: -5 },
      { road: 'z', k: 9, seg: 6, amp: -5 },
      { road: 'x', k: 9, seg: 3, amp: 5 },
      { road: 'x', k: 1, seg: 4, amp: 5 },
    ],
    medians: [{ road: 'z', k: 1, seg: 2 }, { road: 'x', k: 6, seg: 1 }, { road: 'z', k: 8, seg: 8 }, { road: 'x', k: 3, seg: 8 }],
    glassColors: [],
    glassShare: 0,
    centreMinHeight: 11,
    treeColors: [0xd9822b, 0xc0452f, 0xe0b13a, 0x6aae58, 0xb8562c],
    streetTrees: 0.4,
    waterTanks: 0.45,
    shopSignChance: 0.6,
    fireEscapeChance: 0.1,
    scaffoldChance: 0.08,
    parkedCarChance: 0.6,
    trafficFactor: 0.85,
    pedFactor: 1.2,
    moneyFactor: 1.25,
    starGoals: [55, 105, 165],
    unlockStars: 2,
    avenues: ['Clover Ave', 'Hazel Ave', 'Brook Ave', 'Willow Ave', 'Garden Ave', 'Elm Ave', 'Cedar Ave', 'Linden Ave', 'Ivy Ave', 'Orchard Ave', 'Dock Ave'],
    streets: nums(1, 1),
    fog: 0xf6d2b4,
  },  {
    id: 'docks',
    name: 'Harbor',
    nameDe: 'Hafen',
    theme: 'harbor',
    road: 'gravel',
    roadColor: 0x8f8574,
    wishes: { none: 1, rush: 0.5, cake: 0.4, party: 4, tourist: 0.5, grandpa: 0.4 },
    rideBlocks: [3, 8],
    rule: 'jumps',
    sound: { bed: 'harbor', horns: 1, sirens: 0.4, musicRate: 1, musicTone: 0 },
    blurb: 'blurb_docks',
    seed: 59,
    minHeight: 6,
    maxHeight: 13,
    centreBoost: 2,
    colors: [[0x7d8a92, 30], [0x5f7c78, 22], [0xa45a3f, 18], [0xb9b0a3, 18], [0x4d5a6b, 12]],
    ringHeight: [8, 22],
    parkBlocks: [],
    plazaBlocks: [[1, 4], [8, 5]],
    constructionBlocks: [[5, 8]],
    yardBlocks: [[2, 2], [3, 2], [6, 3], [7, 3], [2, 6], [6, 7], [7, 7], [4, 5]],
    landmarkBlock: [5, 2],
    landmark: 'gantry',
    timesSquare: false,
    elevatedAvenue: -1,
    roundabouts: [[3, 3], [8, 4], [3, 7], [7, 8]],
    roundCorners: 0.35,
    overpasses: [{ node: [5, 3], axis: 'x' }, { node: [7, 6], axis: 'z' }, { node: [2, 5], axis: 'z' }],
    bends: [
      { road: 'x', k: 10, seg: 0, amp: 9 },
      { road: 'x', k: 10, seg: 1, amp: 9 },
      { road: 'x', k: 10, seg: 2, amp: 9 },
      { road: 'x', k: 10, seg: 3, amp: 9 },
      { road: 'x', k: 10, seg: 4, amp: 9 },
      { road: 'x', k: 10, seg: 5, amp: 9 },
      { road: 'x', k: 10, seg: 6, amp: 9 },
      { road: 'x', k: 10, seg: 7, amp: 9 },
      { road: 'x', k: 10, seg: 8, amp: 9 },
      { road: 'x', k: 10, seg: 9, amp: 9 },
      { road: 'z', k: 9, seg: 2, amp: -5 },
      { road: 'x', k: 1, seg: 8, amp: 5 },
    ],
    medians: [{ road: 'z', k: 4, seg: 1 }, { road: 'x', k: 7, seg: 3 }],
    glassColors: [],
    glassShare: 0,
    centreMinHeight: 11,
    treeColors: [0x5a9e4c],
    streetTrees: 0,
    waterTanks: 0.1,
    shopSignChance: 0.35,
    fireEscapeChance: 0.15,
    scaffoldChance: 0.05,
    parkedCarChance: 0.2,
    trafficFactor: 0.75,
    pedFactor: 0.5,
    moneyFactor: 1.5,
    starGoals: [70, 130, 205],
    unlockStars: 5,
    avenues: ['Pier 1 Rd', 'Pier 2 Rd', 'Pier 3 Rd', 'Crane Ave', 'Anchor Ave', 'Cargo Ave', 'Rope Ave', 'Tug Ave', 'Buoy Ave', 'Keel Ave', 'Wharf Ave'],
    streets: ['Ship St', 'Sail St', 'Mast St', 'Hull St', 'Dock St', 'Salt St', 'Tide St', 'Gull St', 'Port St', 'Bay St', 'Fog St'],
    fog: 0xdfd8cf,
  },  {
    id: 'bronx',
    name: 'Financial District',
    nameDe: 'Finanzviertel',
    theme: 'finance',
    road: 'asphalt',
    roadColor: 0x34333b,
    wishes: { none: 1, rush: 4, cake: 0.3, party: 0.3, tourist: 0.5, grandpa: 0.3 },
    rideBlocks: [4, 9],
    rule: 'express',
    sound: { bed: 'city', horns: 4, sirens: 1, musicRate: 1.05, musicTone: 0 },
    blurb: 'blurb_bronx',
    seed: 41,
    minHeight: 18,
    maxHeight: 46,
    centreBoost: 34,
    colors: [[0x8fa3b5, 28], [0xc9c2b6, 24], [0x5f6b78, 20], [0xd8d2c4, 16], [0x7a8a99, 12]],
    ringHeight: [30, 70],
    parkBlocks: [[8, 7], [8, 8]],
    plazaBlocks: [[2, 7], [6, 1], [7, 4]],
    constructionBlocks: [[1, 1], [4, 8], [8, 2]],
    yardBlocks: [],
    landmarkBlock: [5, 4],
    landmark: 'exchange',
    timesSquare: false,
    elevatedAvenue: 4,
    roundabouts: [[2, 2], [7, 3], [6, 8], [2, 7]],
    roundCorners: 0.35,
    overpasses: [{ node: [7, 6], axis: 'x' }, { node: [2, 4], axis: 'z' }, { node: [6, 2], axis: 'z' }],
    bends: [
      { road: 'z', k: 8, seg: 5, amp: 5 },
      { road: 'x', k: 3, seg: 1, amp: -5 },
      { road: 'x', k: 9, seg: 6, amp: 5 },
      { road: 'z', k: 1, seg: 6, amp: -5 },
    ],
    medians: [{ road: 'z', k: 9, seg: 2 }, { road: 'x', k: 2, seg: 7 }, { road: 'x', k: 8, seg: 1 }, { road: 'z', k: 7, seg: 8 }],
    glassColors: [0x6f9cc2, 0x5a8fa8, 0x86a9c9, 0x4f7f99, 0x8fb5c4],
    glassShare: 0.5,
    centreMinHeight: 34,
    treeColors: [0x4f9a48, 0x5fae52],
    streetTrees: 0.04,
    waterTanks: 0.05,
    shopSignChance: 0.4,
    fireEscapeChance: 0.15,
    scaffoldChance: 0.18,
    parkedCarChance: 0.4,
    trafficFactor: 1.35,
    pedFactor: 0.9,
    moneyFactor: 1.8,
    starGoals: [85, 155, 245],
    unlockStars: 8,
    avenues: ['Pearl St', 'Water St', 'Front St', 'Gold St', 'William St', 'Nassau St', 'Broad St', 'Trinity Pl', 'Church St', 'Greenwich St', 'West St'],
    streets: ['Wall St', 'Pine St', 'Cedar St', 'Liberty St', 'Maiden Ln', 'John St', 'Fulton St', 'Ann St', 'Beekman St', 'Spruce St', 'Exchange Pl'],
    fog: 0xe9dccb,
  },
];

export const districtById = (id: string) => districts.find((d) => d.id === id) ?? districts[0];
