import type { VehicleConfig } from './vehicle';

/**
 * Garage vehicles (M5): the yellow cab, the tall black London taxi and the Vespa,
 * each with its own body, collider and handling. `handling` overrides the base
 * values in vehicle.ts; garage upgrades are applied on top.
 */
export type CarId = 'cab' | 'london' | 'vespa';

export interface CarModel {
  id: CarId;
  price: number;
  /** body colour of the "classic" paint job */
  color: number;
  handling: Partial<VehicleConfig>;
  /** wheel attach points (physics): half track and axle positions, m */
  wheelX: number;
  wheelZFront: number;
  wheelZRear: number;
  /** chassis colliders: half extents and offset [hx, hy, hz, x, y, z] */
  chassis: [number, number, number, number, number, number][];
  /** size for the inertia tensor [width, height, length] */
  dims: [number, number, number];
  /** half size of the dent box (crash damage) */
  bodyHalf: [number, number, number];
  shadow: [number, number];
  /** engine recording (loop) and how far its pitch rises from idle to redline */
  engine: { sample: 'eng_cab' | 'eng_london' | 'eng_vespa'; rise: number };
  /** camera distance factor */
  camScale: number;
  /** gameplay advantages (shown on the garage card) */
  perks: {
    /** multiplies fares, time bonus and wish tips */
    fare: number;
    /** passengers get in and out below this speed (km/h) */
    stopKmh: number;
    /** extra seconds on the clock per delivery */
    deliveryTime: number;
    /** crashes count as this much softer: damage, combo break, cake, grandpa */
    toughness: number;
  };
}

export const cars: CarModel[] = [
  {
    id: 'cab',
    price: 0,
    color: 0xffc21a,
    handling: {},
    wheelX: 0.86,
    wheelZFront: -1.42,
    wheelZRear: 1.38,
    chassis: [
      [0.95, 0.32, 2.25, 0, -0.12, 0],
      [0.78, 0.24, 1.0, 0, 0.5, 0.2],
    ],
    dims: [1.84, 1.1, 4.5],
    bodyHalf: [0.93, 0.42, 2.22],
    shadow: [2.7, 5.3],
    engine: { sample: 'eng_cab', rise: 1.6 },
    camScale: 1,
    perks: { fare: 1, stopKmh: 10, deliveryTime: 0, toughness: 1 },
  },
  {
    // heavy and tall: sways more, but turns on a coin like the real thing
    id: 'london',
    price: 1500,
    color: 0x1e1e24,
    handling: {
      mass: 1700,
      centerOfMassY: -0.08,
      maxSpeed: 30.5,
      launchAccel: 14,
      steerAngleLow: 56,
      steerAngleHigh: 19,
      frontGrip: 1.95,
      rearGrip: 1.9,
      driftRearGrip: 0.62,
      maxBodyRoll: 11.5,
      bodyRollPerAccel: 1.05,
    },
    wheelX: 0.84,
    wheelZFront: -1.3,
    wheelZRear: 1.3,
    chassis: [
      [0.93, 0.32, 2.12, 0, -0.12, 0],
      [0.82, 0.36, 1.1, 0, 0.62, 0.25],
    ],
    dims: [1.84, 1.5, 4.3],
    bodyHalf: [0.92, 0.5, 2.1],
    shadow: [2.6, 5.0],
    engine: { sample: 'eng_london', rise: 1.3 },
    camScale: 1.05,
    // premium cab: passengers pay more, and it shrugs off knocks
    perks: { fare: 1.25, stopKmh: 10, deliveryTime: 0, toughness: 1.7 },
  },
  {
    // light and nimble: leans into corners, quick off the line, bounces off cars
    id: 'vespa',
    price: 2500,
    color: 0x7fd6c2,
    handling: {
      mass: 520,
      centerOfMassY: -0.3,
      wheelRadius: 0.3,
      maxSpeed: 30,
      launchAccel: 19,
      // tightest turning of the three: big lock at any speed and the grip to use it
      steerAngleLow: 62,
      steerAngleHigh: 20,
      steerFalloffPower: 1.6,
      // tyre side forces act at the centre of mass height: cornering cannot roll the scooter over
      lateralForceLift: 0.42,
      // more grip at the back than the front: the short wheelbase must not swing the tail out
      frontGrip: 2.4,
      rearGrip: 3.2,
      driftRearGrip: 0.7,
      driftMaxAngle: 26, // shallower slides than the cab (40)
      bodyRollPerAccel: -1.8, // negative: leans into the curve
      maxBodyRoll: 16,
      maxBodyPitch: 7,
      antiFlipAngle: 12,
      antiFlipGain: 18,
      antiRoll: 6000,
    },
    // the physics keeps a narrow invisible track so the scooter can't tip over
    wheelX: 0.42,
    wheelZFront: -0.7,
    wheelZRear: 0.7,
    chassis: [[0.34, 0.42, 0.95, 0, 0.1, 0]],
    dims: [0.8, 1.4, 2.0],
    bodyHalf: [0.34, 0.5, 0.95],
    shadow: [1.2, 2.5],
    engine: { sample: 'eng_vespa', rise: 1.7 },
    camScale: 0.85,
    // courier: hop on and off while rolling, extra time per ride, smaller fares
    perks: { fare: 0.85, stopKmh: 25, deliveryTime: 2, toughness: 1 },
  },
];

export const carById = (id: string) => cars.find((c) => c.id === id) ?? cars[0];
