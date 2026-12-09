import RAPIER from '@dimforge/rapier3d-compat';
import * as THREE from 'three';
import { cameraConfig as cfg } from '../config/camera';
import { gameConfig } from '../config/game';
import { vehicleConfig } from '../config/vehicle';
import { QUERY_STATIC } from '../world/physics';
import type { Taxi } from '../vehicle/Taxi';

const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));
/** Frame-rate independent exponential approach factor. */
const follow = (dt: number, lag: number) => (lag <= 0 ? 1 : 1 - Math.exp(-dt / lag));
const wrapAngle = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));

/**
 * Spring-mounted chase camera: lags slightly behind direction changes,
 * stays back on take-off and never clips into walls.
 */
export class FollowCamera {
  readonly camera: THREE.PerspectiveCamera;
  private yaw = 0;
  private focusY = 0;
  private lookAhead = 0;
  private reverseTimer = 0;
  private shakeTime = 0;
  private shakeDuration = 0;
  private shakeAmp = 0;
  private fov = cfg.fovMin;

  /** 0 in landscape, rising to 1 for a tall phone in portrait (9:16 and narrower). */
  get portrait() {
    const a = this.camera.aspect;
    return a >= 1 ? 0 : Math.min(1, (1 - a) / (1 - 9 / 16));
  }
  private initialised = false;
  private ray = new RAPIER.Ray({ x: 0, y: 0, z: 0 }, { x: 0, y: 0, z: 1 });
  private look = new THREE.Vector3();
  private desired = new THREE.Vector3();

  constructor(
    aspect: number,
    private world: RAPIER.World,
  ) {
    this.camera = new THREE.PerspectiveCamera(cfg.fovMin, aspect, 0.1, gameConfig.fogFar + 20) // nothing past the fog is drawn;
  }

  /** Jump straight to the chase position on the next update (after a reset). */
  snap() {
    this.initialised = false;
  }

  shake(impulse: number) {
    const amp = clamp(impulse * cfg.shakePerImpulse, 0, cfg.shakeMaxAmplitude);
    if (amp < this.shakeAmp * (this.shakeTime / Math.max(1e-3, this.shakeDuration))) return;
    this.shakeAmp = amp;
    this.shakeDuration = clamp(0.1 + amp, 0.1, cfg.shakeMaxDuration);
    this.shakeTime = this.shakeDuration;
  }

  update(dt: number, taxi: Taxi) {
    const pos = taxi.renderPos;
    const fwd = taxi.forward;
    const carYaw = Math.atan2(-fwd.x, -fwd.z);
    const airborne = taxi.groundedCount === 0;

    // Reverse: after a moment of backing up, swing around slowly.
    if (taxi.forwardSpeed < -1) this.reverseTimer += dt;
    else this.reverseTimer = 0;
    const reversing = this.reverseTimer > cfg.reverseDelay;
    const targetYaw = reversing ? carYaw + Math.PI : carYaw;

    if (!this.initialised) {
      this.yaw = targetYaw;
      this.focusY = pos.y;
      this.initialised = true;
    }

    // Upside-down / vertical forward vectors give unstable yaw – hold yaw then.
    const flat = Math.hypot(fwd.x, fwd.z);
    if (flat > 0.2) {
      const lag = reversing ? cfg.reverseTurnLag : cfg.yawLag;
      this.yaw += wrapAngle(targetYaw - this.yaw) * follow(dt, lag);
    }

    this.focusY += (pos.y - this.focusY) * follow(dt, airborne ? cfg.verticalLagAir : cfg.verticalLagGround);

    // look-ahead into the steering direction, scaled by speed
    const speedFrac = clamp(Math.abs(taxi.forwardSpeed) / vehicleConfig.maxSpeed, 0, 1);
    const laTarget = taxi.steer * cfg.lookAheadMax * Math.min(1, speedFrac * 2);
    this.lookAhead += (laTarget - this.lookAhead) * follow(dt, cfg.lookAheadLag);

    const sinY = Math.sin(this.yaw);
    const cosY = Math.cos(this.yaw);
    // camera forward = (−sin, 0, −cos); right = (cos, 0, −sin)
    const look = this.look.set(
      pos.x + cosY * this.lookAhead,
      this.focusY + cfg.roofHeight + cfg.lookAboveRoof,
      pos.z - sinY * this.lookAhead,
    );
    // portrait screens: a bit further back, higher and wider, so the road ahead stays in view
    const pt = this.portrait;
    const distance = cfg.distance * (1 + cfg.portraitDistance * pt);
    const height = cfg.height * (1 + cfg.portraitHeight * pt);
    look.y += cfg.portraitLookUp * pt;
    const desired = this.desired.set(pos.x + sinY * distance, this.focusY + height, pos.z + cosY * distance);

    // obstacle check: never put the camera inside a building
    const dir = desired.clone().sub(look);
    const dist = dir.length();
    dir.divideScalar(dist);
    this.ray.origin = { x: look.x, y: look.y, z: look.z };
    this.ray.dir = { x: dir.x, y: dir.y, z: dir.z };
    const hit = this.world.castRay(this.ray, dist, true, undefined, QUERY_STATIC, undefined, taxi.body);
    if (hit) {
      const d = Math.max(cfg.minDistance, hit.timeOfImpact - cfg.obstaclePadding);
      desired.copy(look).addScaledVector(dir, d);
    }

    this.camera.position.copy(desired);

    // shake
    if (this.shakeTime > 0) {
      this.shakeTime -= dt;
      const a = this.shakeAmp * Math.max(0, this.shakeTime / this.shakeDuration);
      this.camera.position.x += (Math.random() - 0.5) * 2 * a;
      this.camera.position.y += (Math.random() - 0.5) * 2 * a;
      this.camera.position.z += (Math.random() - 0.5) * 2 * a;
    }

    this.camera.lookAt(look);

    // FOV widens with speed
    const fovT = (cfg.fovMin + (cfg.fovMax - cfg.fovMin) * speedFrac) * (1 + cfg.portraitFov * pt);
    this.fov += (fovT - this.fov) * follow(dt, 0.3);
    if (Math.abs(this.camera.fov - this.fov) > 0.01) {
      this.camera.fov = this.fov;
      this.camera.updateProjectionMatrix();
    }
  }
}
