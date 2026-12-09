import { audioConfig as cfg } from '../config/audio';
import { vehicleConfig } from '../config/vehicle';
import type { ImpactMaterial, Surface } from '../world/physics';
import { AudioEngine } from './AudioEngine';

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

function makeShaper(ctx: AudioContext, amount: number) {
  const s = ctx.createWaveShaper();
  const n = 1024;
  const curve = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const x = (i / (n - 1)) * 2 - 1;
    curve[i] = Math.tanh(x * amount) / Math.tanh(amount);
  }
  s.curve = curve;
  s.oversample = '2x';
  return s;
}

/**
 * All taxi sounds: engine + gearbox, backfire, tyres, rolling noise per surface,
 * wall scraping, suspension thumps/squeaks, material impacts and the horn.
 */
export class VehicleAudio {
  private ae = AudioEngine.instance;
  private built = false;

  // engine
  private oscA!: OscillatorNode;
  private oscB!: OscillatorNode;
  private oscSub!: OscillatorNode;
  private chugLfo!: OscillatorNode;
  private chugDepth!: GainNode;
  private engNoiseBp!: BiquadFilterNode;
  private engLp!: BiquadFilterNode;
  private engGain!: GainNode;
  // tyres
  private tireBp!: BiquadFilterNode;
  private squealA!: OscillatorNode;
  private squealB!: OscillatorNode;
  private tireGain!: GainNode;
  // rolling
  private rollLp!: BiquadFilterNode;
  private rollPeak!: BiquadFilterNode;
  private rollAm!: GainNode;
  private rollLfo!: OscillatorNode;
  private rollDepth!: GainNode;
  private rollGain!: GainNode;
  // scrape
  private scrapeBp!: BiquadFilterNode;
  private scrapeOsc!: OscillatorNode;
  private scrapeGain!: GainNode;
  // horn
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

    // ---------------- engine ----------------
    this.engGain = ctx.createGain();
    this.engGain.gain.value = 0;
    this.engLp = ctx.createBiquadFilter();
    this.engLp.type = 'lowpass';
    this.engLp.Q.value = 2.5;
    const shaper = makeShaper(ctx, 2.2);
    const chugAmp = ctx.createGain();
    chugAmp.gain.value = 0.75;
    this.chugLfo = ctx.createOscillator();
    this.chugLfo.type = 'sine';
    this.chugDepth = ctx.createGain();
    this.chugDepth.gain.value = 0.25;
    this.chugLfo.connect(this.chugDepth).connect(chugAmp.gain);

    const mix = ctx.createGain();
    const add = (node: AudioNode, level: number) => {
      const g = ctx.createGain();
      g.gain.value = level;
      node.connect(g).connect(mix);
    };
    this.oscA = ctx.createOscillator();
    this.oscA.type = 'sawtooth';
    this.oscB = ctx.createOscillator();
    this.oscB.type = 'sawtooth';
    this.oscSub = ctx.createOscillator();
    this.oscSub.type = 'square';
    add(this.oscA, 0.45);
    add(this.oscB, 0.3);
    add(this.oscSub, 0.35);
    const engNoise = this.ae.noiseSource();
    this.engNoiseBp = ctx.createBiquadFilter();
    this.engNoiseBp.type = 'bandpass';
    this.engNoiseBp.Q.value = 1.8;
    engNoise.connect(this.engNoiseBp);
    add(this.engNoiseBp, 0.5);
    mix.connect(shaper).connect(chugAmp).connect(this.engLp).connect(this.engGain).connect(out);
    [this.oscA, this.oscB, this.oscSub, this.chugLfo, engNoise].forEach((n) => n.start());

