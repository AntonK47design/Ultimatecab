/** Moving city traffic. */
export const trafficConfig = {
  count: { low: 8, medium: 12, high: 16 } as Record<string, number>,
  laneOffset: 2.7, // m right of the road centre line
  cruiseSpeed: 9.5, // m/s (~34 km/h)
  speedVariation: 1.5, // ± m/s per car
  turnSpeed: 5.5, // m/s through intersections
  accel: 3.5, // m/s²
  brake: 9, // m/s²
  straightChance: 0.5, // at intersections, else left/right
  lookAhead: 15, // m
  stopGap: 5.5, // m to the obstacle ahead (centre to centre)
  laneHalfWidth: 2.1, // m lateral window for obstacles ahead
  honkAfter: 1.2, // s blocked by the taxi before honking
  knockMinDeltaV: 1.5, // taxi velocity change that knocks a traffic car loose
  knockedTime: 6, // s before a knocked car is recycled (when out of sight)
  respawnMinDist: 70, // m from the taxi
  vanChance: 0.25,
};
