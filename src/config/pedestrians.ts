/** Pedestrians on the sidewalks. They never get hurt: they dive out of the way. */
export const pedestrianConfig = {
  count: { low: 24, medium: 40, high: 56 } as Record<string, number>,
  walkSpeed: [1.1, 1.6] as [number, number], // m/s
  crossSpeed: 2.0, // m/s on the crosswalk
  crossChance: 0.3, // at a corner
  waitForCarDist: 12, // m: wait at the curb while a car is this close to the crosswalk
  spawnMinDist: 35, // m from the taxi when recycled
  spawnMaxDist: 95,
  recycleDist: 110,
  // dodging the taxi
  dodgeMinSpeed: 2.5, // m/s taxi speed
  dodgeLookahead: 0.45, // s until the taxi would pass: they react at the last moment
  dodgeRadius: 2.4, // m: taxi passes closer than this → dive
  dodgeSpeed: 6.5, // m/s sideways (minimum)
  dodgeMaxSpeed: 13, // m/s: faster when the taxi is right on them
  dodgeClear: 3.0, // m: sideways distance from the taxi's line they aim to reach in time
  dodgeTime: 0.55, // s in the air
  dodgeHeight: 0.8, // m
};
