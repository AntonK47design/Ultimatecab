/**
 * Fahrphysik – all tuning values in one place. Mutated live by the debug panel.
 * Units: metres, seconds, kilograms, degrees where noted.
 */
export const vehicleConfig = {
  // --- world ---
  gravity: 13, // m/s², slightly heavier than earth for snappier jumps

  // --- chassis ---
  mass: 1200,
  /** Centre of mass relative to the chassis origin. Higher = more sway. */
  centerOfMassY: -0.18,
  inertiaScale: 1.6,
  linearDamping: 0.05,
  angularDamping: 0.6,

  // --- wheels / suspension ---
  wheelRadius: 0.44, // oversized wheels (art direction)
  wheelX: 0.86, // physics track (half)
  /** Visual wheel offset (half track): wheels sit outside the narrow body so body roll never cuts a tyre. */
  wheelVisualXFront: 1.12,
  wheelVisualXRear: 1.06,
  wheelZFront: -1.42,
  wheelZRear: 1.38,
  wheelAttachY: -0.08,
  suspensionRestLength: 0.45,
  /** Federfrequenz in Hz (brief: 1.4) */
  suspensionFrequency: 1.4,
  /** Dämpfungsverhältnis (brief: 0.3) */
  suspensionDamping: 0.3,
  antiRoll: 9000, // N per metre compression difference
  /** Lateral tyre forces act this far above the contact point (less roll torque = fewer rollovers). */
  lateralForceLift: 0.32,

  // --- engine / speed ---
  maxSpeed: 32, // m/s ≈ 115 km/h
  /** Launch acceleration at 0 m/s; falls off towards max speed (≈4 s to top speed). */
  launchAccel: 15,
  accelCurve: 3,
  brakeDecel: 20,
  reverseAccel: 7,
  maxReverseSpeed: 10,
  coastDrag: 0.25, // engine braking factor (1/s)
  airDrag: 0.0009,

  // --- grip / steering ---
  /** Lenkeinschlag bei 0 / bei Höchsttempo (deg) */
  steerAngleLow: 35,
  steerAngleHigh: 12,
  steerBuildTime: 0.2, // s to full lock
  steerReturnTime: 0.15, // s back to centre
  lateralStiffness: 32, // 1/s, how fast sideways velocity is killed
  frontGrip: 1.25, // friction coefficient
  rearGrip: 1.2,

  // --- drift ---
  /** Grip Hinterachse im Drift (0..1, brief: 55 %) */
  driftRearGrip: 0.55,
  driftMinSpeed: 11,
  driftMinSteer: 0.25,
  driftYawRate: 1.9, // target yaw rate (rad/s) at full steer while drifting
  driftYawGain: 5, // how hard the yaw-rate controller pulls (1/s)
  driftMaxAngle: 40, // deg, slip angle limiter so the taxi never spins out by itself
  driftAngleGain: 30,
  driftStraighten: 3.5, // with steering released the slide straightens itself (rad/s per rad)
  driftNoSteerExit: 0.45, // s without steering before the drift ends
  driftAngleDamping: 8, // kills yaw rate that would widen the slide past the limit
  driftGripRecover: 2.5, // 1/s, rear grip blends back after a drift (no snap)
  driftSpeedKeep: 0.88, // fraction of entry speed held while on the gas
  driftSpeedDecay: 1.5, // m/s² the held speed decays
  driftExitSpeed: 6,
  driftThrottleGrace: 0.35, // s without throttle before the drift ends
  driftBrakeFactor: 0.2, // brake strength while drifting (tap = mostly drift, not stop)

  // --- air ---
  airYawControl: 1.2, // rad/s² from steering while airborne ("kaum Kontrolle")
  airPitchStabilize: 0.8,

  // --- gearbox (4-speed automatic) ---
  gearTopSpeeds: [8.5, 16, 24, 33] as number[],
  idleRpm: 900,
  redlineRpm: 6400,
  shiftTime: 0.22,
  shiftDriveFactor: 0.3, // drive force while shifting (short "Einbruch")
  stallRpm: 2600, // torque-converter flare at standstill

  // --- body sway (visual Karosserie spring on top of the physics) ---
  /** Max. Seitenneigung (deg) */
  maxBodyRoll: 9,
  bodyRollPerAccel: 0.85, // deg per m/s² lateral acceleration
  maxBodyPitch: 5,
  bodyPitchPerAccel: 0.45,
  bodySwayFrequency: 1.4,
  bodySwayDamping: 0.3,
  bodyHeavePerAccel: 0.0035,
  maxBodyHeave: 0.14,

  // --- recovery ---
  flipRecoverDelay: 2.0, // s on roof/side before auto-righting
  antiFlipAngle: 26, // deg tilt before the self-stabilising torque kicks in
  antiFlipGain: 9, // rad/s² per rad beyond the angle
};

export type VehicleConfig = typeof vehicleConfig;
