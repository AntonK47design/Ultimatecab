/** General game / rendering settings. */
export const gameConfig = {
  physicsHz: 60,
  maxSubSteps: 4,
  maxPixelRatio: 2,
  /** dynamic resolution never goes below this, nor below the allowed max × share */
  minPixelRatio: 1,
  minPixelRatioShare: 0.7,
  /** direction arrow: at least this high above the taxi (m) … */
  arrowHeight: 2.75,
  /** … and above the chase camera, so it sits over the horizon and never hides the traffic ahead */
  arrowAboveCamera: 0.45,
  fogNear: 60,
  fogFar: 220, // at high quality; also the camera's far plane
  /** view distance per graphics quality (fog end, m): less city to draw on weak phones */
  fogFarByQuality: { low: 150, medium: 190, high: 220 } as Record<string, number>,
  spawn: { x: 0, y: 1.4, z: 10 },
};
