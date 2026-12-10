import type { NetworkSpec } from '../world/RoadNet';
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