    // ---------------- tyres ----------------
    this.tireGain = ctx.createGain();
    this.tireGain.gain.value = 0;
    const tireNoise = this.ae.noiseSource();
    this.tireBp = ctx.createBiquadFilter();
    this.tireBp.type = 'bandpass';
    this.tireBp.Q.value = 5;
    const tireNoiseGain = ctx.createGain();
    tireNoiseGain.gain.value = 0.9;
    tireNoise.connect(this.tireBp).connect(tireNoiseGain).connect(this.tireGain);
    this.squealA = ctx.createOscillator();
    this.squealA.type = 'triangle';
    this.squealB = ctx.createOscillator();
    this.squealB.type = 'triangle';
    const vib = ctx.createOscillator();
    vib.frequency.value = 9;
    const vibDepth = ctx.createGain();
    vibDepth.gain.value = 22;
    vib.connect(vibDepth);
    vibDepth.connect(this.squealA.frequency);
    vibDepth.connect(this.squealB.frequency);
    const squealGain = ctx.createGain();
    squealGain.gain.value = 0.18;
    this.squealA.connect(squealGain);
    this.squealB.connect(squealGain);
    squealGain.connect(this.tireGain);
    this.tireGain.connect(out);
    [tireNoise, this.squealA, this.squealB, vib].forEach((n) => n.start());

    // ---------------- rolling noise ----------------
    const rollNoise = this.ae.noiseSource();
    this.rollLp = ctx.createBiquadFilter();
    this.rollLp.type = 'lowpass';
    this.rollPeak = ctx.createBiquadFilter();
    this.rollPeak.type = 'peaking';
    this.rollPeak.frequency.value = 340;
    this.rollPeak.Q.value = 6;
    this.rollAm = ctx.createGain();
    this.rollAm.gain.value = 1;
    this.rollLfo = ctx.createOscillator();
    this.rollLfo.type = 'square';
    this.rollDepth = ctx.createGain();
    this.rollDepth.gain.value = 0;
    this.rollLfo.connect(this.rollDepth).connect(this.rollAm.gain);
    this.rollGain = ctx.createGain();
    this.rollGain.gain.value = 0;
    rollNoise.connect(this.rollLp).connect(this.rollPeak).connect(this.rollAm).connect(this.rollGain).connect(out);
    rollNoise.start();
    this.rollLfo.start();

    // ---------------- scrape ----------------
    const scrapeNoise = this.ae.noiseSource();
    this.scrapeBp = ctx.createBiquadFilter();
    this.scrapeBp.type = 'bandpass';
    this.scrapeBp.Q.value = 2.5;
    this.scrapeOsc = ctx.createOscillator();
    this.scrapeOsc.type = 'sawtooth';
    const scrapeOscGain = ctx.createGain();
    scrapeOscGain.gain.value = 0.25;
    this.scrapeGain = ctx.createGain();
    this.scrapeGain.gain.value = 0;
    scrapeNoise.connect(this.scrapeBp).connect(this.scrapeGain);
    this.scrapeOsc.connect(scrapeOscGain).connect(this.scrapeBp);
    this.scrapeGain.connect(out);
    scrapeNoise.start();
    this.scrapeOsc.start();

    // ---------------- horn: two-tone ----------------
    this.hornGain = ctx.createGain();
    this.hornGain.gain.value = 0;
    const hornBp = ctx.createBiquadFilter();
    hornBp.type = 'bandpass';
    hornBp.frequency.value = 1100;
    hornBp.Q.value = 0.7;
    const hornShaper = makeShaper(ctx, 3);
    for (const f of cfg.hornFreqs) {
      const o = ctx.createOscillator();
      o.type = 'sawtooth';
      o.frequency.value = f;
      o.connect(hornShaper);
      o.start();
    }
    hornShaper.connect(hornBp).connect(this.hornGain).connect(this.ae.bus('sfx'));

