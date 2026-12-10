import RAPIER from '@dimforge/rapier3d-compat';
import * as THREE from 'three';
import { vehicleConfig as cfg } from '../config/vehicle';
import type { InputState } from '../input/Input';
import {
  GROUP_CHASSIS,
  QUERY_STATIC,
  colliderInfo,
  surfaceGrip,
  tagCollider,
  type Surface,
} from '../world/physics';
import { Gearbox } from './Gearbox';
import { Spring } from './Spring';
import { BODY_PIVOT_Y, buildBlobShadow, type TaxiMesh } from './taxiMesh';
import { buildVespaMesh, vespaDesignById } from './vespaMesh';
import { buildCab } from './cabBuilder';
import { currentCabDesign } from './cabDesigns';
import { londonDesignById } from './londonDesigns';
import { cars, type CarModel } from '../config/cars';

const DEG = Math.PI / 180;

/** Body mesh for a garage vehicle in one of its looks (variants.ts). */
function buildCarMesh(id: string, locals: THREE.Vector3[], wheelRadius: number, look: string): TaxiMesh {
  if (id === 'vespa') return buildVespaMesh(locals, wheelRadius, vespaDesignById(look));
  if (id === 'london') return buildCab(londonDesignById(look), locals, wheelRadius);
  return buildCab(currentCabDesign(look), locals, wheelRadius);
}

/** Door swing: a spring with a little overshoot when it flies open, and a firm shut. */
const DOOR_K = 48;
const DOOR_DAMP = 2 * 0.6 * Math.sqrt(DOOR_K);
/** doors close by themselves above this speed (m/s) */
const DOOR_CLOSE_SPEED = 3;
const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));

export interface Wheel {
  local: THREE.Vector3; // attach point in chassis space
  front: boolean;
  grounded: boolean;
  compression: number;
  prevCompression: number;
  compressionVel: number;
  contact: THREE.Vector3;
  normal: THREE.Vector3;
  surface: Surface;
  slip: number; // 0..1 squeal amount
  spin: number; // visual rotation angle
  longSpeed: number;
}

/**
 * Raycast vehicle on a Rapier rigid body plus arcade forces for drift and sway.
 * The sponginess comes from soft suspension, a high centre of mass and an extra
 * visual body spring – the input itself is never delayed.
 */
export class Taxi {
  readonly body: RAPIER.RigidBody;
  readonly colliders: RAPIER.Collider[] = [];
  mesh: TaxiMesh;
  model: CarModel = cars[0];
  readonly shadow: THREE.Mesh;
  readonly gearbox = new Gearbox();
  readonly wheels: Wheel[];
  /** called when a door falls shut (door sound) */
  onDoorShut?: () => void;
  private doorState: { angle: number; vel: number; want: boolean }[] = [];
  private tmpV = new THREE.Vector3();
  private tmpQ = new THREE.Quaternion();

  // --- state readable by audio / camera / HUD ---
  steer = 0; // smoothed −1..1 (+ = right)
  steerAngle = 0;
  throttle = 0;
  brake = 0;
  forwardSpeed = 0;
  speed = 0;
  drifting = false;
  driftTime = 0;
  airTime = 0;
  groundedCount = 4;
  tireSlip = 0; // 0..1
  maxCompressionVel = 0;
  surface: Surface = 'asphalt';
  readonly velocity = new THREE.Vector3();
  readonly position = new THREE.Vector3();
  readonly quaternion = new THREE.Quaternion();
  readonly up = new THREE.Vector3(0, 1, 0);
  readonly forward = new THREE.Vector3(0, 0, -1);
  readonly right = new THREE.Vector3(1, 0, 0);

  onLanding: (verticalSpeed: number, airTime: number) => void = () => {};

  private prevBrakeInput = false;
  private noThrottleTimer = 0;
  private flipTimer = 0;
  private readonly prevVel = new THREE.Vector3();
  private readonly accLP = new THREE.Vector3();
  private readonly roll = new Spring();
  private readonly pitch = new Spring();
  private readonly heave = new Spring();
  private landingVy = 0;
  private driftSpeed = 0;
  private rearGripBlend = 1;
  private noSteerTimer = 0;

