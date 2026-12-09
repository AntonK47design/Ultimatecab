/** Career (M5): bank, garage upgrades, paint jobs, daily bonus and the daily task. */
export const careerConfig = {
  /** upgrade levels 1..4: price per level and effect per level */
  upgradePrices: [150, 400, 900, 1800],
  engineSpeedPerLevel: 0.06, // top speed + launch acceleration
  engineAccelPerLevel: 0.09,
  tiresGripPerLevel: 0.07,
  /** time added to every round per level of the meter upgrade (s) */
  meterSecondsPerLevel: 4,

  /**
   * Paint jobs: `color` is the yellow cab's shade, `tint` the same paint toned for
   * the other vehicles (deep and glossy on the London cab, pastel on the Vespa).
   * 'classic' is always the vehicle's own colour (cars.ts).
   */
  paints: [
    { id: 'classic', color: 0xffc21a, price: 0, tint: {} },
    { id: 'lime', color: 0x9bd43a, price: 300, tint: { london: 0x4f7a2a, vespa: 0xc4e38a } },
    { id: 'pink', color: 0xff5c9a, price: 450, tint: { london: 0x8e2445, vespa: 0xf6a5c2 } },
    { id: 'sky', color: 0x47b3e8, price: 600, tint: { london: 0x2a5a8c, vespa: 0x9fd3ee } },
    { id: 'tangerine', color: 0xff8a2a, price: 800, tint: { london: 0xb5541f, vespa: 0xffb47a } },
    { id: 'midnight', color: 0x3b3561, price: 1200, tint: { london: 0x2b2a52, vespa: 0x46507e } },
    { id: 'gold', color: 0xd9a93a, price: 2500, tint: { london: 0xa8843a, vespa: 0xe8c86e } },
  ] as Paint[],

  /** daily bonus by streak day (day 7 and later: last value) */
  dailyBonus: [50, 75, 100, 150, 200, 250, 400],
  /** daily task reward */
  challengeReward: 250,

  /** garage: money for a rewarded video, and how often per session it is offered */
  garageAdCash: 250,
  garageAdsPerSession: 3,
};

export interface Paint {
  id: string;
  color: number;
  price: number;
  tint: Partial<Record<'london' | 'vespa', number>>;
}

/** The body colour a paint job gives a vehicle. */
export function paintColor(paint: Paint, car: { id: string; color: number }) {
  if (paint.id === 'classic') return car.color;
  return paint.tint[car.id as 'london' | 'vespa'] ?? paint.color;
}

export type UpgradeId = 'engine' | 'tires' | 'meter';
export const UPGRADES: UpgradeId[] = ['engine', 'tires', 'meter'];
export const MAX_LEVEL = careerConfig.upgradePrices.length;
