/** Round rules, money, tips, combos and passenger wishes – all gameplay numbers in one place. */
export const rules = {
  // --- round ---
  startTime: 60, // s for the classic 1-minute round
  /** new players (tutorial not done): traffic grows from none to the normal amount over this time (s) */
  easyTrafficRamp: 50,
  roundMinutes: [1, 2, 3, 5, 10], // round length choices on the start screen (minutes)
  deliveryTimeBase: 6, // s extra time per delivery ...
  deliveryTimePerBlock: 1.3, // ... plus this per block of ride distance
  deliveryTimeMax: 18,
  continueSeconds: 20, // "Weiterfahren" (rewarded ad), once per round
  lowTimeWarning: 10, // s – timer turns pink and ticks

  // --- pickup / drop-off ---
  stopSpeed: 10 / 3.6, // m/s ("unter etwa 10 km/h")
  pickupRadius: 7, // m from the waiting passenger
  dropRadius: 7.5, // m from the destination
  boardTime: 0.6, // s boarding animation
  waitingPassengers: 6,
  waitingMaxDist: 170, // m: waiting passengers appear within this distance of the taxi
  minRideBlocks: 2,
  maxRideBlocks: 9,

  // --- fare ---
  fareBase: 4,
  farePerBlock: 2.5,
  parSpeed: 12, // m/s used for the par time
  parExtra: 6, // s
  timeBonusPerSecond: 0.6, // $ per second faster than par

  // --- stunt tips (paid at drop-off, only with a passenger aboard) ---
  nearMissTip: 3,
  nearMissDistance: 0.9, // m gap between taxi and car
  nearMissMinSpeed: 10, // m/s
  jumpMinAir: 0.45, // s
  jumpTipBase: 2,
  jumpTipPerSecond: 5,
  driftMinTime: 0.9, // s
  driftTipBase: 2,
  driftTipPerSecond: 3,
  comboStep: 0.25, // each combo level adds 25 % to stunt tips
  comboTimeout: 7, // s without a stunt before the combo ends
  comboBreakDeltaV: 4, // m/s impact that counts as a hard crash
  /** street lamps snap off like in GTA when hit at least this fast (m/s, 36 km/h); slower they are solid */
  lampKnockSpeed: 10,
  /** share of its speed the taxi keeps per lamp it knocks over */
  lampKnockKeep: 0.82,

  // --- wishes ---
  rushParFactor: 1.0, // rush countdown = par time × this
  rushTip: 8, // base tip doubled with the stunt tips when on time
  cakeTip: 35, // × remaining cake health
  // crashes hurt the cake and wake grandpa with the square of how hard they are (above crashSoftDeltaV):
  // a scrape at 4–5 m/s costs a few per cent, a head-on crash at 12+ m/s most or all of it
  crashSoftDeltaV: 3, // m/s
  cakeCrashDamage: 0.008, // health lost per (m/s above crashSoftDeltaV)²
  cakeLandingDamage: 0.012, // per m/s landing speed above 4
  partyMultiplier: 3,
  touristTip: 24, // sight passed on the way
  touristRadius: 27, // m from a block-centre sight (= driving along any side of the block)
  touristRadiusRoad: 14, // m from a sight on a crossing (Times Square)
  grandpaTip: 28, // he slept through the whole ride
  grandpaHorn: 0.55, // sleep lost per honk
  grandpaBrakeSpeed: 11, // m/s: full braking above this is a "Vollbremsung" ...
  grandpaBrakeDrain: 1.6, // ... and drains this much sleep per second
  grandpaCrash: 0.006, // sleep lost per (m/s above crashSoftDeltaV)² of a hard crash
  grandpaLanding: 0.06, // sleep lost per m/s of landing speed above 5
  wishWeights: { none: 1, rush: 1, cake: 1, party: 1, tourist: 1, grandpa: 1 } as Record<string, number>,
};

export type Wish = 'none' | 'rush' | 'cake' | 'party' | 'tourist' | 'grandpa';
