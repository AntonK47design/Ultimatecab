import { usesPageVisibility } from '../platform/device';
import * as THREE from 'three';
import { audioConfig as cfg } from '../config/audio';
import { Save } from '../game/Save';

export type BusName = 'vehicle' | 'sfx' | 'voice' | 'music' | 'ambience';

interface AudioSettings {
  music: number;
  sfx: number;
  /** player's mute button */
  muted: boolean;
}

/**
 * Central audio singleton: one AudioContext, five buses (vehicle, sfx, voice, music, ambience)
 * into a compressed master. Vehicle/sfx/voice/ambience share the "effects" volume slider.
 * Starts only after the first user gesture (browser autoplay rules).
 */
export class AudioEngine {
  private static _instance: AudioEngine | null = null;
  static get instance() {
    return (this._instance ??= new AudioEngine());
  }

  ctx: AudioContext | null = null;
  private master!: GainNode;
  private fxGroup!: GainNode;
  private buses = {} as Record<BusName, GainNode>;
  private duckGains = {} as Record<BusName, GainNode>;
  private noise: AudioBuffer | null = null;
  private unlockCallbacks: (() => void)[] = [];
  private pauseReasons = new Set<string>();

  settings: AudioSettings = loadSettings();

  private constructor() {
    const unlock = () => this.unlock();
    window.addEventListener('pointerdown', unlock, { capture: true });
    window.addEventListener('keydown', unlock, { capture: true });
    window.addEventListener('touchend', unlock, { capture: true });
    if (usesPageVisibility())
      document.addEventListener('visibilitychange', () => {
        this.setPaused('hidden', document.hidden);
      });
  }

  get ready() {
    return !!this.ctx && this.ctx.state !== 'closed';
  }

  /** Register code that builds sound graphs once the context exists. */
  onReady(cb: () => void) {
    if (this.ctx) cb();
    else this.unlockCallbacks.push(cb);
  }

  private unlock() {
    if (!this.ctx) {
      const Ctor = window.AudioContext ?? (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!Ctor) return;
      this.ctx = new Ctor({ latencyHint: 'interactive' });
      this.build();
      const cbs = this.unlockCallbacks;
      this.unlockCallbacks = [];
      cbs.forEach((cb) => cb());
    }
    if (this.ctx.state === 'suspended' && this.pauseReasons.size === 0) void this.ctx.resume();
  }

  private build() {
    const ctx = this.ctx!;
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -14;
    comp.knee.value = 8;
    comp.ratio.value = 4;
    comp.attack.value = 0.004;
    comp.release.value = 0.2;
    this.master = ctx.createGain();
    this.master.gain.value = this.settings.muted ? 0 : cfg.masterVolume;
    this.master.connect(comp).connect(ctx.destination);

    this.fxGroup = ctx.createGain();
    this.fxGroup.gain.value = this.settings.sfx;
    this.fxGroup.connect(this.master);

    const levels: Record<BusName, number> = {
      vehicle: cfg.busVehicle,
      sfx: cfg.busSfx,
      voice: cfg.busVoice,
      music: cfg.busMusic,
      ambience: cfg.busAmbience,
    };
    (Object.keys(levels) as BusName[]).forEach((name) => {
      const duck = ctx.createGain();
      const bus = ctx.createGain();
      bus.gain.value = name === 'music' ? levels[name] * this.settings.music : levels[name];
      bus.connect(duck);
      duck.connect(name === 'music' ? this.master : this.fxGroup);
      this.buses[name] = bus;
      this.duckGains[name] = duck;
    });

    // 2 s of white noise shared by all noise-based sounds
    const len = ctx.sampleRate * 2;
    this.noise = ctx.createBuffer(1, len, ctx.sampleRate);
    const d = this.noise.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
  }

  bus(name: BusName): GainNode {
    return this.buses[name];
  }

  get now() {
    return this.ctx?.currentTime ?? 0;
  }

  /** Looping white-noise source (caller starts/stops). */
  noiseSource(loop = true): AudioBufferSourceNode {
    const src = this.ctx!.createBufferSource();
    src.buffer = this.noise;
    src.loop = loop;
    return src;
  }

