/** Visual crash damage on the taxi. */
export const damageConfig = {
  minDeltaV: 2.2, // m/s – softer bumps leave no dent
  dentPerDeltaV: 0.028, // m of dent per m/s above minDeltaV
  maxDentPerHit: 0.2, // m
  maxDent: 0.38, // m total per vertex
  dentRadius: 0.75, // m falloff radius of a dent
  levelPerHit: 0.12, // overall wreck level per full-strength hit
  bumperHangAt: 0.9, // region damage before a bumper hangs down ...
  bumperOffAt: 2.0, // ... and falls off
  smokeFrom: 0.55, // wreck level where the hood starts smoking
};
