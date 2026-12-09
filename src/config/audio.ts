/** Mix levels and synthesis parameters for the procedural AudioEngine. */
export const audioConfig = {
  masterVolume: 0.9,
  defaultMusicVolume: 0.7,
  defaultSfxVolume: 0.9,
  busVehicle: 0.8,
  busSfx: 0.9,
  busVoice: 1.0,
  busMusic: 0.6,
  busAmbience: 0.55,

  // --- music (procedural surf / garage rock, see audio/Music.ts) ---
  musicBpm: 152,
  musicTenseBpm: 168, // last seconds of the round
  musicComboLeadAt: 3, // combo level that brings in the lead guitar
  musicLevels: { drums: 0.85, bass: 0.75, rhythm: 0.42, lead: 0.36, arp: 0.4, perc: 0.5 } as Record<string, number>,

  // --- city ambience (see audio/Ambience.ts) ---
  ambienceTraffic: 0.35,
  ambienceSirenEvery: [14, 32] as [number, number], // s between distant sirens
  ambiencePigeonDist: 45, // m: pigeons audible near parks and plazas
  ambienceConstructionDist: 55, // m: jackhammer / clanks near building sites and scaffolds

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
