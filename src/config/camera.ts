/** Verfolgerkamera – see brief section "Kamera". */
export const cameraConfig = {
  distance: 7.5, // brief: 6 m – measured from the car's centre the rear got clipped on phones
  height: 3.2,
  lookAboveRoof: 0.5, // brief: 1 m above the roof – lowered to keep the whole taxi in frame
  roofHeight: 0.85, // roof height above chassis origin
  yawLag: 0.25, // s, spring delay on direction changes
  verticalLagGround: 0.08,
  verticalLagAir: 0.45, // camera stays behind on take-off, catches up on landing
  fovMin: 60,
  fovMax: 75,
  lookAheadMax: 3, // m towards steering direction
  lookAheadLag: 0.35,
  shakeMaxDuration: 0.3,
  shakeMaxAmplitude: 0.35,
  shakePerImpulse: 0.03, // amplitude per m/s of impact Δv
  obstaclePadding: 0.35,
  minDistance: 1.6,
  reverseDelay: 1.0, // s of reversing before the camera turns around
  reverseTurnLag: 1.2,
  // portrait screens (scaled in by how tall the screen is)
  portraitFov: 0.38, // +38 % vertical field of view
  portraitDistance: 0.3,
  portraitHeight: 0.45,
  portraitLookUp: 0.6, // m
};
