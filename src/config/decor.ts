/** Street dressing on the city's facades. */
export const decorConfig = {
  shopSignChance: 0.75, // per street-facing facade
  bladeSignChance: 0.3,
  fireEscapeChance: 0.5,
  scaffoldChance: 0.14,
  maxScaffolds: 26,
  /** Road crossing (grid indices) dressed up like Times Square. [5, 5] = centre, in view at the start. */
  timesSquare: [5, 5] as [number, number],
  timesSquareMinHeight: 26, // m, buildings around it are at least this tall
};
