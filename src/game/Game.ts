import RAPIER from '@dimforge/rapier3d-compat';
import * as THREE from 'three';
import { audioConfig } from '../config/audio';
import { gameConfig } from '../config/game';
import { palette } from '../config/palette';
import { vehicleConfig } from '../config/vehicle';
import { AudioEngine } from '../audio/AudioEngine';
import { VehicleAudio } from '../audio/VehicleAudio';
import { FollowCamera } from '../camera/FollowCamera';
import { DriftEffects } from '../fx/DriftEffects';
import { createDebugPanel, debugEnabled } from '../debug/DebugPanel';
import { Input } from '../input/Input';
import type { Platform } from '../platform/Platform';
import { Overlay } from '../ui/Overlay';
import { Speedometer } from '../ui/Speedometer';
import { TouchControls } from '../ui/TouchControls';
import { Taxi } from '../vehicle/Taxi';
import { colliderInfo } from '../world/physics';
import { TestTrack } from '../world/TestTrack';

const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));

/** Milestone 1: drive-feel prototype on the test track. */
export class Game {
  private renderer: THREE.WebGLRenderer;
  private scene = new THREE.Scene();
  private world: RAPIER.World;
  private events: RAPIER.EventQueue;
  private input = new Input();
  private taxi: Taxi;
  private track: TestTrack;
  private cam: FollowCamera;
  private audio = new VehicleAudio();
  private overlay: Overlay;
  private fx: DriftEffects;
  private speedo = new Speedometer();
  private chassisHandles: Set<number>;

  private paused = false;
  private accumulator = 0;
  private lastTime = performance.now();
  private scrape = 0;
  private contactCooldown = new Map<number, number>();
  private simTime = 0;

  // dynamic resolution
  private pixelRatio: number;
  private slowTime = 0;
  private fastTime = 0;
  private fpsSmoothed = 60;

  constructor(
    private platform: Platform,
    container: HTMLElement,
  ) {
    const lowEnd = (navigator.hardwareConcurrency ?? 8) <= 4;
    this.renderer = new THREE.WebGLRenderer({ antialias: !lowEnd, alpha: true, powerPreference: 'high-performance' });
    this.pixelRatio = Math.min(window.devicePixelRatio, gameConfig.maxPixelRatio);
    this.renderer.setPixelRatio(this.pixelRatio);
    this.renderer.setSize(window.innerWidth, window.innerHeight);
    this.renderer.setClearColor(0x000000, 0);
    container.appendChild(this.renderer.domElement);

    this.scene.fog = new THREE.Fog(palette.skyBottom, gameConfig.fogNear, gameConfig.fogFar);
    const hemi = new THREE.HemisphereLight(palette.skyTop, 0xb08f7a, 2.1);
    this.scene.add(hemi);
    const sun = new THREE.DirectionalLight(0xffdcae, 2.6);
    sun.position.set(-40, 50, 60); // low golden-hour sun
    this.scene.add(sun);

    this.world = new RAPIER.World({ x: 0, y: -vehicleConfig.gravity, z: 0 });
    this.world.timestep = 1 / gameConfig.physicsHz;
    this.events = new RAPIER.EventQueue(true);

    this.track = new TestTrack(this.world, this.scene);
    this.taxi = new Taxi(this.world, this.scene, gameConfig.spawn);
    this.chassisHandles = new Set(this.taxi.colliders.map((c) => c.handle));
    this.taxi.onLanding = (vy, air) => this.onLanding(vy, air);
    this.fx = new DriftEffects(this.scene, this.taxi.wheels.length);

    this.cam = new FollowCamera(window.innerWidth / window.innerHeight, this.world);
    new TouchControls(this.input);
    this.overlay = new Overlay(() => this.togglePause());

    this.input.onAction = (a) => {
      if (a === 'pause') this.togglePause();
      if (a === 'reset') this.resetTaxi();
    };

    platform.onPauseChange((p) => this.setPaused(p, 'platform'));
    platform.onAudioChange((on) => AudioEngine.instance.setPaused('platform-mute', !on));

    window.addEventListener('resize', () => this.onResize());
    if (debugEnabled) {
      void createDebugPanel({
        onMassChange: () => this.taxi.applyMassProperties(),
        onGravityChange: () => (this.world.gravity = { x: 0, y: -vehicleConfig.gravity, z: 0 }),
        onReset: () => this.resetTaxi(),
      });
      this.overlay.enableStats();
    }
  }

  start() {
    this.platform.gameReady();
    this.lastTime = performance.now();
    this.renderer.setAnimationLoop(() => this.frame());
  }

  private resetTaxi() {
    this.taxi.reset(gameConfig.spawn);
  }

  private togglePause() {
    this.setPaused(!this.paused, 'user');
  }

  private setPaused(p: boolean, reason: string) {
    this.paused = p;
    this.overlay.showPause(p);
    AudioEngine.instance.setPaused(`pause-${reason}`, p);
    if (!p) {
      // clear the other reason too when the user resumes
      AudioEngine.instance.setPaused('pause-user', false);
      this.lastTime = performance.now();
    }
  }

  private onResize() {
    const w = window.innerWidth;
    const h = window.innerHeight;
    this.renderer.setSize(w, h);
    this.cam.camera.aspect = w / h;
    this.cam.camera.updateProjectionMatrix();
  }

