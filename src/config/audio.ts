/** Mix levels for the recorded sounds (public/sfx, CC0). */
export const audioConfig = {
  masterVolume: 0.9,
  defaultMusicVolume: 0.7,
  defaultSfxVolume: 0.9,
  busVehicle: 0.8,
  busSfx: 0.9,
  busVoice: 1.0,
  busMusic: 0.6,
  busAmbience: 0.55,

  // --- music (two recorded loops, see audio/Music.ts) ---
  musicTenseRate: 1.08, // last seconds of the round: faster, same pitch
  musicComboLeadAt: 3, // combo level that lifts the music a little
  musicLevels: { menu: 0.85, drive: 1.5 },

  // --- city ambience (see audio/Ambience.ts) ---
  ambienceTraffic: 0.35,
  ambienceBirds: 0.5, // Brownstones bird bed
  ambienceHorn: 0.25, // distant car horns
  ambienceGulls: 0.45,
  ambienceShipHorn: 0.5,
  ambienceSirenEvery: [14, 32] as [number, number], // s between distant sirens
  ambiencePigeonDist: 45, // m: pigeons audible near parks and plazas
  ambienceConstructionDist: 55, // m: jackhammer / clanks near building sites and scaffolds

  engineVolume: 1.6,
  backfireChance: 0, // backfire pops when lifting off (0 = off: sounded like shots)
  backfireRpmFraction: 0.62,

  tireVolume: 0.42,
  rollVolume: 0.35,
  scrapeVolume: 0.5,
  suspensionVolume: 0.7,
  impactVolume: 0.9,
  hornVolume: 0.17,
  voiceVolume: 0.75, // passenger lines
  screamVolume: 0.35, // pedestrians jumping out of the way

  impactMinDeltaV: 0.9, // m/s velocity change before an impact is audible
  impactCooldown: 0.1,
  landingMinSpeed: 2.2, // m/s vertical speed for a landing thump
  bumpMinCompressionVel: 1.4,
};
