/** Mix levels and synthesis parameters for the procedural AudioEngine. */
export const audioConfig = {
  masterVolume: 0.9,
  defaultMusicVolume: 0.7,
  defaultSfxVolume: 0.9,
  busVehicle: 0.8,
  busSfx: 0.9,
  busVoice: 1.0,
  busMusic: 0.6,

  engineVolume: 0.55,
  engineCylinderFires: 4, // firings per revolution (V8)
  backfireChance: 0.55,
  backfireRpmFraction: 0.62,

  tireVolume: 0.42,
  rollVolume: 0.35,
  scrapeVolume: 0.5,
  suspensionVolume: 0.7,
  impactVolume: 0.9,
  hornVolume: 0.35,
  hornFreqs: [415, 523] as number[],

  impactMinDeltaV: 0.9, // m/s velocity change before an impact is audible
  impactCooldown: 0.1,
  landingMinSpeed: 2.2, // m/s vertical speed for a landing thump
  bumpMinCompressionVel: 1.4,
};
