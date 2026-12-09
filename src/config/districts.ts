/**
 * Districts (M5): every district is its own map on the same road grid (same block size, so traffic
 * and pedestrians work unchanged), with its own look, landmark, money multiplier and star goals.
 * Districts unlock with stars; stars come from money per round.
 */
export type DistrictId = 'midtown' | 'brooklyn' | 'bronx' | 'docks';
export type Landmark = 'artDeco' | 'bridgeTower' | 'stadium' | 'gantry';

export interface District {
  id: DistrictId;
  name: string;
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
    streetTrees: 0.08,
    waterTanks: 0.15,
    shopSignChance: 0.75,
    fireEscapeChance: 0.5,
    scaffoldChance: 0.14,
    parkedCarChance: 0.32,
    trafficFactor: 1,
    pedFactor: 1,
    moneyFactor: 1,
    starGoals: [40, 80, 130],
    unlockStars: 0,
    avenues: ['Harbor Ave', 'Maple Ave', 'Liberty Ave', 'Grand Ave', 'Union Ave', 'Park Ave', 'Pine Ave', 'Lexton Ave', 'Bayside Ave', 'River Ave', 'Ferry Ave'],
    streets: ['60th St', '56th St', '52nd St', '48th St', '44th St', '40th St', '36th St', '32nd St', '28th St', '24th St', 'Canal St'],
    fog: 0xffd3a8,
  },
  {
    id: 'brooklyn',
    name: 'Brooklyn',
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
    streetTrees: 0.5,
    waterTanks: 0.45,
    shopSignChance: 0.6,
    fireEscapeChance: 0.25,
    scaffoldChance: 0.08,
    parkedCarChance: 0.45,
    trafficFactor: 1.1,
    pedFactor: 1.2,
    moneyFactor: 1.25,
    starGoals: [55, 105, 165],
    unlockStars: 2,
    avenues: ['Clover Ave', 'Hazel Ave', 'Brook Ave', 'Willow Ave', 'Garden Ave', 'Elm Ave', 'Cedar Ave', 'Linden Ave', 'Ivy Ave', 'Orchard Ave', 'Dock Ave'],
    streets: nums(1, 1),
    fog: 0xf6d2b4,
  },
  {
    id: 'bronx',
    name: 'The Bronx',
    blurb: 'blurb_bronx',
    seed: 41,
    minHeight: 10,
    maxHeight: 24,
    centreBoost: 10,
    colors: [[0xb0553a, 30], [0xc77a4e, 22], [0x8e4a3a, 18], [0xd9b48c, 15], [0x7b6a62, 15]],
    ringHeight: [14, 36],
    parkBlocks: [[8, 7], [8, 8]],
    plazaBlocks: [[2, 7], [6, 1], [7, 4]],
    constructionBlocks: [[1, 1], [4, 8], [8, 2]],
    yardBlocks: [],
    landmarkBlock: [6, 6],
    landmark: 'stadium',
    timesSquare: false,
    elevatedAvenue: 4,
    streetTrees: 0.2,
    waterTanks: 0.3,
    shopSignChance: 0.85,
    fireEscapeChance: 0.75,
    scaffoldChance: 0.18,
    parkedCarChance: 0.4,
    trafficFactor: 1.3,
    pedFactor: 1.1,
    moneyFactor: 1.5,
    starGoals: [70, 130, 205],
    unlockStars: 5,
    avenues: ['Concord Ave', 'Webb Ave', 'Tremont Ave', 'Jerome Ave', 'Burnside Ave', 'Fordham Ave', 'Grove Ave', 'Kings Ave', 'Valentine Ave', 'Morris Ave', 'Hunts Ave'],
    streets: nums(160, 2),
    fog: 0xffc9a0,
  },
  {
    id: 'docks',
    name: 'Harbor Docks',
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
    streetTrees: 0,
    waterTanks: 0.1,
    shopSignChance: 0.35,
    fireEscapeChance: 0.15,
    scaffoldChance: 0.05,
    parkedCarChance: 0.2,
    trafficFactor: 0.9,
    pedFactor: 0.6,
    moneyFactor: 1.8,
    starGoals: [85, 155, 245],
    unlockStars: 8,
    avenues: ['Pier 1 Rd', 'Pier 2 Rd', 'Pier 3 Rd', 'Crane Ave', 'Anchor Ave', 'Cargo Ave', 'Rope Ave', 'Tug Ave', 'Buoy Ave', 'Keel Ave', 'Wharf Ave'],
    streets: ['Ship St', 'Sail St', 'Mast St', 'Hull St', 'Dock St', 'Salt St', 'Tide St', 'Gull St', 'Port St', 'Bay St', 'Fog St'],
    fog: 0xdfd8cf,
  },
];

export const districtById = (id: string) => districts.find((d) => d.id === id) ?? districts[0];