  // interpolation
  private readonly prevPos = new THREE.Vector3();
  private readonly prevQuat = new THREE.Quaternion();
  private readonly curPos = new THREE.Vector3();
  private readonly curQuat = new THREE.Quaternion();
  readonly renderPos = new THREE.Vector3();
  readonly renderQuat = new THREE.Quaternion();

  constructor(
    private world: RAPIER.World,
    scene: THREE.Scene,
    spawn: { x: number; y: number; z: number },
  ) {
    const desc = RAPIER.RigidBodyDesc.dynamic()
      .setTranslation(spawn.x, spawn.y, spawn.z)
      .setCcdEnabled(true)
      .setCanSleep(false)
      .setLinearDamping(cfg.linearDamping)
      .setAngularDamping(cfg.angularDamping);
    this.body = world.createRigidBody(desc);
    this.applyMassProperties();

    this.createColliders();

    const wl = (x: number, z: number) => new THREE.Vector3(x, cfg.wheelAttachY, z);
    const M = this.model;
    const locals = [wl(-M.wheelX, M.wheelZFront), wl(M.wheelX, M.wheelZFront), wl(-M.wheelX, M.wheelZRear), wl(M.wheelX, M.wheelZRear)];
    this.wheels = locals.map((local, i) => ({
      local,
      front: i < 2,
      grounded: false,
      compression: 0,
      prevCompression: 0,
      compressionVel: 0,
      contact: new THREE.Vector3(),
      normal: new THREE.Vector3(0, 1, 0),
      surface: 'asphalt' as Surface,
      slip: 0,
      spin: 0,
      longSpeed: 0,
    }));

    this.mesh = buildCarMesh('cab', locals, cfg.wheelRadius, this.look);
    scene.add(this.mesh.root);
    this.shadow = buildBlobShadow(1, 1);
    this.shadow.geometry.scale(M.shadow[0], 1, M.shadow[1]);
    scene.add(this.shadow);
    this.snapshot();
    this.snapshot();
  }

  private createColliders() {
    for (const [hx, hy, hz, x, y, z] of this.model.chassis) {
      const cd = RAPIER.ColliderDesc.cuboid(hx, hy, hz)
        .setTranslation(x, y, z)
        .setDensity(0)
        .setFriction(0.2)
        .setRestitution(0.25)
        .setCollisionGroups(GROUP_CHASSIS)
        .setActiveEvents(RAPIER.ActiveEvents.CONTACT_FORCE_EVENTS)
        .setContactForceEventThreshold(8000 * (cfg.mass / 1200));
      const c = this.world.createCollider(cd, this.body);
      tagCollider(c, { material: 'metal' });
      this.colliders.push(c);
    }
  }

  /**
   * Swaps the vehicle (garage): body mesh, colliders, wheel positions and mass.
   * The handling values in vehicleConfig must already be set for the new model.
   */
  /** look of the current vehicle (variants.ts) */
  look = 'classic';

  /** Switch vehicle, or its look: new colliders and body mesh. */
  setModel(model: CarModel, look = this.look) {
    if (model === this.model && look === this.look) return;
    this.look = look;
    this.model = model;
    for (const c of this.colliders) this.world.removeCollider(c, false);
    this.colliders.length = 0;
    this.createColliders();
    this.wheels.forEach((w, i) => w.local.set(i % 2 ? model.wheelX : -model.wheelX, cfg.wheelAttachY, i < 2 ? model.wheelZFront : model.wheelZRear));
    const scene = this.mesh.root.parent;
    scene?.remove(this.mesh.root);
    this.mesh.root.traverse((o) => {
      if (o instanceof THREE.Mesh) {
        o.geometry.dispose();
        (o.material as THREE.Material).dispose();
      }
    });
    const locals = this.wheels.map((w) => w.local.clone());
    this.mesh = buildCarMesh(model.id, locals, cfg.wheelRadius, this.look);
    this.doorState = [];
    scene?.add(this.mesh.root);
    const g = this.shadow.geometry as THREE.PlaneGeometry;
    g.dispose();
    const ng = new THREE.PlaneGeometry(model.shadow[0], model.shadow[1]);
    ng.rotateX(-Math.PI / 2);
    this.shadow.geometry = ng;
    this.applyMassProperties();
    this.snapshot();
    this.snapshot();
  }