  /** Spatial panner for world objects (relative to the camera listener). */
  createPanner(bus: BusName = 'sfx'): PannerNode {
    const p = this.ctx!.createPanner();
    p.panningModel = 'equalpower';
    p.distanceModel = 'inverse';
    p.refDistance = 6;
    p.rolloffFactor = 1.2;
    p.connect(this.bus(bus));
    return p;
  }

  updateListener(camera: THREE.Camera) {
    const ctx = this.ctx;
    if (!ctx) return;
    const l = ctx.listener;
    const p = camera.position;
    const f = new THREE.Vector3(0, 0, -1).applyQuaternion(camera.quaternion);
    const u = new THREE.Vector3(0, 1, 0).applyQuaternion(camera.quaternion);
    if (l.positionX) {
      const t = ctx.currentTime;
      l.positionX.setTargetAtTime(p.x, t, 0.02);
      l.positionY.setTargetAtTime(p.y, t, 0.02);
      l.positionZ.setTargetAtTime(p.z, t, 0.02);
      l.forwardX.setTargetAtTime(f.x, t, 0.02);
      l.forwardY.setTargetAtTime(f.y, t, 0.02);
      l.forwardZ.setTargetAtTime(f.z, t, 0.02);
      l.upX.setTargetAtTime(u.x, t, 0.02);
      l.upY.setTargetAtTime(u.y, t, 0.02);
      l.upZ.setTargetAtTime(u.z, t, 0.02);
    } else {
      // Safari < 14.1 fallback
      (l as unknown as { setPosition(x: number, y: number, z: number): void }).setPosition(p.x, p.y, p.z);
    }
  }

  /** Briefly lower buses (e.g. music + ambience when a passenger speaks or a big crash happens). */
  duck(buses: BusName[], amount: number, duration: number) {
    const ctx = this.ctx;
    if (!ctx) return;
    const t = ctx.currentTime;
    for (const b of buses) {
      const g = this.duckGains[b].gain;
      g.cancelScheduledValues(t);
      g.setTargetAtTime(1 - amount, t, 0.03);
      g.setTargetAtTime(1, t + duration, 0.25);
    }
  }

  /** Volume sliders change live; `persist()` saves once the slider is released. */
  setMusicVolume(v: number) {
    this.settings.music = v;
    if (this.ctx) this.buses.music.gain.setTargetAtTime(cfg.busMusic * v, this.ctx.currentTime, 0.05);
  }

  persist() {
    saveSettings(this.settings);
  }

  get muted() {
    return this.settings.muted;
  }

  /** The player's mute button (saved). */
  setMuted(m: boolean) {
    this.settings.muted = m;
    if (this.ctx) this.master.gain.setTargetAtTime(m ? 0 : cfg.masterVolume, this.ctx.currentTime, 0.03);
    saveSettings(this.settings);
  }

  setSfxVolume(v: number) {
    this.settings.sfx = v;
    if (this.ctx) this.fxGroup.gain.setTargetAtTime(v, this.ctx.currentTime, 0.05);
  }

  /**
   * Pause audio for a reason (tab hidden, game paused, ad playing, platform mute).
   * Audio resumes only once every reason is cleared.
   */
  setPaused(reason: string, paused: boolean) {
    if (paused) this.pauseReasons.add(reason);
    else this.pauseReasons.delete(reason);
    if (!this.ctx) return;
    if (this.pauseReasons.size > 0) void this.ctx.suspend();
    else void this.ctx.resume();
  }
}

function loadSettings(): AudioSettings {
  const def = { music: cfg.defaultMusicVolume, sfx: cfg.defaultSfxVolume, muted: false };
  const s = Save.get<Partial<AudioSettings>>('audio');
  if (s && typeof s.music === 'number' && typeof s.sfx === 'number') return { ...def, ...s };
  return def;
}

function saveSettings(s: AudioSettings) {
  Save.write({ audio: { ...s } });
}
