import type { NetworkSpec, Stroke } from '../world/RoadNet';
import { arc } from '../world/RoadNet';

/**
 * Road networks drawn by hand (districts without one use the classic 10 × 10 grid).
 * Coordinates in metres, x east, z south; the outer ring road runs at ±250 like the grid's,
 * so the tunnel gates (north, east, west at the middle) and the backdrop stay where they are.
 */
const E = 250;

/**
 * Brooklyn: two grids that do not line up (the streets jog at Brook Ave), a long diagonal
 * (Flatbush Ave) cutting through the west half with a roundabout at its middle crossing,
 * and a park in the south-east corner behind a curved road.
 */
export const brooklynNetwork: NetworkSpec = {
  strokes: [
    // outer ring
    { name: 'Front St', pts: [[-E, -E], [E, -E]] },
    { name: 'Dock Ave', pts: [[E, -E], [E, E]] },
    { name: 'Ocean Pkwy', pts: [[E, E], [-E, E]] },
    { name: 'Clover Ave', pts: [[-E, E], [-E, -E]] },
    // avenues (north–south)
    { name: 'Hazel Ave', pts: [[-170, -E], [-170, E]] },
    { name: 'Willow Ave', pts: [[-85, -E], [-85, E]] },
    { name: 'Brook Ave', pts: [[0, -E], [0, E]] },
    { name: 'Garden Ave', pts: [[80, -E], [80, E]] },
    { name: 'Elm Ave', pts: [[165, -E], [165, 77]] },
    // west streets, ending at Brook Ave
    { name: '1st St', pts: [[-E, -170], [0, -170]] },
    { name: '2nd St', pts: [[-E, -85], [0, -85]] },
    { name: '4th St', pts: [[-E, 80], [0, 80]] },
    { name: '5th St', pts: [[-E, 170], [0, 170]] },
    // the one street straight across the whole district
    { name: 'Atlantic Ave', pts: [[-E, 0], [E, 0]] },
    // east streets: they fan out from Atlantic Ave and meet Brook Ave in T-junctions
    { name: 'Pacific St', pts: [[80, -200], [E, -227]] },
    { name: 'Dean St', pts: [[0, -120], [E, -160]] },
    { name: 'Bergen St', pts: [[0, -50], [E, -90]] },
    { name: 'Union St', pts: [[0, 50], [E, 90]] },
    // straight at the park gate (aimed at the park's centre, so it meets the park road square on)
    { name: 'Carroll St', pts: [[0, 130], [141.7, 198]] },
    { name: 'President St', pts: [[0, 205], [80, 218]] },
    // the diagonal
    { name: 'Flatbush Ave', pts: [[-E, 80], [80, -E]] },
    // round the park
    { name: 'Prospect Park W', pts: arc(E, E, 120, -Math.PI / 2, -Math.PI, 20) },
  ],
  roundabouts: [[-85, -85]],
  tags: [
    { kind: 'park', at: [215, 215] },
    { kind: 'park', at: [-128, 125] },
    { kind: 'landmark', at: [-210, -210] },
    { kind: 'plaza', at: [-60, -120] },
    { kind: 'plaza', at: [40, 90] },
    { kind: 'site', at: [120, -160] },
  ],
};

const ord = (n: number) => `${n}${n % 10 === 1 && n % 100 !== 11 ? 'st' : n % 10 === 2 && n % 100 !== 12 ? 'nd' : n % 10 === 3 && n % 100 !== 13 ? 'rd' : 'th'}`;
const S = E / 6; // Midtown street spacing (13 streets, ring included)

/** A street at z from x0 to x1. */
const street = (name: string, z: number, x0: number, x1: number): Stroke => ({ name, pts: [[x0, z], [x1, z]] });

/**
 * Midtown: Manhattan proportions – avenues far apart, streets close together (fast up and down,
 * slow across) – with Broadway cutting diagonally through Times Square, where the two wedges between
 * Broadway and 7th Ave are plazas (the bow tie). A park in the north-east crossed by two
 * transverse roads, and one double-depth block for the Art Deco tower.
 */
const midtownStreets = (): Stroke[] => {
  const out: Stroke[] = [];
  for (let k = -5; k <= 5; k++) {
    const z = k * S;
    const name = `${ord(60 - 3 * (k + 6))} St`;
    if (k === -5 || k === -3) out.push(street(name, z, -E, 90), street(name, z, 180, E)); // ends at the park
    else if (k === 3) out.push(street(name, z, -E, -90), street(name, z, 0, E)); // the tower's double block
    else out.push(street(name, z, -E, E));
  }
  return out;
};

