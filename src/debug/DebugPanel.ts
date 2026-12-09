import { cameraConfig } from '../config/camera';
import { audioConfig } from '../config/audio';
import { vehicleConfig } from '../config/vehicle';

export const debugEnabled = import.meta.env.DEV || new URLSearchParams(location.search).has('debug');

/**
 * lil-gui panel with every tuning value. Loaded lazily, only in dev mode or with ?debug,
 * so it never ships in the normal player path.
 */
export async function createDebugPanel(hooks: { onMassChange: () => void; onGravityChange: () => void; onReset: () => void }) {
  const { default: GUI } = await import('lil-gui');
  const gui = new GUI({ title: 'Tuning' });
  gui.close();

  const v = vehicleConfig;
  const chassis = gui.addFolder('Chassis');
  chassis.add(v, 'gravity', 5, 25, 0.1).onChange(hooks.onGravityChange);
  chassis.add(v, 'mass', 400, 3000, 10).onChange(hooks.onMassChange);
  chassis.add(v, 'centerOfMassY', -0.8, 0.4, 0.01).name('Schwerpunkt Y').onChange(hooks.onMassChange);
  chassis.add(v, 'inertiaScale', 0.5, 4, 0.05).onChange(hooks.onMassChange);
  chassis.add(v, 'angularDamping', 0, 3, 0.05).onChange(hooks.onMassChange);
  chassis.close();

  const susp = gui.addFolder('Federung');
  susp.add(v, 'suspensionFrequency', 0.6, 4, 0.05).name('Federfrequenz Hz');
  susp.add(v, 'suspensionDamping', 0.05, 1.5, 0.01).name('Dämpfung');
  susp.add(v, 'suspensionRestLength', 0.2, 0.8, 0.01);
  susp.add(v, 'antiRoll', 0, 30000, 100);
  susp.add(v, 'lateralForceLift', 0, 0.8, 0.01);
  susp.close();

  const drive = gui.addFolder('Antrieb');
  drive.add(v, 'maxSpeed', 10, 60, 0.5).name('Höchstgeschw. m/s');
  drive.add(v, 'launchAccel', 4, 40, 0.5);
  drive.add(v, 'accelCurve', 0.5, 4, 0.05);
  drive.add(v, 'brakeDecel', 5, 50, 0.5);
  drive.add(v, 'reverseAccel', 1, 20, 0.5);
  drive.add(v, 'coastDrag', 0, 2, 0.01);
  drive.add(v, 'shiftTime', 0, 0.6, 0.01);
  drive.add(v, 'shiftDriveFactor', 0, 1, 0.01);
  drive.close();

  const steer = gui.addFolder('Lenkung & Grip');
  steer.add(v, 'steerAngleLow', 10, 50, 0.5).name('Einschlag 0 km/h °');
  steer.add(v, 'steerAngleHigh', 3, 40, 0.5).name('Einschlag max °');
  steer.add(v, 'steerBuildTime', 0.01, 0.8, 0.01);
  steer.add(v, 'steerReturnTime', 0.01, 0.8, 0.01);
  steer.add(v, 'lateralStiffness', 5, 80, 1);
  steer.add(v, 'frontGrip', 0.3, 3, 0.05);
  steer.add(v, 'rearGrip', 0.3, 3, 0.05);
  steer.close();

  const drift = gui.addFolder('Drift & Luft');
  drift.add(v, 'driftRearGrip', 0.1, 1, 0.01).name('Grip hinten Drift');
  drift.add(v, 'driftMinSpeed', 2, 25, 0.5);
  drift.add(v, 'driftYawRate', 0, 5, 0.05);
  drift.add(v, 'driftYawGain', 0, 20, 0.1);
  drift.add(v, 'driftMaxAngle', 5, 80, 1);
  drift.add(v, 'driftSpeedKeep', 0, 1, 0.01);
  drift.add(v, 'driftAngleGain', 0, 80, 1);
  drift.add(v, 'driftGripRecover', 0.2, 10, 0.1);
  drift.add(v, 'antiFlipGain', 0, 30, 0.5);
  drift.add(v, 'driftThrottleGrace', 0, 1.5, 0.05);
  drift.add(v, 'driftBrakeFactor', 0, 1, 0.01);
  drift.add(v, 'airYawControl', 0, 5, 0.05);
  drift.add(v, 'airPitchStabilize', 0, 5, 0.05);
  drift.close();

  const body = gui.addFolder('Karosserie (visuell)');
  body.add(v, 'maxBodyRoll', 0, 20, 0.5).name('Max. Neigung °');
  body.add(v, 'bodyRollPerAccel', 0, 3, 0.05);
  body.add(v, 'maxBodyPitch', 0, 12, 0.5);
  body.add(v, 'bodyPitchPerAccel', 0, 2, 0.05);
  body.add(v, 'bodySwayFrequency', 0.5, 4, 0.05).name('Frequenz Hz');
  body.add(v, 'bodySwayDamping', 0.05, 1.5, 0.01).name('Dämpfung');
  body.add(v, 'bodyHeavePerAccel', 0, 0.02, 0.0005);
  body.close();

  const cam = gui.addFolder('Kamera');
  const c = cameraConfig;
  cam.add(c, 'distance', 2, 15, 0.1);
  cam.add(c, 'height', 0.5, 10, 0.1);
  cam.add(c, 'lookAboveRoof', -1, 4, 0.1);
  cam.add(c, 'yawLag', 0, 1.5, 0.01);
  cam.add(c, 'verticalLagAir', 0, 2, 0.01);
  cam.add(c, 'fovMin', 30, 100, 1);
  cam.add(c, 'fovMax', 30, 120, 1);
  cam.add(c, 'lookAheadMax', 0, 8, 0.1);
  cam.add(c, 'shakePerImpulse', 0, 0.2, 0.005);
  cam.close();

  const au = gui.addFolder('Audio');
  const a = audioConfig;
  au.add(a, 'engineVolume', 0, 1.5, 0.01);
  au.add(a, 'engineCylinderFires', 1, 8, 1);
  au.add(a, 'backfireChance', 0, 1, 0.01);
  au.add(a, 'tireVolume', 0, 1.5, 0.01);
  au.add(a, 'rollVolume', 0, 1.5, 0.01);
  au.add(a, 'scrapeVolume', 0, 1.5, 0.01);
  au.add(a, 'suspensionVolume', 0, 1.5, 0.01);
  au.add(a, 'impactVolume', 0, 1.5, 0.01);
  au.close();

  gui.add({ reset: hooks.onReset }, 'reset').name('Taxi zurücksetzen (R)');
  gui
    .add({ dump: () => console.log(JSON.stringify({ vehicleConfig, cameraConfig, audioConfig }, null, 2)) }, 'dump')
    .name('Werte in Konsole ausgeben');
  return gui;
}
