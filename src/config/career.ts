/** Career (M5): bank, garage upgrades, daily bonus and the daily task (cab body styles: cabDesigns.ts). */
export const careerConfig = {
  /** upgrade levels 1..4: price per level and effect per level */
  upgradePrices: [150, 400, 900, 1800],
  engineSpeedPerLevel: 0.06, // top speed + launch acceleration
  engineAccelPerLevel: 0.09,
  tiresGripPerLevel: 0.07,
  /** time added to every round per level of the meter upgrade (s) */
  meterSecondsPerLevel: 4,

  /** paint jobs of earlier versions (replaced by cab body styles): refunded once at these prices */
  legacyPaintPrices: { lime: 300, pink: 450, sky: 600, tangerine: 800, midnight: 1200, gold: 2500 } as Record<string, number>,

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