export const midtownNetwork: NetworkSpec = {
  strokes: [
    { name: '60th St', pts: [[-E, -E], [E, -E]] },
    { name: 'Lexington Ave', pts: [[E, -E], [E, E]] },
    { name: '24th St', pts: [[E, E], [-E, E]] },
    { name: '12th Ave', pts: [[-E, E], [-E, -E]] },
    { name: '10th Ave', pts: [[-180, -E], [-180, E]] },
    { name: '8th Ave', pts: [[-90, -E], [-90, E]] },
    { name: '7th Ave', pts: [[0, -E], [0, E]] },
    { name: '5th Ave', pts: [[90, -E], [90, E]] },
    { name: 'Park Ave', pts: [[180, -E], [180, E]] },
    ...midtownStreets(),
    // through crossings only (every second street, at the avenues), so no crossing sits too close to another
    { name: 'Broadway', pts: [[-180, -4 * S], [180, 4 * S]] },
  ],
  roundabouts: [],
  tags: [
    { kind: 'plaza', at: [-10, -25] },
    { kind: 'plaza', at: [10, 25] },
    { kind: 'park', at: [135, -230] },
    { kind: 'park', at: [135, -125] },
    { kind: 'park', at: [135, -60] },
    { kind: 'landmark', at: [-45, 125] },
    { kind: 'site', at: [-215, 62] },
  ],
};

/** Closed rounded rectangle (half size h, corner radius r), clockwise on the map from (0, −h). */
function roundedLoop(h: number, r: number, n = 8): [number, number][] {
  const c = h - r;
  const out: [number, number][] = [[0, -h]];
  const corners: [number, number, number][] = [
    [c, -c, -Math.PI / 2],
    [c, c, 0],
    [-c, c, Math.PI / 2],
    [-c, -c, Math.PI],
  ];
  for (const [cx, cz, a0] of corners) out.push(...arc(cx, cz, r, a0, a0 + Math.PI / 2, n));
  out.push([0, -h]);
  return out;
}

const L = 175; // the loop
/**
 * Financial District: a wide loop road with the elevated railway on it runs round the old town;
 * inside, crooked lanes meet at a six-way roundabout in front of the exchange, and only a few of them
 * reach the loop. Outside the loop, a band of blocks out to the ring road.
 * Fast the long way round, slow but short straight through.
 */
export const financeNetwork: NetworkSpec = {
  strokes: [
    // outer ring
    { name: 'South St', pts: [[-E, -E], [E, -E]] },
    { name: 'West St', pts: [[E, -E], [E, E]] },
    { name: 'Battery Pl', pts: [[E, E], [-E, E]] },
    { name: 'Pearl St', pts: [[-E, E], [-E, -E]] },
    // the loop, 20 m wide, and the roads out to the ring (the tunnel gates sit at the middle of three sides)
    { name: 'Exchange Loop', pts: roundedLoop(L, 70), width: 20 },
    { name: 'Broad St', pts: [[0, -E], [0, -L]] },
    { name: 'Broad St', pts: [[0, L], [0, E]] },
    { name: 'Water St', pts: [[L, 0], [E, 0]] },
    { name: 'Water St', pts: [[-E, 0], [-L, 0]] },
    { name: 'Gold St', pts: [[-100, -E], [-100, -L]] },
    { name: 'Gold St', pts: [[100, L], [100, E]] },
    { name: 'Front St', pts: [[100, -E], [100, -L]] },
    { name: 'Front St', pts: [[-100, L], [-100, E]] },
    { name: 'Ann St', pts: [[L, -100], [E, -100]] },
    { name: 'Ann St', pts: [[-E, 100], [-L, 100]] },
    { name: 'John St', pts: [[L, 100], [E, 100]] },
    { name: 'John St', pts: [[-E, -100], [-L, -100]] },
    // inside: the old town
    { name: 'Broadway', pts: [[0, -L], [-10, -90], [-30, 30], [-55, L]] },
    { name: 'Wall St', pts: [[-L, -45], [-12, -70], [L, -100]] },
    { name: 'Fulton St', pts: [[-95, -128], [-10, -130], [60, -140], [95, -136]] },
    { name: 'William St', pts: [[-100, -L], [-85, -50], [-110, 60], [-120, 112]] },
    { name: 'Nassau St', pts: [[100, -L], [95, -60], [75, 40], [100, 124]] },
    { name: 'Beaver St', pts: [[-30, 30], [60, 50], [L, 40]] },
    { name: 'Stone St', pts: [[-30, 30], [30, 105], [62, 132]] },
    { name: 'Whitehall St', pts: [[-30, 30], [-92, 118]] },
    { name: 'State St', pts: [[-30, 30], [-L, 0]] },
    { name: 'Exchange Pl', pts: [[-22, -12], [80, -2]] },
    { name: 'Maiden Ln', pts: [[-L, 100], [-60, 128], [20, 145], [L, 100]] },
  ],
  roundabouts: [[-30, 30]],
  elevated: 'Exchange Loop',
  tags: [
    { kind: 'landmark', at: [35, -40] },
    { kind: 'park', at: [215, 175] },
    { kind: 'park', at: [-10, 95] },
    { kind: 'plaza', at: [-215, -215] },
  ],
};