  private frame() {
    const now = performance.now();
    const frameDt = Math.min(0.1, (now - this.lastTime) / 1000);
    this.lastTime = now;
    if (this.paused) {
      this.renderer.render(this.scene, this.cam.camera);
      return;
    }

    const step = 1 / gameConfig.physicsHz;
    this.accumulator += frameDt;
    let steps = 0;
    while (this.accumulator >= step && steps < gameConfig.maxSubSteps) {
      this.physicsStep(step);
      this.accumulator -= step;
      steps++;
    }
    if (steps === gameConfig.maxSubSteps) this.accumulator = 0;
    const alpha = this.accumulator / step;

    this.taxi.render(alpha);
    this.track.sync();
    this.cam.update(frameDt, this.taxi);
    this.fx.update(frameDt, this.taxi, this.cam.camera, this.renderer.domElement.height);
    this.updateAudio();
    AudioEngine.instance.updateListener(this.cam.camera);
    this.renderer.render(this.scene, this.cam.camera);
    this.updateResolution(frameDt);
    this.speedo.update(this.taxi.forwardSpeed, this.taxi.gearbox.rpm, this.taxi.gearbox.label);
    this.overlay.updateStats(this.fpsSmoothed, this.taxi, this.renderer.info.render);
  }

  private physicsStep(dt: number) {
    const input = this.input.state;
    this.taxi.step(dt, input);
    this.world.step(this.events);
    this.simTime += dt;
    this.taxi.snapshot();

    // impacts from contact force events
    this.events.drainContactForceEvents((e) => {
      const h1 = e.collider1();
      const h2 = e.collider2();
      const taxiFirst = this.chassisHandles.has(h1);
      if (!taxiFirst && !this.chassisHandles.has(h2)) return;
      const other = taxiFirst ? h2 : h1;
      this.onTaxiContact(other, e.totalForceMagnitude() * dt);
    });

    // scraping along static geometry
    let touching = false;
    for (const col of this.taxi.colliders) {
      this.world.contactPairsWith(col, (other) => {
        if (touching) return;
        const info = colliderInfo(other.handle);
        if (!info || info.isProp) return;
        this.world.contactPair(col, other, (m) => {
          for (let i = 0; i < m.numContacts(); i++) if (m.contactDist(i) < 0.05) touching = true;
        });
      });
    }
    const target = touching ? clamp((this.taxi.speed - 1.5) / 14, 0, 1) : 0;
    this.scrape += (target - this.scrape) * (touching ? 0.5 : 0.15);

    // potholes / bumps
    if (this.taxi.airTime === 0 && this.taxi.maxCompressionVel > audioConfig.bumpMinCompressionVel) {
      this.audio.suspension((this.taxi.maxCompressionVel - audioConfig.bumpMinCompressionVel) / 3);
    }

    const shift = this.taxi.gearbox.shiftEvent;
    if (shift !== 0) this.audio.shift(shift > 0);
  }

  private onTaxiContact(otherHandle: number, impulse: number) {
    const info = colliderInfo(otherHandle);
    if (!info) return;
    const last = this.contactCooldown.get(otherHandle) ?? -1;
    const fresh = this.simTime - last > 0.3;
    this.contactCooldown.set(otherHandle, this.simTime);

    const dv = impulse / vehicleConfig.mass; // taxi velocity change
    let intensity: number;
    if (info.isProp) {
      if (!fresh) return;
      intensity = clamp(impulse / 1500, 0.12, 1);
    } else {
      if (dv < audioConfig.impactMinDeltaV || (!fresh && dv < 3)) return;
      intensity = clamp(dv / 12, 0, 1);
    }
    this.audio.impact(info.material, intensity);
    this.cam.shake(Math.max(dv, intensity * 4));
    const local = new THREE.Vector3(Math.random() - 0.5, 0, Math.random() - 0.5).normalize();
    this.taxi.impactKick(Math.max(dv, intensity * 3), local);
  }

  private onLanding(verticalSpeed: number, airTime: number) {
    if (verticalSpeed < audioConfig.landingMinSpeed) return;
    this.audio.suspension(clamp(verticalSpeed / 12, 0.2, 1));
    this.cam.shake(verticalSpeed * 0.6);
    this.taxi.landingKick(verticalSpeed);
    void airTime;
  }

  private updateAudio() {
    const t = this.taxi;
    const input = this.input.state;
    this.audio.update({
      rpm: t.gearbox.rpm,
      throttle: t.throttle,
      load: t.throttle * t.gearbox.driveFactor,
      speed: t.speed,
      tireSlip: t.tireSlip,
      drifting: t.drifting,
      grounded: t.groundedCount > 0,
      surface: t.surface,
      scrape: this.scrape,
      horn: input.horn,
    });
  }

  /** Lower the render resolution when frames get slow, raise it again when there is headroom. */
  private updateResolution(dt: number) {
    const fps = 1 / Math.max(dt, 1e-3);
    this.fpsSmoothed += (fps - this.fpsSmoothed) * 0.05;
    const max = Math.min(window.devicePixelRatio, gameConfig.maxPixelRatio);
    if (this.fpsSmoothed < 50) {
      this.slowTime += dt;
      this.fastTime = 0;
    } else if (this.fpsSmoothed > 58) {
      this.fastTime += dt;
      this.slowTime = 0;
    }
    if (this.slowTime > 2 && this.pixelRatio > 0.75) {
      this.pixelRatio = Math.max(0.75, this.pixelRatio - 0.25);
      this.renderer.setPixelRatio(this.pixelRatio);
      this.slowTime = 0;
    } else if (this.fastTime > 5 && this.pixelRatio < max) {
      this.pixelRatio = Math.min(max, this.pixelRatio + 0.25);
      this.renderer.setPixelRatio(this.pixelRatio);
      this.fastTime = 0;
    }
  }
}
