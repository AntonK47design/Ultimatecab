/** Career (M5): bank, garage upgrades, paint jobs, daily bonus and the daily task. */
export const careerConfig = {
  /** upgrade levels 1..4: price per level and effect per level */
  upgradePrices: [150, 400, 900, 1800],
  engineSpeedPerLevel: 0.045, // top speed + launch acceleration
  engineAccelPerLevel: 0.07,
  tiresGripPerLevel: 0.05,
  /** time added to every round per level of the meter upgrade (s) */
  meterSecondsPerLevel: 3,

  paints: [
    { id: 'classic', color: 0xffc21a, price: 0 },
    { id: 'lime', color: 0x9bd43a, price: 300 },
    { id: 'pink', color: 0xff5c9a, price: 450 },
    { id: 'sky', color: 0x47b3e8, price: 600 },
    { id: 'tangerine', color: 0xff8a2a, price: 800 },
    { id: 'midnight', color: 0x3b3561, price: 1200 },
    { id: 'gold', color: 0xd9a93a, price: 2500 },
  ],

  /** daily bonus by streak day (day 7 and later: last value) */
  dailyBonus: [50, 75, 100, 150, 200, 250, 400],
  /** daily task reward */
  challengeReward: 250,

  /** garage: money for a rewarded video, and how often per session it is offered */
  garageAdCash: 250,
  garageAdsPerSession: 3,
};

export type UpgradeId = 'engine' | 'tires' | 'meter';
export const UPGRADES: UpgradeId[] = ['engine', 'tires', 'meter'];
export const MAX_LEVEL = careerConfig.upgradePrices.length;
