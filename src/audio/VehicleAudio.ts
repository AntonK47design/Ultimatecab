import { audioConfig as cfg } from '../config/audio';
import { vehicleConfig } from '../config/vehicle';
import type { ImpactMaterial, Surface } from '../world/physics';
import { AudioEngine } from './AudioEngine';
import { samples } from './Samples';

const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));
const rand = (a: number, b: number) => a + Math.random() * (b - a);

/** Per-frame parameters from the physics – sounds are driven, never just "played". */
export interface VehicleAudioParams {
  rpm: number;
  throttle: number;
  load: number; // 0..1, engine load (throttle × not shifting)
  speed: number; // m/s
  tireSlip: number; // 0..1
  drifting: boolean;
  grounded: boolean;
  surface: Surface;
  scrape: number; // 0..1 wall contact intensity
  horn: boolean;
}

type EngineSample = 'eng_cab' | 'eng_london' | 'eng_vespa';

/**
 * All taxi sounds from CC0 recordings (public/sfx/CREDITS.md): an engine loop pitched by rpm
 * and opened up by load, tyre squeal, road and gravel rolling noise, wall scraping, the horn,
 * backfires, suspension thumps and impacts. Loops run all the time; their gains follow physics.
 */
export class VehicleAudio {
  private ae = AudioEngine.instance;
  private built = false;

  private engSample: EngineSample = 'eng_cab';
  private engRise = 1.6;
  private engSrc: AudioBufferSourceNode | null = null;
  private engLp!: BiquadFilterNode;
  private engGain!: GainNode;
  private tireSrc: AudioBufferSourceNode | null = null;
  private tireGain!: GainNode;
  private roadSrc: AudioBufferSourceNode | null = null;
  private roadLp!: BiquadFilterNode;
  private roadGain!: GainNode;
  private gravelSrc: AudioBufferSourceNode | null = null;
  private gravelGain!: GainNode;
  private scrapeSrc: AudioBufferSourceNode | null = null;
  private scrapeGain!: GainNode;
  private hornGain!: GainNode;

  private prevThrottle = 0;
  private lastImpact = 0;
  private lastBump = 0;

  constructor() {
    this.ae.onReady(() => this.build());
  }

  private build() {
    const ctx = this.ae.ctx!;
    const out = this.ae.bus('vehicle');
    const gain = (to: AudioNode) => {
      const g = ctx.createGain();
      g.gain.value = 0;
      g.connect(to);
      return g;
    };

    this.engGain = gain(out);
    this.engLp = ctx.createBiquadFilter();
    this.engLp.type = 'lowpass';
    this.engLp.Q.value = 0.9;
    this.engLp.connect(this.engGain);
    this.startEngine();

    this.tireGain = gain(out);
    samples.whenLoaded('squeal', () => (this.tireSrc = samples.loop('squeal', this.tireGain)));

    this.roadGain = gain(out);
    this.roadLp = ctx.createBiquadFilter();
    this.roadLp.type = 'lowpass';
    this.roadLp.connect(this.roadGain);
    samples.whenLoaded('road', () => (this.roadSrc = samples.loop('road', this.roadLp)));
    this.gravelGain = gain(out);
    samples.whenLoaded('gravel', () => (this.gravelSrc = samples.loop('gravel', this.gravelGain)));

    this.scrapeGain = gain(out);
    samples.whenLoaded('scrape', () => (this.scrapeSrc = samples.loop('scrape', this.scrapeGain)));

    this.hornGain = gain(this.ae.bus('sfx'));
    samples.whenLoaded('horn', () => samples.loop('horn', this.hornGain));

    this.built = true;
  }

  /** Vehicle chosen in the garage: its own engine recording. */
  setEngine(sample: EngineSample, rise: number) {
    this.engRise = rise;
    if (sample === this.engSample && this.engSrc) return;
    this.engSample = sample;
    if (this.built) this.startEngine();
  }

  private startEngine() {
    const want = this.engSample;
    samples.whenLoaded(want, () => {
      if (want !== this.engSample) return;
      const old = this.engSrc;
      this.engSrc = samples.loop(want, this.engLp);
      if (old) {
        try {
          old.stop();
        } catch {
          // already stopped
        }
        old.disconnect();
      }
    });
  }

