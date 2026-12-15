import { adsConfig } from '../config/ads';
import { samples } from '../audio/Samples';
import { Shop } from './Shop';
import { track } from '../platform/analytics';
import { Save } from './Save';
import RAPIER from '@dimforge/rapier3d-compat';
import * as THREE from 'three';
import { Lighting } from '../world/Lighting';
import { audioConfig } from '../config/audio';
import { cameraConfig } from '../config/camera';
import { cityConfig } from '../config/city';
import { gameConfig } from '../config/game';
import { palette } from '../config/palette';
import { rules } from '../config/rules';
import { vehicleConfig } from '../config/vehicle';
import { AudioEngine } from '../audio/AudioEngine';
import { GameSfx } from '../audio/GameSfx';
import { VehicleAudio } from '../audio/VehicleAudio';
import { Voices, type VoiceLine } from '../audio/Voices';
import { Music } from '../audio/Music';
import { MuteButton } from '../ui/MuteButton';
import { Tutorial } from './Tutorial';
import { Ambience } from '../audio/Ambience';
import { FollowCamera } from '../camera/FollowCamera';
import { Confetti } from '../fx/Confetti';
import { DriftEffects } from '../fx/DriftEffects';
import { createDebugPanel, debugEnabled } from '../debug/DebugPanel';
import { Input, type InputState } from '../input/Input';
import { PassengerManager, type Delivery, type Ride } from '../passengers/PassengerManager';
import type { Platform } from '../platform/Platform';
import { Hud } from '../ui/Hud';
import { dname, money, t, type StringKey } from '../ui/i18n';
import { Overlay } from '../ui/Overlay';
import { Screens } from '../ui/Screens';
import { Speedometer } from '../ui/Speedometer';
import { TouchControls } from '../ui/TouchControls';
import { Taxi } from '../vehicle/Taxi';
import { TaxiDamage } from '../vehicle/TaxiDamage';
import { City } from '../world/City';
import { colliderInfo } from '../world/physics';
import { LightColumn, StopZone } from '../world/Targets';
import { Minimap } from '../ui/Minimap';
import { TestTrack } from '../world/TestTrack';
import { Traffic } from '../world/Traffic';
import { Pedestrians } from '../world/Pedestrians';
import { pedestrianConfig } from '../config/pedestrians';
import { trafficConfig } from '../config/traffic';
import { Scores, type ScoreEntry } from './Scores';
import { qualityPixelRatio, settings, vibrate } from './Settings';
import { Stunts, type StuntEvent } from './Stunts';
import { Career } from './Career';
import { careerConfig } from '../config/career';
import { districtById, districts, ruleConfig, type District, type DistrictId } from '../config/districts';

/** Car values before garage upgrades. */
/** handling as tuned in vehicle.ts: each garage vehicle overrides some of it */
const BASE_CAR = { ...vehicleConfig };
const BASE_CAM = { distance: cameraConfig.distance, height: cameraConfig.height, roofHeight: cameraConfig.roofHeight };

const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));
const NO_INPUT: InputState = { left: false, right: false, gas: false, brake: false, horn: false };
const BRAKE_INPUT: InputState = { ...NO_INPUT, brake: true };

type State = 'menu' | 'playing' | 'paused' | 'ended' | 'transit';

/** `?keepfx`: never lower the effects on a slow frame rate (screenshots on software rendering). */
const keepFx = new URLSearchParams(location.search).has('keepfx');

/**
 * `world.step` without Rapier's bookkeeping pass: after every step the JS wrapper walks every rigid
 * body and every collider of the world (thousands of static city colliders) to wrap new ones and
 * drop removed ones, one wasm call each – most of the physics time on a phone. Bodies and colliders
 * made with createRigidBody / createCollider are wrapped right there and removeRigidBody unwraps
 * them, so the pass has nothing to do for this game.
 */
function stepWorld(world: RAPIER.World, events: RAPIER.EventQueue) {
  const w = world as unknown as Record<string, any>;
  const p = w.physicsPipeline;
  if (p?.step && w.softBodies !== undefined) {
    p.step(w.gravity, w.integrationParameters, w.islands, w.broadPhase, w.narrowPhase, w.bodies, w.colliders, w.softBodies, w.impulseJoints, w.multibodyJoints, w.ccdSolver, events, undefined);
  } else world.step(events);
}


/** Milestone 2: the core loop – city, passengers with wishes, tips, combo, timer, menus. */
export class Game {
  private renderer: THREE.WebGLRenderer;
  private lighting: Lighting;
  private lookDir = new THREE.Vector3();
  private scene = new THREE.Scene();
  private world: RAPIER.World;
  private events: RAPIER.EventQueue;
  private input = new Input();
  private taxi: Taxi;
  private city: City | null = null;
  private track: TestTrack | null = null;
  private traffic: Traffic | null = null;
  private peds: Pedestrians | null = null;
  private ambience: Ambience | null = null;
  private damage: TaxiDamage;
  private cam: FollowCamera;
  private audio = new VehicleAudio();
  private sfx = new GameSfx();
  private voices = new Voices();
  private music = new Music();
  private overlay = new Overlay();
  private hud: Hud;
  private screens: Screens;
  private fx: DriftEffects;
  private confetti: Confetti;
  private minimap: Minimap;
  private levelStartPending = false;
  /** Seconds driven since the last interstitial request, and how many are needed for the next. */
  private playSinceAd = 0;
  private playForAd = adsConfig.firstAfterPlay;
  private column: LightColumn;
  /** ground disc around the easy first passenger: stop inside it */
  private stopZone: StopZone;
  /** gold column over the sight a tourist wants to see */
  private sightColumn: LightColumn;
  private hornWas = false;
  private garageAngle = 0.6;
  private lockedToast = 0;
  private snoreTimer = 0;
  private passengers: PassengerManager | null = null;
  private stunts: Stunts | null = null;
  private touch: TouchControls;
  private speedo = new Speedometer();
  private scores = new Scores();
  private career = new Career();
  /** scene objects and physics bodies that belong to the loaded district */
  /** scene objects that are not part of any district (taxi, effects, markers) */
  private coreObjs: Set<THREE.Object3D> | null = null;
  private keepBodies = new Set<number>();
  private banked = 0;
  private roundStats = { jump: 0, drift: 0, nearMiss: 0, cakes: 0, sights: 0, naps: 0 };
  private chassisHandles: Set<number>;
  private spawn: { x: number; y: number; z: number };
  private spawnYaw = 0;

  state: State = 'menu';
  private platformPaused = false;
  private readySent = false;
  private roundsPlayed = 0;
  private tutorial = new Tutorial();
  /** this round started for a new player (tutorial not done): easy first passenger, traffic ramps up */
  private easyRound = false;
  /** seconds driven in this round (pauses excluded), and when the first passenger got in / out */
  private roundClock = 0;
  private firstBoard = -1;
  private firstRideSent = false;
  private accumulator = 0;
  private lastTime = performance.now();
  private scrape = 0;
  private contactCooldown = new Map<number, number>();
  private simTime = 0;
  private menuAngle = 0.6;

  // round
  time = 0;
  money = 0;
  deliveries = 0;
  private bestTip = 0;
  private bestBefore = 0;
  private continued = false;
  private doubled = false;
  private entry: ScoreEntry | null = null;
  combo = 0;
  private comboTimer = 0;
  private hurryTimer = 0;

  // dynamic resolution
  private pixelRatio: number;
  private slowTime = 0;
  private fastTime = 0;
  private fpsSmoothed = 60;
  private resLock = 0;
  private resCheck: { t: number; fps: number; ratio: number } | null = null;
  private contextLost = false;
  private shop: Shop;

