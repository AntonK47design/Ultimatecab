/** City layout: Midtown, 10 × 10 blocks on a road grid. Grid indices run 0..blocks-1 (blocks) / 0..blocks (roads). */
export const cityConfig = {
  blocks: 10,
  blockSize: 36, // m, incl. sidewalk
  roadWidth: 14, // m
  sidewalkWidth: 3.2,
  sidewalkHeight: 0.15,
  minBuildingHeight: 8,
  maxBuildingHeight: 40,
  /** extra height towards the middle of Midtown (skyscraper core), m */
  centreHeightBoost: 38,
  parkedCarChance: 0.32,
  seed: 7,
  /** 2 × 2 blocks of park with paths, trees and grass humps */
  parkBlocks: [[1, 6], [2, 6], [1, 7], [2, 7]] as [number, number][],
  /** plazas with skate ramps */
  plazaBlocks: [[7, 1], [3, 8]] as [number, number][],
  /** building sites: dirt ramps, a tower crane, fences */
  constructionBlocks: [[7, 6], [1, 2]] as [number, number][],
  /** the landmark art-deco tower */
  landmarkBlock: [6, 3] as [number, number],
  spawnRoad: { x: 0, z: 20, yaw: 0 },
  /** size of a render chunk (m): the city is split so off-screen parts are skipped */
  chunkSize: 150,
};

/** pitch between road centre lines */
export const cityPitch = cityConfig.blockSize + cityConfig.roadWidth;