  /** Re-applies mass/centre of mass/inertia (debug panel changes). */
  applyMassProperties() {
    const m = cfg.mass;
    const [w, h, l] = this.model.dims;
    const s = cfg.inertiaScale;
    const inertia = {
      x: (m / 12) * (h * h + l * l) * s,
      y: (m / 12) * (w * w + l * l) * s,
      z: (m / 12) * (w * w + h * h) * s,
    };
    this.body.setAdditionalMassProperties(m, { x: 0, y: cfg.centerOfMassY, z: 0 }, inertia, { x: 0, y: 0, z: 0, w: 1 }, true);
    this.body.setLinearDamping(cfg.linearDamping);
    this.body.setAngularDamping(cfg.angularDamping);
  }

  reset(spawn: { x: number; y: number; z: number }, yaw = 0) {
    this.body.setTranslation(spawn, true);
    const q = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), yaw);
    this.body.setRotation({ x: q.x, y: q.y, z: q.z, w: q.w }, true);
    this.body.setLinvel({ x: 0, y: 0, z: 0 }, true);
    this.body.setAngvel({ x: 0, y: 0, z: 0 }, true);
    this.drifting = false;
    this.roll.reset();
    this.pitch.reset();
    this.heave.reset();
    this.snapshot();
    this.snapshot();
  }

  // Scratch vectors
  private v1 = new THREE.Vector3();
  private v2 = new THREE.Vector3();
  private v3 = new THREE.Vector3();
  private com = new THREE.Vector3();
  private angVel = new THREE.Vector3();
  private wellProbe = new THREE.Vector3();
  private ray = new RAPIER.Ray({ x: 0, y: 0, z: 0 }, { x: 0, y: -1, z: 0 });

  /** Apply all forces for one fixed physics step (call before world.step). */
  step(dt: number, input: InputState) {
    const body = this.body;
    const t = body.translation();
    const r = body.rotation();
    const q = this.quaternion.set(r.x, r.y, r.z, r.w);
    const pos = this.position.set(t.x, t.y, t.z);
    const up = this.up.set(0, 1, 0).applyQuaternion(q);
    const fwd = this.forward.set(0, 0, -1).applyQuaternion(q);
    const right = this.right.set(1, 0, 0).applyQuaternion(q);
    const lv = body.linvel();
    const vel = this.velocity.set(lv.x, lv.y, lv.z);
    const av = body.angvel();
    const angVel = this.angVel.set(av.x, av.y, av.z);
    const com = this.com.set(0, cfg.centerOfMassY, 0).applyQuaternion(q).add(pos);
    const fwdSpeed = vel.dot(fwd);
    this.forwardSpeed = fwdSpeed;
    this.speed = vel.length();
    const mass = cfg.mass;
    const mCorner = mass / 4;

    // ---------- steering (digital input, smoothed – but reacts instantly) ----------
    const steerIn = (input.right ? 1 : 0) - (input.left ? 1 : 0);
    const returning = steerIn === 0 || (this.steer !== 0 && Math.sign(steerIn) !== Math.sign(this.steer));
    const rate = returning ? 1 / cfg.steerReturnTime : 1 / cfg.steerBuildTime;
    const target = returning ? 0 : steerIn;
    const delta = target - this.steer;
    this.steer += clamp(delta, -rate * dt, rate * dt);
    if (returning && steerIn !== 0 && Math.abs(this.steer) < 1e-3) this.steer = 0;
    const speedFrac = clamp(Math.abs(fwdSpeed) / cfg.maxSpeed, 0, 1);
    let maxAngle = (cfg.steerAngleLow + (cfg.steerAngleHigh - cfg.steerAngleLow) * Math.pow(speedFrac, cfg.steerFalloffPower)) * DEG;
    if (this.drifting) maxAngle = Math.max(maxAngle, 24 * DEG); // room for counter-steer
    this.steerAngle = this.steer * maxAngle;

    // ---------- pedals ----------
    let throttle = 0;
    let reverse = 0;
    let brake = 0;
    if (input.gas) {
      if (fwdSpeed < -1) brake = 1;
      else throttle = 1;
    }
    if (input.brake && !input.gas) {
      if (fwdSpeed > 1) brake = 1;
      else reverse = 1;
    }
    if (input.brake && input.gas) brake = 0.35;

    // ---------- drift ----------
    const brakeTapped = input.brake && !this.prevBrakeInput;
    this.prevBrakeInput = input.brake;
    const latSpeed = vel.dot(right);
    if (
      !this.drifting &&
      brakeTapped &&
      fwdSpeed > cfg.driftMinSpeed &&
      Math.abs(steerIn) > 0 &&
      Math.abs(this.steer) >= cfg.driftMinSteer * 0.5
    ) {
      this.drifting = true;
      this.driftTime = 0;
      this.driftSpeed = this.speed;
      this.noSteerTimer = 0;
      this.noThrottleTimer = 0;
    }
    if (this.drifting) {
      this.driftTime += dt;
      brake *= cfg.driftBrakeFactor;
      this.noThrottleTimer = input.gas ? 0 : this.noThrottleTimer + dt;
      this.noSteerTimer = steerIn !== 0 ? 0 : this.noSteerTimer + dt;
      const slipAngle = Math.atan2(Math.abs(latSpeed), Math.max(1, Math.abs(fwdSpeed)));
      if (
        this.noThrottleTimer > cfg.driftThrottleGrace ||
        this.noSteerTimer > cfg.driftNoSteerExit ||
        fwdSpeed < cfg.driftExitSpeed ||
        (this.driftTime > 0.4 && slipAngle < 6 * DEG && steerIn === 0)
      ) {
        this.drifting = false;
      }
    } else {
      this.driftTime = 0;
    }
    this.throttle = Math.max(throttle, reverse);
    this.brake = brake;

    // ---------- wheel rays ----------
    const maxLen = cfg.suspensionRestLength + cfg.wheelRadius;
    let grounded = 0;
    this.maxCompressionVel = 0;
    for (const w of this.wheels) {
      const origin = this.v1.copy(w.local).applyQuaternion(q).add(pos);
      this.ray.origin = { x: origin.x, y: origin.y, z: origin.z };
      this.ray.dir = { x: -up.x, y: -up.y, z: -up.z };
      const hit = this.world.castRayAndGetNormal(this.ray, maxLen, true, undefined, QUERY_STATIC, undefined, body);
      if (hit) {
        const dist = hit.timeOfImpact;
        w.compression = clamp(maxLen - dist, 0, cfg.suspensionRestLength);
        w.contact.copy(origin).addScaledVector(up, -dist);
        w.normal.set(hit.normal.x, hit.normal.y, hit.normal.z);
        w.surface = colliderInfo(hit.collider.handle)?.surface ?? 'asphalt';
        if (!w.grounded) w.prevCompression = w.compression; // spike handled via landing event
        w.grounded = true;
        grounded++;
      } else {
        w.grounded = false;
        w.compression = 0;
      }
      w.compressionVel = (w.compression - w.prevCompression) / dt;
      w.prevCompression = w.compression;
      if (w.grounded) this.maxCompressionVel = Math.max(this.maxCompressionVel, w.compressionVel);
    }
    this.groundedCount = grounded;
    this.surface = this.wheels.find((w) => w.grounded)?.surface ?? this.surface;

    // ---------- air time / landing ----------
    if (grounded === 0) {
      this.airTime += dt;
      this.landingVy = Math.max(0, -vel.y);
    } else {
      if (this.airTime > 0.2) this.onLanding(this.landingVy, this.airTime);
      this.airTime = 0;
    }

    // ---------- forces per wheel ----------
    const omega = 2 * Math.PI * cfg.suspensionFrequency;
    const k = mCorner * omega * omega;
    const c = 2 * cfg.suspensionDamping * Math.sqrt(k * mCorner);
    const antiFront = (this.wheels[0].compression - this.wheels[1].compression) * cfg.antiRoll;
    const antiRear = (this.wheels[2].compression - this.wheels[3].compression) * cfg.antiRoll;
    const rearGrounded = (this.wheels[2].grounded ? 1 : 0) + (this.wheels[3].grounded ? 1 : 0);

    const accelCurve = Math.max(0, 1 - Math.pow(Math.max(0, fwdSpeed) / cfg.maxSpeed, cfg.accelCurve));
    let drive = throttle * mass * cfg.launchAccel * accelCurve * this.gearbox.driveFactor;
    if (this.drifting) drive *= 1.1;
    if (reverse) drive = -reverse * mass * cfg.reverseAccel * Math.max(0, 1 - -fwdSpeed / cfg.maxReverseSpeed);

    const gripTarget = this.drifting ? cfg.driftRearGrip : 1;
    const gripRate = this.drifting ? 8 : cfg.driftGripRecover;
    this.rearGripBlend += clamp(gripTarget - this.rearGripBlend, -gripRate * dt, gripRate * dt);

    let maxSlip = 0;
    this.wheels.forEach((w, i) => {
      if (!w.grounded) {
        w.slip = 0;
        w.longSpeed *= 0.98;
        return;
      }
      const n = w.normal;
      // suspension
      let fs = k * w.compression + c * w.compressionVel;
      const anti = i < 2 ? antiFront : antiRear;
      fs += i % 2 === 0 ? anti : -anti;
      fs = clamp(fs, 0, mass * cfg.gravity * 4);

      // wheel axes on the ground plane
      const wf = this.v2.copy(fwd);
      if (w.front) wf.multiplyScalar(Math.cos(this.steerAngle)).addScaledVector(right, Math.sin(this.steerAngle));
      wf.addScaledVector(n, -wf.dot(n)).normalize();
      const side = this.v3.crossVectors(wf, n).normalize();

      // contact velocity
      const rel = this.v1.copy(w.contact).sub(com);
      const pv = new THREE.Vector3().crossVectors(angVel, rel).add(vel);
      const vLat = pv.dot(side);
      const vLong = pv.dot(wf);
      w.longSpeed = vLong;

      // lateral grip with friction limit
      let mu = w.front ? cfg.frontGrip : cfg.rearGrip;
      if (!w.front) mu *= this.rearGripBlend;
      mu *= surfaceGrip[w.surface];
      const maxF = mu * fs;
      const desired = -vLat * mCorner * cfg.lateralStiffness;
      const latF = clamp(desired, -maxF, maxF);
      const sliding = Math.abs(vLat) > 1.2 && Math.abs(desired) > maxF * 0.98;

      // longitudinal
      let longF = 0;
      if (!w.front && rearGrounded > 0) longF += drive / rearGrounded;
      if (brake > 0) {
        const want = brake * cfg.brakeDecel * mCorner;
        longF -= Math.sign(vLong) * Math.min(want, (Math.abs(vLong) * mCorner) / dt);
      }
      if (throttle === 0 && reverse === 0) longF -= vLong * mCorner * cfg.coastDrag;

      // apply
      const imp = new THREE.Vector3().addScaledVector(up, fs * dt);
      const origin = this.v1.copy(w.local).applyQuaternion(q).add(pos);
      body.applyImpulseAtPoint(imp, origin, true);
      const tyre = new THREE.Vector3().addScaledVector(side, latF * dt).addScaledVector(wf, longF * dt);
      const at = new THREE.Vector3().copy(w.contact).addScaledVector(up, cfg.lateralForceLift);
      body.applyImpulseAtPoint(tyre, at, true);

      // squeal amount
      let slip = sliding ? clamp((Math.abs(vLat) - 1.2) / 6, 0, 1) : 0;
      if (brake > 0.5 && Math.abs(vLong) > 4) slip = Math.max(slip, clamp(Math.abs(vLong) / 20, 0.25, 0.8));
      if (!w.front && throttle > 0 && fwdSpeed < 5 && this.gearbox.gear <= 1)
        slip = Math.max(slip, 0.45 * (1 - fwdSpeed / 5));
      w.slip = slip;
      maxSlip = Math.max(maxSlip, slip);
    });
    this.tireSlip = maxSlip;

    // ---------- arcade extras ----------
    const iy = (mass / 12) * (1.84 * 1.84 + 4.5 * 4.5) * cfg.inertiaScale;
    if (grounded > 0 && this.drifting) {
      // Yaw-rate controller: steering sets how fast the taxi rotates in the slide.
      const yawRate = angVel.dot(up);
      let yawAcc = (-this.steer * cfg.driftYawRate - yawRate) * cfg.driftYawGain;
      // Slip-angle limiter: pull the nose back once the slide gets too wide.
      const beta = Math.atan2(latSpeed, Math.max(0.5, fwdSpeed));
      yawAcc += -beta * cfg.driftStraighten * (1 - Math.abs(this.steer)) * cfg.driftYawGain;
      const excess = Math.abs(beta) - cfg.driftMaxAngle * DEG;
      if (excess > 0) {
        const widening = Math.max(0, yawRate * Math.sign(beta));
        yawAcc -= Math.sign(beta) * (excess * cfg.driftAngleGain + widening * cfg.driftAngleDamping);
      }
      const yaw = yawAcc * iy * dt;
      body.applyTorqueImpulse({ x: up.x * yaw, y: up.y * yaw, z: up.z * yaw }, true);
      // Hold speed while on the gas, so drifts flow instead of scrubbing to a halt.
      this.driftSpeed = Math.max(0, this.driftSpeed - cfg.driftSpeedDecay * dt);
      const keep = this.driftSpeed * cfg.driftSpeedKeep;
      if (throttle > 0 && this.speed > 1 && this.speed < keep) {
        const push = Math.min(8, (keep - this.speed) * 4) * mass * dt / this.speed;
        body.applyImpulse({ x: vel.x * push, y: 0, z: vel.z * push }, true);
      }
    }
    if (grounded === 0) {
      const yaw = -this.steer * cfg.airYawControl * iy * dt;
      body.applyTorqueImpulse({ x: up.x * yaw, y: up.y * yaw, z: up.z * yaw }, true);
      // gently damp tumbling so landings stay readable
      const d = -cfg.airPitchStabilize * dt * iy * 0.5;
      const pitchW = angVel.dot(right);
      const rollW = angVel.dot(fwd);
      body.applyTorqueImpulse(
        {
          x: (right.x * pitchW + fwd.x * rollW) * d,
          y: (right.y * pitchW + fwd.y * rollW) * d,
          z: (right.z * pitchW + fwd.z * rollW) * d,
        },
        true,
      );
    }
    // gentle self-stabilisation: big tilts get pulled back (rollovers stay rare)
    const tilt = Math.acos(clamp(up.y, -1, 1));
    if (tilt > cfg.antiFlipAngle * DEG && tilt < 2.2) {
      const axis = this.v1.set(-up.z, 0, up.x); // up × worldUp: turns the body back towards upright
      const len = axis.length();
      if (len > 1e-3) {
        const strength = (tilt - cfg.antiFlipAngle * DEG) * cfg.antiFlipGain * iy * 0.5 * dt * (grounded > 0 ? 1 : 0.3);
        axis.multiplyScalar(strength / len);
        body.applyTorqueImpulse({ x: axis.x, y: 0, z: axis.z }, true);
      }
    }

    // air drag
    const drag = -cfg.airDrag * mass * this.speed * dt;
    body.applyImpulse({ x: vel.x * drag, y: vel.y * drag, z: vel.z * drag }, true);

    // ---------- self-righting ----------
    if (up.y < 0.35 && this.speed < 4) this.flipTimer += dt;
    else this.flipTimer = 0;
    if (this.flipTimer > cfg.flipRecoverDelay) this.recover();

    // ---------- gearbox ----------
    const rearSpin = this.drifting ? Math.max(this.wheels[2].slip, this.wheels[3].slip) : 0;
    this.gearbox.update(dt, fwdSpeed, this.throttle, grounded === 0, rearSpin);

    // ---------- visual body sway (spring on top of physics) ----------
    const acc = this.v1.copy(vel).sub(this.prevVel).divideScalar(dt);
    this.prevVel.copy(vel);
    this.accLP.lerp(acc, Math.min(1, dt / 0.05));
    const onGround = grounded > 0 ? 1 : 0;
    const latAcc = this.accLP.dot(right) * onGround;
    const longAcc = this.accLP.dot(fwd) * onGround;
    const vertAcc = this.accLP.dot(up) * onGround;
    const rollT = clamp(latAcc * cfg.bodyRollPerAccel, -cfg.maxBodyRoll, cfg.maxBodyRoll) * DEG;
    const pitchT = clamp(longAcc * cfg.bodyPitchPerAccel, -cfg.maxBodyPitch, cfg.maxBodyPitch) * DEG;
    const heaveT = clamp(-vertAcc * cfg.bodyHeavePerAccel, -cfg.maxBodyHeave, cfg.maxBodyHeave);
    this.roll.step(dt, rollT, cfg.bodySwayFrequency, cfg.bodySwayDamping);
    this.pitch.step(dt, pitchT, cfg.bodySwayFrequency, cfg.bodySwayDamping);
    this.heave.step(dt, heaveT, cfg.bodySwayFrequency * 1.2, cfg.bodySwayDamping);
    // hard limits so extreme spikes never look broken
    this.roll.x = clamp(this.roll.x, -cfg.maxBodyRoll * 1.4 * DEG, cfg.maxBodyRoll * 1.4 * DEG);
    this.pitch.x = clamp(this.pitch.x, -cfg.maxBodyPitch * 1.6 * DEG, cfg.maxBodyPitch * 1.6 * DEG);
    this.heave.x = clamp(this.heave.x, -cfg.maxBodyHeave * 1.5, cfg.maxBodyHeave * 1.5);

    // wheel spin
    for (const w of this.wheels) w.spin -= (w.longSpeed / cfg.wheelRadius) * dt;
  }

  /** Extra body kick on landing (called by the game on landing events). */
  landingKick(verticalSpeed: number) {
    this.heave.kick(-Math.min(1.2, verticalSpeed * 0.12));
    this.pitch.kick((Math.random() - 0.5) * 0.15);
  }

  impactKick(dv: number, localDir: THREE.Vector3) {
    const s = Math.min(0.6, dv * 0.05);
    this.roll.kick(localDir.x * s);
    this.pitch.kick(-localDir.z * s);
  }

  private recover() {
    const t = this.body.translation();
    const yaw = Math.atan2(-this.forward.x, -this.forward.z);
    this.reset({ x: t.x, y: t.y + 1.6, z: t.z }, yaw);
    this.flipTimer = 0;
  }

  /** Record transform after world.step for interpolation. */
  snapshot() {
    this.prevPos.copy(this.curPos);
    this.prevQuat.copy(this.curQuat);
    const t = this.body.translation();
    const r = this.body.rotation();
    this.curPos.set(t.x, t.y, t.z);
    this.curQuat.set(r.x, r.y, r.z, r.w);
  }

  /** Update meshes, interpolated between the last two physics states. */
  render(alpha: number) {
    this.renderPos.lerpVectors(this.prevPos, this.curPos, alpha);
    this.renderQuat.slerpQuaternions(this.prevQuat, this.curQuat, alpha);
    const m = this.mesh;
    m.root.position.copy(this.renderPos);
    m.root.quaternion.copy(this.renderQuat);
    m.bodyPivot.rotation.set(this.pitch.x, 0, this.roll.x);
    m.bodyPivot.position.y = BODY_PIVOT_Y + this.heave.x;

    // Wheels follow the suspension but never rise above their wheel well,
    // so strong body roll/pitch tucks the tyre into the well instead of cutting the panel.
    m.bodyPivot.updateMatrix();
    m.body.updateMatrix();
    this.wheels.forEach((w, i) => {
      const len = cfg.suspensionRestLength - w.compression;
      const p = m.wheelPivots[i];
      const target = w.local.y - len;
      let wellTop = Infinity;
      for (const dx of [-0.16, 0.16]) {
        for (const dz of [-0.3, 0, 0.3]) {
          this.wellProbe.set(w.local.x + dx, m.wellTop, w.local.z + dz).applyMatrix4(m.body.matrix).applyMatrix4(m.bodyPivot.matrix);
          wellTop = Math.min(wellTop, this.wellProbe.y);
        }
      }
      const maxY = wellTop - cfg.wheelRadius - 0.02;
      // ease extension in the air so wheels don't snap
      const y = w.grounded ? target : p.position.y + (target - p.position.y) * 0.2;
      p.position.y = Math.min(y, maxY);
      p.rotation.y = w.front ? -this.steerAngle : 0;
      if (this.model.id === 'vespa') p.rotation.z = this.roll.x; // two-wheeler: the wheels lean with the body
      m.wheelSpins[i].rotation.x = w.spin;
    });

    // blob shadow straight below the car
    const origin = this.renderPos;
    this.ray.origin = { x: origin.x, y: origin.y, z: origin.z };
    this.ray.dir = { x: 0, y: -1, z: 0 };
    const hit = this.world.castRay(this.ray, 12, true, undefined, QUERY_STATIC, undefined, this.body);
    if (hit) {
      const h = hit.timeOfImpact;
      this.shadow.visible = true;
      this.shadow.position.set(origin.x, origin.y - h + 0.03, origin.z);
      const yaw = Math.atan2(-this.forward.x, -this.forward.z);
      this.shadow.rotation.set(0, yaw, 0);
      const f = clamp(1 - (h - 0.8) / 8, 0.15, 1);
      (this.shadow.material as THREE.MeshBasicMaterial).opacity = f;
      this.shadow.scale.setScalar(1 + (1 - f) * 0.5);
    } else {
      this.shadow.visible = false;
    }
  }

  // ------------------------------------------------------------------ doors

  /** True if this vehicle has doors that open for passengers. */
  get hasDoors() {
    return !!this.mesh.doors?.length;
  }

  /** −1 if a world point is on the taxi's left, +1 on its right. */
  sideOf(p: THREE.Vector3): number {
    this.tmpV.subVectors(p, this.renderPos).applyQuaternion(this.tmpQ.copy(this.renderQuat).invert());
    return this.tmpV.x < 0 ? -1 : 1;
  }

  /** World position on the pavement just outside the rear door on that side (null without doors). */
  doorPoint(side: number, out = new THREE.Vector3()): THREE.Vector3 | null {
    const d = this.mesh.doors?.find((x) => x.side === side);
    if (!d) return null;
    return out.copy(d.center).applyQuaternion(this.renderQuat).add(this.renderPos);
  }

  /** Ask the rear door on one side to open or close (it swings there smoothly). */
  setDoor(side: number, open: boolean) {
    this.syncDoorState();
    this.mesh.doors?.forEach((d, i) => {
      if (d.side === side) this.doorState[i].want = open;
    });
  }

  closeDoors() {
    for (const s of this.doorState) s.want = false;
  }

  private syncDoorState() {
    const n = this.mesh.doors?.length ?? 0;
    while (this.doorState.length < n) this.doorState.push({ angle: 0, vel: 0, want: false });
    this.doorState.length = n;
  }

  /** Animate the doors (call once per rendered frame). */
  updateDoors(dt: number) {
    const doors = this.mesh.doors;
    if (!doors?.length) return;
    this.syncDoorState();
    if (Math.abs(this.forwardSpeed) > DOOR_CLOSE_SPEED) this.closeDoors();
    const h = Math.min(dt, 0.05) / 2;
    doors.forEach((d, i) => {
      const s = this.doorState[i];
      const target = s.want ? d.maxAngle : 0;
      for (let k = 0; k < 2; k++) {
        s.vel += (DOOR_K * (target - s.angle) - DOOR_DAMP * s.vel) * h;
        s.angle += s.vel * h;
      }
      if (s.angle <= 0) {
        // the frame stops it: a closing door shuts with a thud
        if (s.vel < -0.8) this.onDoorShut?.();
        s.angle = 0;
        s.vel = 0;
      }
      d.pivot.rotation.y = d.side * s.angle;
    });
  }
}