    this.built = true;
  }

  update(p: VehicleAudioParams) {
    if (!this.built) return;
    const ctx = this.ae.ctx!;
    const t = ctx.currentTime;
    const tc = 0.03;

    // ---------- engine ----------
    const rpmN = clamp((p.rpm - vehicleConfig.idleRpm) / (vehicleConfig.redlineRpm - vehicleConfig.idleRpm), 0, 1);
    const f = (p.rpm / 60) * cfg.engineCylinderFires;
    this.oscA.frequency.setTargetAtTime(f, t, tc);
    this.oscB.frequency.setTargetAtTime(f * 1.006, t, tc);
    this.oscSub.frequency.setTargetAtTime(f * 0.5, t, tc);
    this.chugLfo.frequency.setTargetAtTime(f * 0.25, t, tc);
    this.chugDepth.gain.setTargetAtTime(0.3 * (1 - rpmN) + 0.05, t, 0.1);
    this.engNoiseBp.frequency.setTargetAtTime(f * 3, t, tc);
    this.engLp.frequency.setTargetAtTime(320 + rpmN * 1500 + p.load * 2600, t, 0.05);
    this.engGain.gain.setTargetAtTime(cfg.engineVolume * (0.4 + 0.35 * p.load + 0.25 * rpmN), t, 0.05);

    // backfire when lifting off at high revs
    if (this.prevThrottle > 0.5 && p.throttle === 0 && rpmN > cfg.backfireRpmFraction && Math.random() < cfg.backfireChance) {
      const pops = 1 + Math.floor(Math.random() * 3);
      for (let i = 0; i < pops; i++) this.backfire(t + rand(0.03, 0.12) + i * rand(0.06, 0.14));
    }
    this.prevThrottle = p.throttle;

    // ---------- tyres ----------
    const slip = p.grounded ? p.tireSlip : 0;
    const sq = Math.pow(slip, 0.8) * cfg.tireVolume * (p.drifting ? 1.15 : 1);
    this.tireGain.gain.setTargetAtTime(sq, t, 0.04);
    const pitch = 620 + p.speed * 9;
    this.squealA.frequency.setTargetAtTime(pitch, t, 0.05);
    this.squealB.frequency.setTargetAtTime(pitch * 1.49, t, 0.05);
    this.tireBp.frequency.setTargetAtTime(1300 + p.speed * 30, t, 0.05);

    // ---------- rolling ----------
    const sp = clamp(p.speed / vehicleConfig.maxSpeed, 0, 1);
    let lp = 160 + p.speed * 14;
    let level = sp;
    let depth = 0;
    let rate = 10;
    let peak = 0;
    switch (p.surface) {
      case 'cobble':
        lp = 380 + p.speed * 22;
        level *= 1.3;
        depth = 0.55;
        rate = 2 + p.speed * 1.6;
        break;
      case 'grass':
        lp = 700 + p.speed * 25;
        level *= 0.8;
        depth = 0.15;
        rate = 13;
        break;
      case 'metal':
        lp = 260 + p.speed * 30;
        level *= 1.2;
        depth = 0.35;
        rate = 1 + p.speed * 0.9;
        peak = 14;
        break;
    }
    if (!p.grounded) level = 0;
    this.rollLp.frequency.setTargetAtTime(lp, t, 0.05);
    this.rollPeak.gain.setTargetAtTime(peak, t, 0.1);
    this.rollDepth.gain.setTargetAtTime(depth, t, 0.1);
    this.rollLfo.frequency.setTargetAtTime(rate, t, 0.1);
    this.rollGain.gain.setTargetAtTime(level * cfg.rollVolume, t, 0.06);

    // ---------- scrape ----------
    const s = clamp(p.scrape, 0, 1);
    this.scrapeGain.gain.setTargetAtTime(s * cfg.scrapeVolume, t, s > 0 ? 0.02 : 0.08);
    this.scrapeBp.frequency.setTargetAtTime(rand(1800, 3800), t, 0.01);
    this.scrapeOsc.frequency.setTargetAtTime(rand(90, 180) + p.speed * 4, t, 0.01);

    // ---------- horn ----------
    this.hornGain.gain.setTargetAtTime(p.horn ? cfg.hornVolume : 0, t, p.horn ? 0.008 : 0.03);
  }

  // ===================== one-shots =====================

  private backfire(at: number) {
    const ctx = this.ae.ctx!;
    const out = this.ae.bus('vehicle');
    const n = this.ae.noiseSource(false);
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.value = rand(500, 900);
    bp.Q.value = 0.8;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0, at);
    g.gain.linearRampToValueAtTime(0.9, at + 0.004);
    g.gain.exponentialRampToValueAtTime(0.001, at + 0.09);
    n.connect(bp).connect(g).connect(out);
    n.start(at, Math.random() * 1.5, 0.12);
    this.thump(at, rand(80, 110), 0.5, 0.12);
  }

  private thump(at: number, freq: number, level: number, dur: number, bus: 'vehicle' | 'sfx' = 'vehicle') {
    const ctx = this.ae.ctx!;
    const o = ctx.createOscillator();
    o.type = 'sine';
    o.frequency.setValueAtTime(freq, at);
    o.frequency.exponentialRampToValueAtTime(freq * 0.5, at + dur);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0, at);
    g.gain.linearRampToValueAtTime(level, at + 0.005);
    g.gain.exponentialRampToValueAtTime(0.001, at + dur);
    o.connect(g).connect(this.ae.bus(bus));
    o.start(at);
    o.stop(at + dur + 0.02);
  }

  private noiseBurst(at: number, type: BiquadFilterType, freq: number, q: number, level: number, dur: number, bus: 'vehicle' | 'sfx' = 'sfx') {
    const ctx = this.ae.ctx!;
    const n = this.ae.noiseSource(false);
    const f = ctx.createBiquadFilter();
    f.type = type;
    f.frequency.value = freq;
    f.Q.value = q;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0, at);
    g.gain.linearRampToValueAtTime(level, at + 0.003);
    g.gain.exponentialRampToValueAtTime(0.001, at + dur);
    n.connect(f).connect(g).connect(this.ae.bus(bus));
    n.start(at, Math.random() * 1.5, dur + 0.05);
  }

  /** Small gear-change clunk. */
  shift(up: boolean) {
    if (!this.built) return;
    const t = this.ae.now;
    this.thump(t, up ? 150 : 120, 0.18, 0.06);
    this.noiseBurst(t, 'highpass', 2500, 0.7, 0.05, 0.03, 'vehicle');
  }

  /** Landing / pothole: dull thud plus spring squeak. intensity 0..1 */
  suspension(intensity: number) {
    if (!this.built) return;
    const t = this.ae.now;
    if (t - this.lastBump < 0.08) return;
    this.lastBump = t;
    const i = clamp(intensity, 0, 1);
    const v = cfg.suspensionVolume;
    this.thump(t, rand(55, 75), (0.35 + 0.6 * i) * v, 0.18 + 0.15 * i);
    this.noiseBurst(t, 'lowpass', 350, 0.8, (0.2 + 0.5 * i) * v, 0.1 + 0.08 * i, 'vehicle');
    // spring squeaks: 1–3 short chirps
    const squeaks = i > 0.3 ? 1 + Math.floor(Math.random() * 3) : Math.random() < 0.5 ? 1 : 0;
    for (let k = 0; k < squeaks; k++) {
      const at = t + 0.06 + k * rand(0.09, 0.16);
      const ctx = this.ae.ctx!;
      const o = ctx.createOscillator();
      o.type = 'triangle';
      const f0 = rand(850, 1150);
      o.frequency.setValueAtTime(f0, at);
      o.frequency.linearRampToValueAtTime(f0 * rand(1.2, 1.45), at + 0.07);
      const g = ctx.createGain();
      g.gain.setValueAtTime(0, at);
      g.gain.linearRampToValueAtTime(0.06 * v * (0.5 + i), at + 0.015);
      g.gain.exponentialRampToValueAtTime(0.001, at + 0.09);
      o.connect(g).connect(this.ae.bus('vehicle'));
      o.start(at);
      o.stop(at + 0.12);
    }
  }

  /**
   * Material impact via cheap modal synthesis: a noise transient plus a handful of
   * randomly tuned decaying partials – never identical twice. intensity 0..1.
   */
  impact(material: ImpactMaterial, intensity: number) {
    if (!this.built) return;
    const t = this.ae.now;
    if (t - this.lastImpact < cfg.impactCooldown && intensity < 0.6) return;
    this.lastImpact = t;
    const i = clamp(intensity, 0.05, 1);
    const vol = cfg.impactVolume * (0.25 + 0.75 * i);

    // the taxi itself is sheet metal: always a car-body layer
    this.modal(t, MODES.carbody, vol * (material === 'rubber' || material === 'plastic' ? 0.45 : 0.8), i);
    this.thump(t, rand(60, 90), vol * 0.6 * i + 0.1, 0.15 + i * 0.15, 'sfx');
    if (material !== 'concrete') this.modal(t + 0.004, MODES[material], vol, i);
    else this.noiseBurst(t, 'lowpass', 900, 0.7, vol * 0.7, 0.12 + i * 0.1);

    if (material === 'glass') {
      // shards tinkling after the hit
      const shards = 3 + Math.floor(i * 6);
      for (let k = 0; k < shards; k++) {
        this.noiseBurst(t + rand(0.03, 0.35), 'highpass', rand(4000, 7000), 4, vol * rand(0.1, 0.3), rand(0.02, 0.06));
      }
    }
    if (i > 0.5) this.ae.duck(['music'], 0.4, 0.35);
  }

  private modal(at: number, spec: ModeSpec, level: number, intensity: number) {
    const ctx = this.ae.ctx!;
    // heavier hits sound slightly lower
    const pitch = 1.08 - intensity * 0.15;
    const sum = ctx.createGain();
    sum.gain.value = level;
    sum.connect(this.ae.bus('sfx'));
    const decay = spec.decay * rand(0.8, 1.2);
    for (const [lo, hi] of spec.modes) {
      const o = ctx.createOscillator();
      o.type = 'sine';
      o.frequency.value = rand(lo, hi) * pitch;
      const g = ctx.createGain();
      const a = rand(0.08, 0.22);
      g.gain.setValueAtTime(0, at);
      g.gain.linearRampToValueAtTime(a, at + 0.002);
      g.gain.exponentialRampToValueAtTime(0.0005, at + decay * rand(0.6, 1.3));
      o.connect(g).connect(sum);
      o.start(at);
      o.stop(at + decay * 1.4 + 0.05);
    }
    // transient
    const n = this.ae.noiseSource(false);
    const f = ctx.createBiquadFilter();
    f.type = 'bandpass';
    f.frequency.value = spec.noiseFreq * rand(0.8, 1.25);
    f.Q.value = 0.9;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0, at);
    g.gain.linearRampToValueAtTime(0.7, at + 0.002);
    g.gain.exponentialRampToValueAtTime(0.001, at + spec.noiseDur);
    n.connect(f).connect(g).connect(sum);
    n.start(at, Math.random() * 1.5, spec.noiseDur + 0.05);
  }
}

