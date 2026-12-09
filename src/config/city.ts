/** City layout ("kleiner Stadtausschnitt", 6 × 6 blocks). */
export const cityConfig = {
  blocks: 6,
  blockSize: 36, // m, incl. sidewalk
  roadWidth: 14, // m
  sidewalkWidth: 3.2,
  sidewalkHeight: 0.15,
  minBuildingHeight: 8,
  maxBuildingHeight: 42,
  parkedCarChance: 0.32,
  seed: 7,
  parkBlock: [1, 4] as [number, number],
  plazaBlock: [4, 1] as [number, number],
  spawnRoad: { x: 0, z: 20, yaw: 0 },
};

/** pitch between road centre lines */
export const cityPitch = cityConfig.blockSize + cityConfig.roadWidth;
