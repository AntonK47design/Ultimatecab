/** Visual effects: skid marks and tyre smoke / dust. */
export const fxConfig = {
  // skid marks
  skidMinSlip: 0.18, // wheel slip (0..1) before a mark is laid
  skidMinSpeed: 2.5, // m/s
  skidWidth: 0.3,
  skidSegmentLength: 0.22, // m between mark points
  skidLifetime: 14, // s until a mark has faded
  skidMaxOpacity: 0.85,
  skidMaxSegments: 6000,

  // smoke / dust
  smokeMinSlip: 0.25,
  smokeMinSpeed: 3,
  smokeRate: 6, // puffs per second per wheel at full slip ...
  smokeRatePerSpeed: 0.35, // ... plus this many per m/s
  smokeFrontFactor: 0.4, // front wheels smoke less than the driven rear wheels
  smokeMaxParticles: 160,
  smokeMaxScreenSize: 0.22, // max puff size as a fraction of screen height
  smokeLife: [0.9, 1.6] as [number, number],
  smokeStartSize: 0.5,
  smokeEndSize: 2.3,
  smokeOpacity: 0.48,
  smokeRise: 0.7, // m/s upward drift
};