  constructor(
    private platform: Platform,
    container: HTMLElement,
  ) {
    this.renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: 'high-performance' });
    this.pixelRatio = Math.min(window.devicePixelRatio, this.maxPixelRatio());
    this.renderer.setPixelRatio(this.pixelRatio);
    this.renderer.setSize(window.innerWidth, window.innerHeight);
    this.renderer.setClearColor(0x000000, 0);
    container.appendChild(this.renderer.domElement);
    this.input.attachMouse(this.renderer.domElement);
    // WebGL context loss (GPU reset, too many tabs): pause instead of drawing into a dead context
    this.renderer.domElement.addEventListener('webglcontextlost', (e) => {
      e.preventDefault();
      this.contextLost = true;
      if (this.state === 'playing') this.togglePause();
      track('webgl_context_lost');
    });
    this.renderer.domElement.addEventListener('webglcontextrestored', () => {
      this.contextLost = false;
      this.lastTime = performance.now();
    });

    this.scene.fog = new THREE.Fog(palette.skyBottom, gameConfig.fogNear, gameConfig.fogFar);
    this.lighting = new Lighting(this.renderer, this.scene);

    this.world = new RAPIER.World({ x: 0, y: -vehicleConfig.gravity, z: 0 });
    this.world.timestep = 1 / gameConfig.physicsHz;
    this.events = new RAPIER.EventQueue(true);

    const testTrack = new URLSearchParams(location.search).get('track') === 'test';
    if (testTrack) {
      this.track = new TestTrack(this.world, this.scene);
      this.spawn = gameConfig.spawn;
    } else {
      const s = cityConfig.spawnRoad;
      this.spawn = { x: s.x, y: 1.4, z: s.z };
      this.spawnYaw = s.yaw;
    }

    this.taxi = new Taxi(this.world, this.scene, this.spawn);
    this.taxi.reset(this.spawn, this.spawnYaw);
    this.chassisHandles = new Set(this.taxi.colliders.map((c) => c.handle));
    this.taxi.onLanding = (vy, air) => this.onLanding(vy, air);
    this.taxi.onDoorShut = () => this.sfx.pickup();
    this.fx = new DriftEffects(this.scene, this.taxi.wheels.length);
    this.damage = new TaxiDamage(this.taxi.mesh, this.scene);
    this.confetti = new Confetti(this.scene);
    this.column = new LightColumn(this.scene);
    this.stopZone = new StopZone(this.scene, rules.pickupRadius);
    this.sightColumn = new LightColumn(this.scene, 0xffd84a, 4.5, 55);

    this.applyGarage();
    if (!testTrack) {
      this.buildDistrict(this.career.district);
      this.taxi.reset(this.spawn, this.spawnYaw);
    }

    this.cam = new FollowCamera(window.innerWidth / window.innerHeight, this.world);
    this.applyQuality();
    this.prewarm();
    this.touch = new TouchControls(this.input);
    this.hud = new Hud(() => this.togglePause());
    this.minimap = new Minimap(this.hud.root);
    if (this.city) this.minimap.setCity(this.city);
    this.shop = new Shop(platform, this.career);
    void this.shop.init();
    this.screens = new Screens(
      {
        play: () => this.startRound(),
        restart: () => {
          this.leaveRound();
          this.maybeInterstitial();
          this.endTrial();
          this.startRound();
        },
        resume: () => this.resume(),
        mainMenu: () => {
          this.leaveRound();
          this.maybeInterstitial();
          this.endTrial();
          this.toMenu();
        },
        continueAd: () => this.continueAd(),
        doubleAd: () => this.doubleAd(),
        qualityChanged: () => this.applyQuality(),
        travel: (id) => this.travel(id),
        garageChanged: () => this.applyGarage(),
        dailyAd: () => this.platform.showRewardedAd('daily'),
        moneySfx: () => this.sfx.cash(),
        hasAds: () => this.platform.hasRewardedAds,
        shopItems: () => this.shop.items,
        buy: async (id) => {
          const ok = await this.shop.buy(id);
          if (ok) this.applyGarage();
          return ok;
        },
        garageCashAd: () => this.platform.showRewardedAd('garage_cash'),
        testDriveAd: async (id) => {
          if (!(await this.platform.showRewardedAd('test_drive')) || !this.career.startTrial(id)) return false;
          this.applyGarage();
          this.screens.hide();
          this.startRound();
          this.hud.toast(`${t('testDriving')}: ${t(`car_${id}` as StringKey)}`, 'good', 2.4);
          return true;
        },
        worldBoard: (m) => this.platform.leaderboardEntries(`money_${m}min`),
        worldPopup: this.platform.leaderboardType === 'native_popup' ? (m) => this.platform.showLeaderboardPopup(`money_${m}min`) : null,
      },
      this.scores,
      this.career,
    );

    this.input.onAction = (a) => {
      if (a === 'pause') this.togglePause();
      if (a === 'reset' && (debugEnabled || this.track)) this.resetTaxi();
    };

    platform.onPauseChange((p) => this.setPlatformPaused(p));
    // tab or app hidden mid-round: open the pause screen
    document.addEventListener('visibilitychange', () => {
      if (document.hidden && this.state === 'playing') this.togglePause();
    });
    // platform audio state: apply the current value at startup, then follow its events
    AudioEngine.instance.setPaused('platform-mute', !platform.audioEnabled);
    platform.onAudioChange((on) => AudioEngine.instance.setPaused('platform-mute', !on));
    // YouTube has its own mute control: no second one in the game
    if (this.platform.name !== 'youtube') new MuteButton();

    window.addEventListener('resize', () => this.onResize());
    // hidden on every platform: five quick taps on the round timer show the frame stats
    let taps: number[] = [];
    window.addEventListener('pointerdown', (e) => {
      const r = document.querySelector('.hud-time')?.getBoundingClientRect();
      if (!r || e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) return;
      taps = [...taps.filter((t) => e.timeStamp - t < 2000), e.timeStamp];
      if (taps.length >= 5) {
        taps = [];
        this.overlay.toggleStats();
      }
    });
    if (debugEnabled) {
      void createDebugPanel({
        onMassChange: () => this.taxi.applyMassProperties(),
        onGravityChange: () => (this.world.gravity = { x: 0, y: -vehicleConfig.gravity, z: 0 }),
        onReset: () => this.resetTaxi(),
      });
      this.overlay.enableStats();
    }

    if (this.track) {
      // free drive on the test track: no round, no menu
      this.state = 'playing';
      this.hud.show(true);
      this.touch.setEnabled(true);
    } else if (this.scores.list.length === 0) {
      // very first start: straight into a 1-minute round, the menu comes after it
      this.toMenu();
      settings.roundMinutes = 1;
      this.screens.hide();
      this.startRound();
    } else this.toMenu();
  }

  // --------------------------------------------------------------- districts
  /** Builds a district (city, traffic, pedestrians, passengers) and remembers what belongs to it. */
  private buildDistrict(d: District) {
    this.coreObjs ??= new Set(this.scene.children);
    this.keepBodies.clear();
    this.world.bodies.forEach((b) => this.keepBodies.add(b.handle));

    const city = (this.city = new City(this.world, this.scene, d, (x) => this.career.unlocked(x)));
    // start on the open road lane nearest the usual spot (hand-drawn networks have no road there)
    const s = city.rescue(cityConfig.spawnRoad.x, cityConfig.spawnRoad.z);
    this.spawn = { x: s.x, y: 1.4, z: s.z };
    this.spawnYaw = s.yaw;
    this.minimap?.setCity(city);
    const spots = {
      pigeons: city.parkSpots,
      construction: [...city.constructionSpots, ...city.decor.scaffoldSpots],
      centre: d.timesSquare ? city.timesSquare : city.landmarkPos,
    };
    if (this.ambience) this.ambience.setSpots(spots);
    else this.ambience = new Ambience(spots);
    this.ambience.setSound(d.sound);
    this.music.setVariant(d.sound.musicRate, d.sound.musicTone);
    this.passengers = new PassengerManager(this.scene, city, {
      onBoard: (r) => this.onBoard(r),
      onDeliver: (dl, at) => this.onDeliver(dl, at),
      onRushLate: (r) => this.onRushLate(r),
      onSight: (r) => this.onSight(r),
      onWake: (r) => this.onWake(r),
    });
    this.passengers.moneyFactor = d.moneyFactor;
    this.passengers.district = d;
    this.applyPerks();
    this.passengers.reset(this.taxi.position);
    const traffic = (this.traffic = new Traffic(this.world, this.scene, Math.round((trafficConfig.count[settings.quality] ?? 12) * d.trafficFactor), this.taxi.position, city.net, city.roads));
    traffic.onHonk = (at) => this.sfx.honk(at);
    this.peds = new Pedestrians(this.scene, Math.round((pedestrianConfig.count[settings.quality] ?? 40) * d.pedFactor), this.taxi.position, city.net, city.roads);
    this.peds.onScream = (_at, pitch) => this.voices.say('scream', pitch);
    this.peds.onScold = (_at, pitch) => this.voices.say('scold', pitch);
    this.stunts = new Stunts([...city.cars.cars, ...traffic.cars]);
    this.stunts.onStunt = (e) => this.onStunt(e);
    (this.scene.fog as THREE.Fog).color.setHex(d.fog);
    document.documentElement.style.setProperty('--sky-bottom', '#' + d.fog.toString(16).padStart(6, '0'));
  }

  /** Tunnel gates at the city edge: drive in to carry on in the next district. */
  /** Fallen into a canal or the basin: fished out onto the nearest road. */
  private checkWater() {
    const p = this.taxi.position;
    if (p.y > -1.6 || !this.city) return;
    const r = this.city.rescue(p.x, p.z);
    this.sfx.splash();
    this.taxi.reset({ x: r.x, y: this.spawn.y, z: r.z }, r.yaw);
    this.cam.snap();
    this.hud.toast(t('splash'), 'bad', 1.8);
  }

  private checkPortals() {
    const c = this.city;
    if (!c) return;
    const tp = this.taxi.position;
    const v = this.taxi.velocity;
    for (const g of c.portals) {
      const dx = tp.x - g.pos.x;
      const dz = tp.z - g.pos.z;
      const depth = -(dx * g.out.x + dz * g.out.z); // metres inside the wall
      const lateral = Math.abs(dx * g.out.z - dz * g.out.x);
      if (lateral > cityConfig.roadWidth / 2 + 1 || depth > 16) continue;
      if (!g.open) {
        if (performance.now() - this.lockedToast > 6000) {
          this.lockedToast = performance.now();
          const d = districtById(g.to);
          this.hud.toast(`${dname(d)}: ${t('lockedStars').replace('{n}', String(d.unlockStars))}`, 'bad', 2);
        }
        continue;
      }
      if (depth < 9 && v.x * g.out.x + v.z * g.out.z > 1) {
        this.driveThrough(g.to);
        return;
      }
    }
  }

  /**
   * Seamless district change during a round: a short title card while the next district
   * loads, then the taxi rolls out of its tunnel gate with the same speed, passenger,
   * time, money and combo (M5 acceptance: "lädt nach, ohne die Fahrt zu unterbrechen").
   */
  private driveThrough(id: DistrictId) {
    const from = this.career.district.id;
    const to = districtById(id);
    if (!this.career.setDistrict(id)) return;
    this.state = 'transit';
    const speed = clamp(this.taxi.forwardSpeed, 8, 22);
    const ride = this.passengers?.ride ?? null;
    this.touch.setEnabled(false);
    this.hud.show(false);
    this.screens.showTravel(to);
    this.sfx.timeBonus();
    track('district_drive_through', { from, to: to.id });
    this.platform.message('in_game_loading_started');
    setTimeout(() => {
      this.teardownDistrict();
      this.buildDistrict(to);
      this.applyQuality();
      this.prewarm();
      this.platform.message('in_game_loading_stopped');
      const entry = this.city!.portals.find((p) => p.to === from)!;
      const o = entry.out;
      const yaw = Math.atan2(o.x, o.z); // facing into the city (−out)
      const right = new THREE.Vector3(Math.cos(yaw), 0, -Math.sin(yaw));
      const pos = entry.pos.clone().addScaledVector(o, -16).addScaledVector(right, cityConfig.roadWidth / 4);
      this.taxi.reset({ x: pos.x, y: this.spawn.y, z: pos.z }, yaw);
      this.taxi.body.setLinvel({ x: -o.x * speed, y: 0, z: -o.z * speed }, true);
      this.cam.snap();
      this.passengers!.reset(this.taxi.position);
      if (ride) {
        this.passengers!.adoptRide(ride, this.taxi.position);
        this.column.show(ride.dest.pos);
        this.sightColumn.show(ride.sight && !ride.sightSeen ? ride.sight.pos : null);
        this.hud.showCard(ride.look, ride.wish, ride.dest.address);
      } else {
        this.column.show(null);
        this.sightColumn.show(null);
      }
      this.screens.hide();
      this.hud.show(true);
      this.touch.setEnabled(true);
      this.state = 'playing';
      this.showRule(2.8);
    }, 350);
  }

  /** Removes the loaded district from scene and physics world (the taxi and effects stay). */
  private teardownDistrict() {
    this.passengers?.reset(this.taxi.position);
    // everything that is not core belongs to the district (also objects added after the build, e.g. instanced props)
    for (const o of this.scene.children.filter((c) => !this.coreObjs!.has(c))) {
      this.scene.remove(o);
      o.traverse((c) => {
        const m = c as THREE.Mesh;
        if (m.geometry) m.geometry.dispose();
        const mats = Array.isArray(m.material) ? m.material : m.material ? [m.material] : [];
        for (const mat of mats) {
          (mat as THREE.MeshLambertMaterial).map?.dispose();
          mat.dispose();
        }
      });
    }
    const drop: RAPIER.RigidBody[] = [];
    this.world.bodies.forEach((b) => {
      if (!this.keepBodies.has(b.handle)) drop.push(b);
    });
    for (const b of drop) this.world.removeRigidBody(b);
    this.contactCooldown.clear();
    this.city = null;
    this.minimap?.clear();
    this.passengers = null;
    this.traffic = null;
    this.peds = null;
    this.stunts = null;
  }

  /** Drive to another district: short title card, rebuild, back to the menu. */
  private travel(id: DistrictId) {
    const d = districtById(id);
    if (!this.career.setDistrict(id) || d.id === this.city?.district.id) {
      this.screens.show('start');
      return;
    }
    this.screens.showTravel(d);
    // let the title card paint first, then rebuild in one go
    track('district_travel', { to: d.id });
    this.platform.message('in_game_loading_started');
    setTimeout(() => {
      this.teardownDistrict();
      this.buildDistrict(d);
      this.applyQuality();
      this.prewarm();
      this.platform.message('in_game_loading_stopped');
      this.toMenu();
    }, 60);
  }

  /** Garage vehicle, its look and upgrades → car values and body. */
  private applyGarage() {
    const c = this.career;
    const model = c.car;
    Object.assign(vehicleConfig, BASE_CAR, model.handling);
    const e = c.level('engine');
    const g = c.level('tires');
    vehicleConfig.maxSpeed *= 1 + careerConfig.engineSpeedPerLevel * e;
    vehicleConfig.launchAccel *= 1 + careerConfig.engineAccelPerLevel * e;
    vehicleConfig.frontGrip *= 1 + careerConfig.tiresGripPerLevel * g;
    vehicleConfig.rearGrip *= 1 + careerConfig.tiresGripPerLevel * g;
    this.audio.setEngine(model.engine.sample, model.engine.rise);
    cameraConfig.distance = BASE_CAM.distance * model.camScale;
    cameraConfig.height = BASE_CAM.height * model.camScale;
    cameraConfig.roofHeight = model.id === 'london' ? 1.15 : model.id === 'vespa' ? 0.7 : BASE_CAM.roofHeight;
    const look = c.look(model.id);
    if (this.taxi.model !== model || this.taxi.look !== look) {
      this.coreObjs?.delete(this.taxi.mesh.root);
      this.taxi.setModel(model, look);
      this.coreObjs?.add(this.taxi.mesh.root);
      this.damage.bind(this.taxi.mesh, model.bodyHalf);
      this.chassisHandles = new Set(this.taxi.colliders.map((col) => col.handle));
      this.keepBodies.add(this.taxi.body.handle);
    }
    this.taxi.applyMassProperties();
    this.taxi.mesh.paint.color.setHex(this.taxi.mesh.paintColor ?? model.color);
    this.applyPerks();
  }

  /** Garage vehicle perks and the meter upgrade → passenger rules (fare, stop speed, extra time per delivery). */
  private applyPerks() {
    const perks = this.career.car.perks;
    if (!this.passengers) return;
    this.passengers.fareFactor = perks.fare;
    this.passengers.stopSpeed = perks.stopKmh / 3.6;
    this.passengers.extraTime = perks.deliveryTime + this.career.level('meter') * careerConfig.meterSecondsPerLevel;
  }

  start() {
    this.lastTime = performance.now();
    let last = 0;
    this.renderer.setAnimationLoop((now) => {
      // at most 60 fps: 120 Hz screens would only burn battery and heat
      if (now - last < 1000 / 60 - 2) return;
      last = now;
      if (this.contextLost) return;
      this.frame();
      // game_ready once the first playable frame is on screen
      if (!this.readySent) {
        this.readySent = true;
        requestAnimationFrame(() => {
          this.platform.gameReady();
          if (this.levelStartPending) this.platform.message('level_started');
          this.levelStartPending = false;
          // recorded sounds load after the first playable frame, so they never delay it
          samples.preload();
        });
      }
    });
  }

  /** Interstitial at a round end, only after enough driving since the last request (adsConfig). */
  private maybeInterstitial() {
    if (this.state !== 'ended') return;
    if (this.playSinceAd < this.playForAd) return;
    this.playSinceAd = 0;
    this.playForAd = adsConfig.betweenPlay;
    this.platform.showInterstitial('round_end');
  }

  // ------------------------------------------------------------------ states
  private toMenu() {
    this.endTrial();
    this.state = 'menu';
    this.platform.setBanner(true);
    this.hud.show(false);
    this.touch.setEnabled(false);
    this.column.show(null);
    this.sightColumn.show(null);
    this.resetTaxi();
    this.passengers?.reset(this.taxi.position);
    this.screens.show('start');
    AudioEngine.instance.setPaused('pause-user', false);
  }

  /** The district's own rule, shown when a round starts and on arrival in a new district. */
  private showRule(seconds: number) {
    const d = this.career.district;
    this.hud.toast(dname(d), 'good', seconds, t(`rule_${d.rule}` as StringKey));
  }

  private startRound() {
    this.platform.setBanner(false);
    this.resetTaxi();
    this.easyRound = !Save.get<{ tutorialDone?: boolean }>('progress')?.tutorialDone;
    this.roundClock = 0;
    this.firstBoard = -1;
    this.firstRideSent = false;
    const startFwd = new THREE.Vector3(0, 0, -1).applyAxisAngle(new THREE.Vector3(0, 1, 0), this.spawnYaw);
    this.passengers?.reset(this.taxi.position, this.easyRound, startFwd);
    this.traffic?.setActive(this.easyRound ? 0 : Infinity, this.taxi.position, startFwd);
    this.stunts?.reset();
    this.time = (settings.roundMinutes === 1 ? rules.startTime : settings.roundMinutes * 60);
    this.money = 0;
    this.banked = 0;
    this.roundStats = { jump: 0, drift: 0, nearMiss: 0, cakes: 0, sights: 0, naps: 0 };
    this.deliveries = 0;
    this.bestTip = 0;
    this.continued = false;
    this.doubled = false;
    if (this.career.refunded > 0) {
      // once: earlier paint jobs became cab body styles, their price went back to the bank
      this.hud.toast(t('paintsRefunded').replace('{n}', money(this.career.refunded)), 'good', 4);
      this.career.refunded = 0;
    }
    this.entry = null;
    this.bestBefore = this.scores.best(settings.roundMinutes, this.career.district.id);
    this.combo = 0;
    this.comboTimer = 0;
    this.column.show(null);
    this.sightColumn.show(null);
    this.hud.reset(0, this.time);
    this.hud.show(true);
    this.touch.setEnabled(true);
    this.state = 'playing';
    AudioEngine.instance.setPaused('pause-user', false);
    this.lastTime = performance.now();
    // the first-start round begins before game_ready: the message follows it then
    if (this.readySent) this.platform.message('level_started');
    else this.levelStartPending = true;
    this.tutorial.start(this.hud);
    this.showRule(2.8);
  }

  private endRound() {
    this.tutorial.stop();
    this.platform.setBanner(true);
    this.roundsPlayed++;
    this.platform.message('level_completed');
    this.state = 'ended';
    this.time = 0;
    this.hud.setTime(0, true);
    this.hud.show(false);
    this.touch.setEnabled(false);
    this.sfx.roundEnd();
    vibrate([80, 60, 80]);
    if (this.entry) this.scores.update(this.entry, this.money);
    else this.entry = this.scores.add(this.money, this.deliveries, settings.roundMinutes, this.career.district.id);
    const record = this.money > this.bestBefore && this.money > 0;
    const progress = this.bankRound();
    track('round_finished', { minutes: settings.roundMinutes, district: this.career.district.id, money: this.money, deliveries: this.deliveries, car: this.career.car.id, continued: this.continued });
    if (record) setTimeout(() => this.sfx.record(), 700);
    this.submitScore();
    this.screens.showResults({
      money: this.money,
      deliveries: this.deliveries,
      bestTip: this.bestTip,
      record,
      canContinue: !this.continued && this.platform.hasRewardedAds,
      canDouble: !this.doubled && this.platform.hasRewardedAds,
      entry: this.entry,
      ...progress,
    });
  }

  /** A test drive lasts one round. */
  private endTrial() {
    if (this.career.endTrial()) this.applyGarage();
  }

  /** Leaving a round from the pause menu still counts: money is banked and the result recorded. */
  private leaveRound() {
    this.tutorial.stop();
    if (this.state !== 'paused') return;
    this.roundsPlayed++;
    this.platform.message('level_completed');
    if (this.money > 0) {
      if (this.entry) this.scores.update(this.entry, this.money);
      else this.entry = this.scores.add(this.money, this.deliveries, settings.roundMinutes, this.career.district.id);
    }
    if (this.money > this.banked) this.bankRound();
    this.submitScore();
    track('round_left', { minutes: settings.roundMinutes, district: this.career.district.id, money: this.money, deliveries: this.deliveries, time_left: Math.round(this.time) });
    this.state = 'ended';
  }

  private async continueAd() {
    const ok = await this.platform.showRewardedAd('continue');
    if (!ok) return false;
    this.continued = true;
    this.platform.setBanner(false);
    this.time = rules.continueSeconds;
    this.hud.setTime(this.time, false);
    this.hud.timeBonus(rules.continueSeconds);
    this.hud.show(true);
    this.touch.setEnabled(true);
    this.state = 'playing';
    this.lastTime = performance.now();
    return true;
  }

  private async doubleAd() {
    const ok = await this.platform.showRewardedAd('double');
    if (!ok) return false;
    this.doubled = true;
    this.money *= 2;
    if (this.entry) this.scores.update(this.entry, this.money);
    this.screens.updateProgress(this.bankRound());
    this.submitScore();
    this.sfx.cash();
    return true;
  }

  /** Banks what the round earned since the last time (continue / double), updates stars. */
  private bankRound() {
    const maxStars = districts.length * 3;
    const before = this.career.totalStars;
    const r = this.career.recordRound(this.money, settings.roundMinutes, this.money - this.banked);
    this.banked = this.money;
    const allStars = before < maxStars && this.career.totalStars >= maxStars;
    if (allStars) track('all_stars');
    return {
      allStars, banked: this.money, stars: r.starsAfter, starsBefore: r.starsBefore, unlocked: r.unlockedNow, nextGoal: this.career.nextGoal(settings.roundMinutes), bank: this.career.bank };
  }

  /** Daily task: checked whenever money, deliveries or stunts change during a round. */
  private checkChallenge() {
    const c = this.career.challenge;
    if (c.done) return;
    const v: Record<string, number> = {
      deliveries: this.deliveries,
      money: this.money,
      jump: this.roundStats.jump,
      drift: this.roundStats.drift,
      nearMiss: this.roundStats.nearMiss,
      cakes: this.roundStats.cakes,
      sights: this.roundStats.sights,
      naps: this.roundStats.naps,
      districtMoney: c.district === this.career.district.id ? this.money : 0,
    };
    if ((v[c.kind] ?? 0) >= c.target && this.career.completeChallenge()) {
      this.hud.toast(`${t('taskDone')} +${money(careerConfig.challengeReward)}`, 'good', 2.4);
      setTimeout(() => this.sfx.record(), 300);
    }
  }

  /**
   * Global leaderboards: one board per round length (Playgama SaaS, Yandex, ...) plus 'best_round',
   * the best single round over everything. YouTube keeps only that one main score, and it is
   * always the saved best, so the score YouTube shows matches the game's own save.
   */
  private submitScore() {
    if (this.platform.name !== 'youtube' && this.money > 0) this.platform.submitScore(`money_${settings.roundMinutes}min`, this.money);
    const best = this.scores.overallBest;
    if (best > 0) this.platform.submitScore('best_round', best);
  }

  private togglePause() {
    if (this.state === 'playing') {
      this.state = 'paused';
      this.touch.setEnabled(false);
      this.platform.setBanner(true);
      this.screens.show('pause');
      AudioEngine.instance.setPaused('pause-user', true);
      this.platform.message('level_paused');
    } else if (this.state === 'paused' && this.screens.name === 'pause') {
      this.screens.hide();
      this.resume();
    }
  }

  private resume() {
    this.platform.setBanner(false);
    this.input.reset();
    this.platform.message('level_resumed');
    this.state = 'playing';
    this.touch.setEnabled(true);
    AudioEngine.instance.setPaused('pause-user', false);
    this.lastTime = performance.now();
  }

  private setPlatformPaused(p: boolean) {
    // a round paused by the platform comes back on the pause screen, the player resumes it
    if (p && this.state === 'playing') this.togglePause();
    this.platformPaused = p;
    // no input during ads / platform pause, and nothing stays held down afterwards
    this.input.reset();
    if (p) this.touch.setEnabled(false);
    else if (this.state === 'playing') this.touch.setEnabled(true);
    AudioEngine.instance.setPaused('pause-platform', p);
    if (!p) this.lastTime = performance.now();
  }

  private resetTaxi() {
    this.taxi.reset(this.spawn, this.spawnYaw);
    this.damage.reset();
    this.cam.snap();
  }

  private maxPixelRatio() {
    return Math.min(gameConfig.maxPixelRatio, qualityPixelRatio[settings.quality]);
  }

  /**
   * Compiles the shaders of everything in the scene now (in parallel where the browser can),
   * including what is not on screen yet, like the near detail level of cars or a hidden passenger:
   * otherwise each compiles the first time it comes into view and the game stutters.
   */
  private prewarm() {
    this.lighting.update(0, this.taxi.position, this.taxi.forward);
    this.renderer.compileAsync(this.scene, this.cam.camera).catch(() => undefined);
  }

  private applyQuality() {
    this.pixelRatio = Math.min(window.devicePixelRatio, this.maxPixelRatio());
    this.renderer.setPixelRatio(this.pixelRatio);
    // view distance: fog end and camera far plane
    const far = gameConfig.fogFarByQuality[settings.quality] ?? gameConfig.fogFar;
    const fog = this.scene.fog as THREE.Fog;
    fog.far = far;
    fog.near = Math.min(gameConfig.fogNear, far * 0.35);
    this.cam.camera.far = far + 20;
    this.cam.camera.updateProjectionMatrix();
    this.lighting.setQuality(settings.quality);
  }

  private onResize() {
    const w = window.innerWidth;
    const h = window.innerHeight;
    this.renderer.setSize(w, h);
    requestAnimationFrame(() => this.screens.fit());
    this.cam.camera.aspect = w / h;
    this.cam.camera.updateProjectionMatrix();
  }

  // ------------------------------------------------------------------- frame
  private frame() {
    const now = performance.now();
    this.overlay.frameStart(now);
    const frameDt = Math.min(0.1, (now - this.lastTime) / 1000);
    this.lastTime = now;
    if (this.platformPaused || this.state === 'paused') {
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
    if (this.state === 'playing') {
      this.roundClock += frameDt;
      // new players: the streets fill up over the round, the full amount only near its end
      if (this.easyRound && this.traffic) this.traffic.setActive(this.traffic.cars.length * Math.min(1, this.roundClock / rules.easyTrafficRamp), this.taxi.position, this.taxi.forward);
    }

    this.taxi.render(alpha);
    this.taxi.updateDoors(frameDt);
    this.track?.sync();
    if (this.city) {
      this.city.props.sync();
      this.city.cars.sync();
      this.traffic?.sync();
      this.city.decor.update(frameDt);
      if (this.peds && this.traffic) this.peds.update(frameDt, this.taxi.renderPos, this.taxi.velocity, this.traffic.cars, this.cam.camera.position);
    }

    const garage = this.screens.screen === 'garage' && this.state !== 'playing';
    if (garage) this.updateGarageCamera(frameDt);
    else {
      if (this.cam.camera.view?.enabled) this.cam.camera.clearViewOffset();
      if (this.state === 'menu') this.updateMenuCamera(frameDt);
      else this.cam.update(frameDt, this.taxi);
    }

    if (this.state === 'playing') {
      this.updateRound(frameDt);
      this.playSinceAd += frameDt;
    }
    if (this.state === 'playing') this.checkPortals();
    if (this.state === 'playing') this.checkWater();
    this.passengers?.update(frameDt, this.taxi, this.cam.camera.position, this.state === 'playing');
    this.updateTargets();

    this.fx.update(frameDt, this.taxi, this.cam.camera, this.renderer.domElement.height);
    this.confetti.update(frameDt);
    this.damage.update(frameDt, this.taxi.velocity);
    this.column.update(frameDt);
    this.stopZone.show(this.state === 'playing' && this.easyRound ? (this.passengers?.easyPassengerPos() ?? null) : null);
    this.stopZone.update(frameDt);
    this.sightColumn.update(frameDt);
    this.hud.update(frameDt, this.cam.camera);
    this.updateAudio();
    this.updateMusic();
    this.ambience?.update(frameDt, this.cam.camera.position);
    AudioEngine.instance.updateListener(this.cam.camera);
    this.cam.camera.getWorldDirection(this.lookDir).setY(0).normalize();
    this.lighting.update(frameDt, this.taxi.renderPos, this.lookDir);
    this.city?.cars.cull(this.cam.camera);
    this.traffic?.cull(this.cam.camera);
    this.renderer.render(this.scene, this.cam.camera);
    this.updateResolution(frameDt);
    this.speedo.update(this.taxi.forwardSpeed, this.taxi.gearbox.rpm, this.taxi.gearbox.label);
    this.overlay.updateStats(this.fpsSmoothed, this.taxi, this.renderer.info.render, `${settings.quality} · px ${this.pixelRatio.toFixed(2)} · shadow ${this.renderer.shadowMap.enabled ? this.lighting.sun.shadow.mapSize.x : 'off'}`);
  }

  /** Music follows the round: calm in menus, full band while driving, tense at the end, lead at a high combo. */
  private updateMusic() {
    const driving = this.state === 'playing';
    this.music.setMode(driving ? 'drive' : 'menu');
    this.music.setTense(driving && this.time <= rules.lowTimeWarning);
    this.music.setLead(driving && this.combo >= audioConfig.musicComboLeadAt);
  }

  /** Slow camera sway down the avenue behind the start screen, taxi in the right third. */
  /** Garage: the car turns slowly on the free side of the screen (panel on the right / bottom). */
  private updateGarageCamera(dt: number) {
    this.garageAngle += dt * 0.45;
    const c = this.cam.camera;
    const p = this.taxi.renderPos;
    const m = this.taxi.model;
    const r = m.id === 'vespa' ? 4.2 : 7.2;
    const a = this.garageAngle;
    c.position.set(p.x + Math.sin(a) * r, p.y + (m.id === 'vespa' ? 1.3 : 2.0), p.z + Math.cos(a) * r);
    c.lookAt(p.x, p.y + 0.2, p.z);
    // shift the picture so the car sits in the middle of the free area
    const w = window.innerWidth;
    const h = window.innerHeight;
    if (w > h) c.setViewOffset(w, h, w * 0.24, 0, w, h);
    else c.setViewOffset(w, h, 0, h * 0.26, w, h);
    this.cam.snap();
  }

  private updateMenuCamera(dt: number) {
    this.menuAngle += dt * 0.25;
    const c = this.cam.camera;
    const p = this.taxi.renderPos;
    const sway = Math.sin(this.menuAngle);
    // portrait: taxi centred low in the frame, under the menu
    const pt = this.cam.portrait;
    c.position.set(p.x - 3.8 + 2.6 * pt + sway * 1.5, 2.6 + 0.8 * pt + Math.sin(this.menuAngle * 0.6) * 0.4, p.z + 9 + 3 * pt);
    c.lookAt(p.x - 2.7 + 2.5 * pt + sway * 0.8, 1.6 + 2.8 * pt, p.z - 6);
    this.cam.snap();
  }

  private updateRound(dt: number) {
    if (!this.city) return;
    if (this.passengers) this.tutorial.update(dt, this.passengers.target(this.taxi.position), this.taxi.position);
    // timer
    const before = this.time;
    if (!this.tutorial.holdTimer) this.time -= dt;
    const low = this.time <= rules.lowTimeWarning;
    if (low && Math.ceil(this.time) !== Math.ceil(before) && this.time > 0) this.sfx.tick(this.time <= 5);
    this.hud.setTime(this.time, low);
    if (this.time <= 0) {
      this.endRound();
      return;
    }
    // combo timeout
    if (this.combo > 0) {
      this.comboTimer -= dt;
      if (this.comboTimer <= 0) this.combo = 0;
    }
    this.hud.setCombo(this.combo, this.comboTimer / rules.comboTimeout);
    this.hud.setMoney(this.money);
    this.updateCard(dt);
  }

  private updateCard(dt: number) {
    const r = this.passengers?.ride;
    if (!r) return;
    switch (r.wish) {
      case 'rush': {
        const k = r.rushLeft / r.rushTotal;
        this.hud.updateCard(k, r.late ? 'angry' : k < 0.35 ? 'worried' : 'happy', r.late ? t('late') : `${t('rush')} · ${Math.ceil(r.rushLeft)}s`);
        this.hurryTimer -= dt;
        if (!r.late && k < 0.4 && this.hurryTimer <= 0) {
          this.hurryTimer = 5;
          this.say('hurry', r);
        }
        break;
      }
      case 'cake':
        this.hud.updateCard(r.cakeHealth, r.cakeHealth < 0.25 ? 'angry' : r.cakeHealth < 0.65 ? 'worried' : 'happy');
        break;
      case 'party':
        this.hud.updateCard(Math.min(1, r.stuntTips / 30), 'happy', `${t('party')} · +${money(r.stuntTips)}`);
        break;
      case 'tourist':
        this.hud.updateCard(r.sightSeen ? 1 : 0.5, 'happy', r.sightSeen ? t('sightSeen') : t('sightseeing'));
        break;
      case 'grandpa':
        this.hud.updateCard(r.sleep, r.awake ? 'angry' : r.sleep < 0.5 ? 'worried' : 'happy', r.awake ? t('awake') : t('asleep'));
        this.snoreTimer -= dt;
        if (!r.awake && this.snoreTimer <= 0) {
          this.snoreTimer = 2.6 + Math.random();
          this.say('snore', r);
        }
        break;
      default:
        this.hud.updateCard(1, 'happy');
    }
  }

  private updateTargets() {
    const target = this.state === 'playing' ? this.passengers?.target(this.taxi.renderPos) : null;
    if (this.state === 'playing') {
      const ride = this.passengers?.ride;
      const sight = ride?.wish === 'tourist' && ride.sight && !ride.sightSeen ? ride.sight.pos : null;
      const waiting = ride || !this.passengers ? [] : this.passengers.waiting.map((w) => w.spawn.pos);
      this.minimap.update(this.taxi.renderPos, this.cam.camera, target ?? null, sight, waiting);
    }
    if (!target) {
      this.hud.setDistance(null, null, 'passenger', this.cam.camera);
      return;
    }
    const d = Math.hypot(target.pos.x - this.taxi.renderPos.x, target.pos.z - this.taxi.renderPos.z);
    const at = this.taxi.renderPos.clone();
    at.y += 3.1;
    this.hud.setDistance(d, at, target.kind, this.cam.camera);
  }

  // ----------------------------------------------------------------- physics
  private physicsStep(dt: number) {
    this.input.mouseEnabled = this.state === 'playing' && !this.platformPaused;
    const input = this.state === 'playing' ? this.input.state : this.state === 'ended' ? BRAKE_INPUT : NO_INPUT;
    this.taxi.step(dt, input);
    if (this.state === 'playing' && this.passengers?.ride?.wish === 'grandpa') {
      if (input.horn && !this.hornWas) this.passengers.disturb(rules.grandpaHorn);
      if (this.taxi.brake > 0.9 && this.taxi.forwardSpeed > rules.grandpaBrakeSpeed && !this.taxi.drifting) this.passengers.disturb(rules.grandpaBrakeDrain * dt);
    }
    this.hornWas = input.horn;
    if (this.traffic && this.city) this.traffic.step(dt, this.taxi.position, this.taxi.forward, this.city.cars.cars, this.peds?.onRoad);
    // street lamps snap off when the taxi comes at them fast enough (before the solver can stop it)
    const knocked = this.city ? this.city.props.knockLamps(this.taxi.position, this.taxi.velocity, rules.lampKnockSpeed, dt) : 0;
    if (knocked > 0) {
      // ploughing through costs some speed (the pole itself is light next to the car)
      const v = this.taxi.body.linvel();
      const k = rules.lampKnockKeep ** knocked;
      this.taxi.body.setLinvel({ x: v.x * k, y: v.y, z: v.z * k }, true);
      this.audio.impact('metal', 0.7);
      this.cam.shake(3);
      vibrate(25);
    }
    stepWorld(this.world, this.events);
    this.simTime += dt;
    this.taxi.snapshot();

    // impacts from contact force events
    this.events.drainContactForceEvents((e) => {
      const h1 = e.collider1();
      const h2 = e.collider2();
      const taxiFirst = this.chassisHandles.has(h1);
      if (!taxiFirst && !this.chassisHandles.has(h2)) return;
      const other = taxiFirst ? h2 : h1;
      this.onTaxiContact(other, e.totalForceMagnitude() * dt, taxiFirst ? h1 : h2);
    });

    // scraping along static geometry, touching parked cars
    let touching = false;
    for (const col of this.taxi.colliders) {
      this.world.contactPairsWith(col, (other) => {
        const info = colliderInfo(other.handle);
        if (!info || info.isProp) return;
        this.world.contactPair(col, other, (m) => {
          for (let i = 0; i < m.numContacts(); i++)
            if (m.contactDist(i) < 0.05) {
              touching = true;
              if (info.isCar) {
                const parent = other.parent();
                if (parent) this.stunts?.carTouched(parent.handle);
              }
            }
        });
      });
    }
    const target = touching ? clamp((this.taxi.speed - 1.5) / 14, 0, 1) : 0;
    this.scrape += (target - this.scrape) * (touching ? 0.5 : 0.15);

    if (this.state === 'playing') this.stunts?.step(dt, this.taxi);

    // potholes / bumps
    if (this.taxi.airTime === 0 && this.taxi.maxCompressionVel > audioConfig.bumpMinCompressionVel) {
      this.audio.suspension((this.taxi.maxCompressionVel - audioConfig.bumpMinCompressionVel) / 3);
    }

    const shift = this.taxi.gearbox.shiftEvent;
    if (shift !== 0) this.audio.shift(shift > 0);
  }

  private onTaxiContact(otherHandle: number, impulse: number, chassisHandle: number) {
    const info = colliderInfo(otherHandle);
    if (!info) return;
    const last = this.contactCooldown.get(otherHandle) ?? -1;
    const fresh = this.simTime - last > 0.3;
    this.contactCooldown.set(otherHandle, this.simTime);

    const dv = impulse / vehicleConfig.mass; // taxi velocity change
    if (info.isTraffic) {
      const parent = this.world.getCollider(otherHandle)?.parent();
      if (parent) this.traffic?.hit(parent.handle, dv);
    }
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
    const local = this.contactNormal(chassisHandle, otherHandle);
    // sturdy vehicles (London cab) take knocks as softer: less damage, combo and cargo survive more
    const hit = dv / this.career.car.perks.toughness;
    if (!info.isProp && fresh) this.damage.impact(local, hit);
    this.taxi.impactKick(Math.max(dv, intensity * 3), local);

    if (!info.isProp && this.state === 'playing' && fresh && hit >= rules.comboBreakDeltaV) this.hardCrash(hit);
  }

  /** Direction from the taxi towards what it touches, in taxi body space. */
  private contactNormal(chassisHandle: number, otherHandle: number) {
    const n = new THREE.Vector3();
    const a = this.world.getCollider(chassisHandle);
    const b = this.world.getCollider(otherHandle);
    if (a && b) {
      this.world.contactPair(a, b, (m, flipped) => {
        if (m.numContacts() === 0 || n.lengthSq() > 0) return;
        const w = m.normal();
        n.set(w.x, w.y, w.z).multiplyScalar(flipped ? -1 : 1);
      });
    }
    if (n.lengthSq() < 1e-6) {
      // contact already resolved: assume we hit what we were driving into
      n.copy(this.taxi.velocity);
      if (n.lengthSq() < 1e-6) n.copy(this.taxi.forward);
    }
    n.normalize();
    return n.applyQuaternion(this.taxi.quaternion.clone().invert());
  }

  /** Hard crash: breaks the combo, hurts the cake, the passenger complains. */
  private hardCrash(dv: number) {
    vibrate(60);
    if (this.combo >= 2) this.hud.popup('✕ ' + t('combo'), this.taxi.renderPos, 'bad');
    this.combo = 0;
    this.comboTimer = 0;
    const r = this.passengers?.ride;
    if (!r) return;
    const fee = this.passengers!.crash();
    if (fee > 0) this.hud.popup(`−${money(fee)}`, this.taxi.renderPos, 'bad');
    // light knocks barely matter, real crashes a lot (square of the impact above the soft limit)
    const sev = Math.max(0, dv - rules.crashSoftDeltaV) ** 2;
    this.passengers!.disturb(sev * rules.grandpaCrash);
    const lost = this.passengers!.damageCake(Math.min(1, sev * rules.cakeCrashDamage));
    if (lost > 0.04) {
      this.sfx.cakeSplat();
      this.say('ohno', r);
      if (r.cakeHealth <= 0.05) this.hud.toast(t('cakeRuined'), 'bad');
    } else if (lost > 0) this.sfx.cakeSplat();
    else this.say(r.wish === 'party' ? 'whee' : 'scream', r);
  }

  private onLanding(verticalSpeed: number, airTime: number) {
    if (this.state === 'playing') this.stunts?.landing(airTime, this.taxi);
    if (verticalSpeed < audioConfig.landingMinSpeed) return;
    this.audio.suspension(clamp(verticalSpeed / 12, 0.2, 1));
    this.cam.shake(verticalSpeed * 0.6);
    this.taxi.landingKick(verticalSpeed);
    const r = this.passengers?.ride;
    if (r && this.state === 'playing' && verticalSpeed > 4) {
      if (verticalSpeed > 5) this.passengers!.disturb((verticalSpeed - 5) * rules.grandpaLanding);
      const lost = this.passengers!.damageCake((verticalSpeed - 4) * rules.cakeLandingDamage * 10);
      if (lost > 0.01) this.sfx.cakeSplat();
    }
  }

  // ------------------------------------------------------------ game events
  private say(line: VoiceLine, r: Ride) {
    this.voices.say(line, r.look.voicePitch);
  }

  private onStunt(e: StuntEvent) {
    if (this.state !== 'playing') return;
    this.combo++;
    this.comboTimer = rules.comboTimeout;
    const mult = 1 + rules.comboStep * (this.combo - 1);
    const r = this.passengers?.ride;
    const party = r?.wish === 'party' ? rules.partyMultiplier : 1;
    const district = this.city?.district;
    const ruleX = e.kind === 'jump' && district?.rule === 'jumps' ? ruleConfig.jumpsTip : 1;
    const tip = Math.max(1, Math.round(e.tip * mult * party * ruleX * (district?.moneyFactor ?? 1)));
    this.roundStats[e.kind]++;
    this.checkChallenge();
    const label = t(e.kind);
    if (r) {
      this.passengers!.addStuntTip(tip);
      this.hud.popup(`+${money(tip)} ${label}`, e.at, party > 1 ? 'party' : '');
      if (e.kind !== 'nearMiss' || Math.random() < 0.5) this.say(r.wish === 'party' || e.kind === 'jump' ? 'whee' : 'scream', r);
    } else this.hud.popup(label, e.at, 'plain');
    if (this.combo >= 2) this.sfx.combo(this.combo);
    else this.sfx.tip();
  }

  private onBoard(r: Ride) {
    if (this.firstBoard < 0) this.firstBoard = this.roundClock;
    if (!this.taxi.hasDoors) this.sfx.pickup(); // with doors: the door sound plays when it shuts
    this.say('hail', r);
    setTimeout(() => this.say('destination', r), 650);
    this.hud.showCard(r.look, r.wish, r.dest.address);
    this.hud.popup(r.dest.address, this.taxi.renderPos, 'speech');
    if (r.wish !== 'none') this.hud.toast(t(r.wish), 'wish wish-' + r.wish, 3.2, t(`how_${r.wish}` as StringKey));
    this.column.show(r.dest.pos);
    this.sightColumn.show(r.sight?.pos ?? null);
    this.snoreTimer = 2.2;
    this.hurryTimer = 3;
    vibrate(25);
  }

  private onSight(r: Ride) {
    this.sightColumn.show(null);
    this.sfx.tip();
    this.say('whee', r);
    this.hud.toast(t('sightSeen'), 'good', 1.6);
    vibrate(20);
  }

  private onWake(r: Ride) {
    this.sfx.late();
    this.say('scold', r);
    this.hud.toast(t('wokeUp'), 'bad');
  }

  private onRushLate(r: Ride) {
    this.sfx.late();
    this.say('scold', r);
    this.hud.toast(t('late'), 'bad');
  }

  private onDeliver(d: Delivery, at: THREE.Vector3) {
    if (!this.firstRideSent) {
      this.firstRideSent = true;
      track('first_ride', { easy: this.easyRound, board_s: Math.round(this.firstBoard), deliver_s: Math.round(this.roundClock), district: this.career.district.id });
    }
    this.tutorial.delivered();
    this.money += d.total;
    this.time += d.extraTime;
    this.deliveries++;
    this.bestTip = Math.max(this.bestTip, d.stuntTips + d.wishTip);
    this.hud.setMoney(this.money, d.total);
    this.hud.timeBonus(d.extraTime);
    this.hud.popup(`+${money(d.total)}`, at, 'fare');
    this.checkChallenge();
    this.hud.hideCard();
    this.column.show(null);
    this.sightColumn.show(null);
    this.confetti.burst(d.ride.dest.pos);
    this.sfx.cash();
    setTimeout(() => this.sfx.timeBonus(), 350);
    vibrate([30, 40, 30]);

    const r = d.ride;
    let msg = '';
    let good = true;
    switch (r.wish) {
      case 'rush':
        msg = r.late ? t('late') : t('onTime');
        good = !r.late;
        break;
      case 'cake':
        msg = r.cakeHealth > 0.05 ? t('cakeSafe') : t('cakeRuined');
        good = r.cakeHealth > 0.5;
        break;
      case 'party':
        msg = t('partyTime');
        good = d.stuntTips > 0;
        break;
      case 'tourist':
        msg = r.sightSeen ? t('sightSeen') : t('sightMissed');
        good = r.sightSeen;
        break;
      case 'grandpa':
        msg = r.awake ? t('wokeUp') : t('slept');
        good = !r.awake;
        break;
    }
    if (d.wishMet) {
      if (r.wish === 'cake') this.roundStats.cakes++;
      if (r.wish === 'tourist') this.roundStats.sights++;
      if (r.wish === 'grandpa') this.roundStats.naps++;
      this.checkChallenge();
    }
    if (msg) this.hud.toast(`${msg}${d.wishTip > 0 ? ' +' + money(d.wishTip) : ''}`, good ? 'good' : 'bad');
    if (d.cleanBonus > 0) setTimeout(() => this.hud.toast(`${t('cleanRide')} +${money(d.cleanBonus)}`, 'good'), msg ? 1700 : 0);
    this.say(good ? (Math.random() < 0.5 ? 'cheer' : 'thanks') : 'scold', r);
  }

  // ------------------------------------------------------------------- audio
  private updateAudio() {
    const t = this.taxi;
    const input = this.state === 'playing' ? this.input.state : NO_INPUT;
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

  /**
   * Lower the render resolution when frames get slow, raise it again when there is headroom.
   * Never below `minPixelRatio` (and never below the device's own max × `minPixelRatioShare`), and if
   * lowering does not make it faster (frame-capped device, e.g. 30 Hz power saving) the step is undone.
   */
  private updateResolution(dt: number) {
    const fps = 1 / Math.max(dt, 1e-3);
    this.fpsSmoothed += (fps - this.fpsSmoothed) * 0.05;
    const max = Math.min(window.devicePixelRatio, this.maxPixelRatio());
    const min = Math.min(max, Math.max(gameConfig.minPixelRatio, max * gameConfig.minPixelRatioShare));
    this.resLock = Math.max(0, this.resLock - dt);
    if (this.resCheck) {
      this.resCheck.t -= dt;
      if (this.resCheck.t <= 0) {
        if (this.fpsSmoothed < this.resCheck.fps * 1.08) {
          // no gain: the frame rate is not limited by the resolution
          this.pixelRatio = this.resCheck.ratio;
          this.renderer.setPixelRatio(this.pixelRatio);
          this.resLock = 60;
        }
        this.resCheck = null;
        this.slowTime = this.fastTime = 0;
      }
      return;
    }
    if (this.fpsSmoothed < 45) {
      this.slowTime += dt;
      this.fastTime = 0;
    } else if (this.fpsSmoothed > 55) {
      this.fastTime += dt;
      this.slowTime = 0;
    }
    if (this.slowTime > 3 && this.pixelRatio <= min && this.state === 'playing' && !keepFx && this.lighting.degrade()) {
      // resolution can't go lower: take the shadows a step down instead
      this.slowTime = 0;
    } else if (this.slowTime > 3 && this.pixelRatio > min && this.resLock <= 0) {
      this.resCheck = { t: 3, fps: this.fpsSmoothed, ratio: this.pixelRatio };
      this.pixelRatio = Math.max(min, this.pixelRatio - 0.25);
      this.renderer.setPixelRatio(this.pixelRatio);
      this.slowTime = 0;
    } else if (this.fastTime > 4 && this.pixelRatio < max) {
      this.pixelRatio = Math.min(max, this.pixelRatio + 0.25);
      this.renderer.setPixelRatio(this.pixelRatio);
      this.fastTime = 0;
    }
  }
}