interface ModeSpec {
  modes: [number, number][];
  decay: number;
  noiseFreq: number;
  noiseDur: number;
}

const MODES: Record<ImpactMaterial | 'carbody', ModeSpec> = {
  carbody: { modes: [[160, 230], [390, 520], [850, 1200], [1700, 2300]], decay: 0.22, noiseFreq: 2200, noiseDur: 0.07 },
  metal: { modes: [[300, 420], [780, 980], [1500, 1900], [2900, 3500]], decay: 0.45, noiseFreq: 3000, noiseDur: 0.05 },
  glass: { modes: [[1800, 2400], [3100, 4200], [5200, 6600]], decay: 0.3, noiseFreq: 5000, noiseDur: 0.04 },
  wood: { modes: [[140, 220], [360, 520], [780, 1000]], decay: 0.09, noiseFreq: 900, noiseDur: 0.05 },
  plastic: { modes: [[280, 420], [650, 900]], decay: 0.07, noiseFreq: 1600, noiseDur: 0.04 },
  hydrant: { modes: [[85, 125], [300, 380], [610, 760], [1450, 1800]], decay: 0.7, noiseFreq: 1200, noiseDur: 0.05 },
  concrete: { modes: [[70, 110]], decay: 0.1, noiseFreq: 700, noiseDur: 0.1 },
  rubber: { modes: [[180, 260]], decay: 0.05, noiseFreq: 600, noiseDur: 0.05 },
};