/**
 * Harbour: a canal splits the district. North of it the container terminal (big yards between
 * narrow lanes), south of it the old harbour streets and an inner basin with three piers that end
 * in ramps over the water. Four bridges cross the canal; the middle one is a raised bascule bridge,
 * closed to traffic: the taxi has to jump the gap.
 */
const CN = 10; // canal: quay roads north and south of the water
const CS = 50;
const QY = 165; // quay street along the basin
export const docksNetwork: NetworkSpec = {
  strokes: [
    // outer ring
    { name: 'Ferry St', pts: [[-E, -E], [E, -E]] },
    { name: 'Terminal Ave', pts: [[E, -E], [E, E]] },
    { name: 'Harbor Rd', pts: [[E, E], [-E, E]] },
    { name: 'Pier Ave', pts: [[-E, E], [-E, -E]] },
    // the canal
    { name: 'North Quay', pts: [[-E, CN], [E, CN]] },
    { name: 'South Quay', pts: [[-E, CS], [E, CS]] },
    // container terminal: wide avenues, a cross road, narrow lanes between the yards
    { name: 'Crane Ave', pts: [[-130, -E], [-130, CN]] },
    { name: 'Gate Ave', pts: [[0, -E], [0, CN]] },
    { name: 'Stack Ave', pts: [[130, -E], [130, CN]] },
    { name: 'Terminal Rd', pts: [[-E, -120], [E, -120]] },
    { name: 'Reefer Ln', pts: [[-E, -185], [0, -185]], width: 9 },
    { name: 'Lashing Ln', pts: [[-130, -55], [E, -55]], width: 9 },
    { name: 'Bay 1', pts: [[-195, -120], [-195, CN]], width: 9 },
    { name: 'Bay 2', pts: [[-65, -E], [-65, -120]], width: 9 },
    { name: 'Bay 3', pts: [[65, -120], [65, CN]], width: 9 },
    { name: 'Bay 4', pts: [[195, -E], [195, -120]], width: 9 },
    // bridges over the canal
    { name: 'Iron Bridge', pts: [[-130, CN], [-130, CS]] },
    { name: 'Bascule Bridge', pts: [[0, CN], [0, CS]], closed: true },
    { name: 'Swing Bridge', pts: [[130, CN], [130, CS]] },
    // old harbour streets
    { name: 'Net St', pts: [[-170, CS], [-170, E]] },
    { name: 'Main St', pts: [[0, CS], [0, QY]] },
    { name: 'Cannery Row', pts: [[170, CS], [170, E]] },
    { name: 'Market St', pts: [[-E, 108], [E, 108]] },
    { name: 'Rope Walk', pts: [[-130, CS], [-72, 108]] },
    { name: 'Chandler St', pts: [[-72, 108], [-72, QY]] },
    { name: 'Tar St', pts: [[85, CS], [85, 108]] },
    { name: 'Salt Ln', pts: [[-E, 205], [-170, 205]], width: 9 },
    { name: 'Smoke Ln', pts: [[170, 205], [E, 205]], width: 9 },
    // the basin: quay street and three piers
    { name: 'Quay St', pts: [[-170, QY], [170, QY]] },
    { name: 'Pier 1', pts: [[-110, QY], [-110, 222]], width: 12 },
    { name: 'Pier 2', pts: [[0, QY], [0, 222]], width: 12 },
    { name: 'Pier 3', pts: [[110, QY], [110, 222]], width: 12 },
  ],
  roundabouts: [],
  tags: [
    // canal and basin
    { kind: 'water', at: [-200, 30] },
    { kind: 'water', at: [-60, 30] },
    { kind: 'water', at: [60, 30] },
    { kind: 'water', at: [200, 30] },
    { kind: 'water', at: [-140, 215] },
    { kind: 'landmark', at: [-30, -90] },
    { kind: 'park', at: [-215, 230] },
    { kind: 'plaza', at: [-40, 140] },
    { kind: 'site', at: [210, 80] },
  ],
  zones: [{ kind: 'yard', rect: [-E, -E, E, CN] }],
};