  update(p: VehicleAudioParams) {
    if (!this.built) return;
    const t = this.ae.now;
    const tc = 0.03;

    // ---------- engine: pitch by rpm, brighter and louder under load ----------
    const rpmN = clamp((p.rpm - vehicleConfig.idleRpm) / (vehicleConfig.redlineRpm - vehicleConfig.idleRpm), 0, 1);
    this.engSrc?.playbackRate.setTargetAtTime(Math.max(0.85, 1 + rpmN * this.engRise), t, tc);
    this.engLp.frequency.setTargetAtTime(700 + rpmN * 2600 + p.load * 4000, t, 0.05);
    this.engGain.gain.setTargetAtTime(cfg.engineVolume * (0.45 + 0.35 * p.load + 0.2 * rpmN), t, 0.05);

    // backfire when lifting off at high revs
    if (this.prevThrottle > 0.5 && p.throttle === 0 && rpmN > cfg.backfireRpmFraction && Math.random() < cfg.backfireChance) {
      const pops = 1 + Math.floor(Math.random() * 2);
      for (let i = 0; i < pops; i++) samples.play('backfire', { bus: 'vehicle', gain: 0.55, rate: rand(0.9, 1.25), at: t + rand(0.03, 0.1) + i * rand(0.12, 0.2) });
    }
    this.prevThrottle = p.throttle;

    // ---------- tyres ----------
    const slip = p.grounded ? p.tireSlip : 0;
    this.tireGain.gain.setTargetAtTime(Math.pow(slip, 0.8) * cfg.tireVolume * (p.drifting ? 1.15 : 1), t, 0.04);
    this.tireSrc?.playbackRate.setTargetAtTime(0.9 + Math.min(p.speed, 30) * 0.006, t, 0.1);

    // ---------- rolling: road hum, gravel on rough ground ----------
    const sp = clamp(p.speed / vehicleConfig.maxSpeed, 0, 1);
    const rough = p.surface === 'cobble' || p.surface === 'grass' || p.surface === 'gravel';
    let road = sp * (p.surface === 'metal' ? 1.2 : rough ? 0.5 : 1);
    let gravel = rough ? sp * (p.surface === 'cobble' ? 1.1 : p.surface === 'gravel' ? 1.3 : 0.8) : 0;
    if (!p.grounded) road = gravel = 0;
    this.roadLp.frequency.setTargetAtTime(400 + p.speed * 60, t, 0.05);
    this.roadSrc?.playbackRate.setTargetAtTime(0.7 + sp * 0.6, t, 0.1);
    this.roadGain.gain.setTargetAtTime(road * cfg.rollVolume * 1.6, t, 0.06);
    this.gravelSrc?.playbackRate.setTargetAtTime(0.8 + sp * 0.5, t, 0.1);
    this.gravelGain.gain.setTargetAtTime(gravel * cfg.rollVolume * 1.4, t, 0.06);

    // ---------- scrape ----------
    const s = clamp(p.scrape, 0, 1);
    this.scrapeGain.gain.setTargetAtTime(s * cfg.scrapeVolume, t, s > 0 ? 0.02 : 0.08);
    this.scrapeSrc?.playbackRate.setTargetAtTime(0.85 + Math.min(p.speed, 25) * 0.012, t, 0.05);

    // ---------- horn ----------
    this.hornGain.gain.setTargetAtTime(p.horn ? cfg.hornVolume : 0, t, p.horn ? 0.008 : 0.03);
  }

  // ===================== one-shots =====================

  /** Small gear-change clunk. */
  shift(up: boolean) {
    if (!this.built) return;
    samples.play('thud', { bus: 'vehicle', gain: 0.12, rate: up ? 1.7 : 1.5 });
  }

  /** Landing / pothole: dull thud. intensity 0..1 */
  suspension(intensity: number) {
    if (!this.built) return;
    const t = this.ae.now;
    if (t - this.lastBump < 0.08) return;
    this.lastBump = t;
    const i = clamp(intensity, 0, 1);
    const v = cfg.suspensionVolume;
    samples.play('bump', { bus: 'vehicle', gain: (0.3 + 0.6 * i) * v, rate: rand(0.85, 1.1) });
    if (i > 0.5) samples.play('thud', { bus: 'vehicle', gain: 0.4 * i * v, rate: rand(0.7, 0.85) });
  }

  /** Impact by material, from recordings; heavier hits sound lower and bigger. intensity 0..1. */
  impact(material: ImpactMaterial, intensity: number) {
    if (!this.built) return;
    const t = this.ae.now;
    if (t - this.lastImpact < cfg.impactCooldown && intensity < 0.6) return;
    this.lastImpact = t;
    const i = clamp(intensity, 0.05, 1);
    const vol = cfg.impactVolume * (0.25 + 0.75 * i);
    const low = 1.12 - i * 0.25;

    // the taxi itself is sheet metal: a crash for big hits, a clank for small ones
    if (i > 0.55) samples.play('crash', { gain: vol * 0.8, rate: rand(0.9, 1.08), duration: 0.6 + i * 1.4 });
    else samples.play('clank', { gain: vol * (material === 'rubber' || material === 'plastic' ? 0.4 : 0.75), rate: low * rand(0.9, 1.1) });
    samples.play('thud', { gain: vol * 0.7, rate: low * rand(0.8, 1) });

    switch (material) {
      case 'glass':
        samples.play('glass', { gain: vol * 0.8, rate: rand(0.9, 1.15) });
        break;
      case 'metal':
        samples.play('clank', { gain: vol * 0.6, rate: rand(0.75, 0.95), at: t + 0.01 });
        break;
      case 'hydrant':
        samples.play('clank', { gain: vol * 0.7, rate: rand(0.55, 0.7), at: t + 0.01 });
        break;
      case 'wood':
        samples.play('thud', { gain: vol * 0.5, rate: rand(1.2, 1.4), at: t + 0.005 });
        break;
      case 'concrete':
        samples.play('bump', { gain: vol * 0.6, rate: rand(0.7, 0.85) });
        break;
      default:
        break;
    }
    if (i > 0.5) this.ae.duck(['music'], 0.4, 0.35);
  }
}
