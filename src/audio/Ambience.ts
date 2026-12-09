import * as THREE from 'three';
import { audioConfig as cfg } from '../config/audio';
import { AudioEngine } from './AudioEngine';

export interface AmbienceSpots {
  /** parks and plazas (pigeons) */
  pigeons: THREE.Vector3[];
  /** building sites and scaffolds (jackhammer, clanks) */
  construction: THREE.Vector3[];
  /** the billboard crossing (busier traffic bed) */
  centre: THREE.Vector3;
}

/**
 * City ambience on its own bus, all synthesised:
 * a traffic bed that swells towards the busy centre, distant sirens now and then,
 * pigeons near parks and plazas, jackhammers and clanks near building sites and scaffolds.
 * Point sounds are spatial (panned relative to the camera).
 */
export class Ambience {
  private ae = AudioEngine.instance;
  private ctx: AudioContext | null = null;
  private bed!: GainNode;
  private sirenIn = 6;
  private pigeonIn = 2;
  private buildIn = 1;
  private jack: { panner: PannerNode; gain: GainNode; until: number } | null = null;

  constructor(private spots: AmbienceSpots) {
    this.ae.onReady(() => this.build());
  }

  private build() {
    const ctx = (this.ctx = this.ae.ctx!);
    // traffic bed: low rumble plus a band of tyre/engine hiss, slowly swelling
    this.bed = ctx.createGain();
    this.bed.gain.value = 0;
    this.bed.connect(this.ae.bus('ambience'));
    const rumble = this.ae.noiseSource();
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 220;
    const rg = ctx.createGain();
    rg.gain.value = 1.2;
    rumble.connect(lp).connect(rg).connect(this.bed);
    rumble.start();
    const hiss = this.ae.noiseSource();
    hiss.playbackRate.value = 0.83; // decorrelate from the rumble
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.value = 900;
    bp.Q.value = 0.5;
    const hg = ctx.createGain();
    hg.gain.value = 0.25;
    hiss.connect(bp).connect(hg).connect(this.bed);
    hiss.start();
    const lfo = ctx.createOscillator();
    lfo.frequency.value = 0.07;
    const lfoG = ctx.createGain();
    lfoG.gain.value = 0.12;
    lfo.connect(lfoG).connect(hg.gain);
    lfo.start();
  }

  /** New district: new spots for pigeons, building sites and the busy centre. */
  setSpots(spots: AmbienceSpots) {
    this.spots = spots;
  }

  update(dt: number, listener: THREE.Vector3) {
    const ctx = this.ctx;
    if (!ctx || ctx.state !== 'running') return;
    const t = ctx.currentTime;
    // busier towards the centre
    const dc = Math.hypot(listener.x - this.spots.centre.x, listener.z - this.spots.centre.z);
    const busy = 0.6 + 0.4 * Math.max(0, 1 - dc / 200);
    this.bed.gain.setTargetAtTime(cfg.ambienceTraffic * busy, t, 0.5);

    // distant sirens
    this.sirenIn -= dt;
    if (this.sirenIn <= 0) {
      const [a, b] = cfg.ambienceSirenEvery;
      this.sirenIn = a + Math.random() * (b - a);
      const ang = Math.random() * Math.PI * 2;
      const d = 90 + Math.random() * 70;
      this.siren(new THREE.Vector3(listener.x + Math.cos(ang) * d, 8, listener.z + Math.sin(ang) * d));
    }

    // pigeons
    this.pigeonIn -= dt;
    if (this.pigeonIn <= 0) {
      this.pigeonIn = 1.2 + Math.random() * 2.5;
      const spot = nearest(this.spots.pigeons, listener, cfg.ambiencePigeonDist);
      if (spot) {
        const p = new THREE.Vector3(spot.x + (Math.random() - 0.5) * 20, 0.5, spot.z + (Math.random() - 0.5) * 20);
        if (Math.random() < 0.8) this.coo(p);
        else this.flutter(p);
      }
    }

    // construction
    this.buildIn -= dt;
    if (this.jack && t > this.jack.until) {
      this.jack.gain.gain.setTargetAtTime(0, t, 0.03);
      const j = this.jack;
      setTimeout(() => j.panner.disconnect(), 300);
      this.jack = null;
    }
    if (this.buildIn <= 0) {
      this.buildIn = 0.8 + Math.random() * 2.2;
      const spot = nearest(this.spots.construction, listener, cfg.ambienceConstructionDist);
      if (spot) {
        const p = new THREE.Vector3(spot.x, 3 + Math.random() * 6, spot.z);
        if (!this.jack && Math.random() < 0.45) this.jackhammer(p, 0.8 + Math.random() * 2);
        else this.clank(p);
      }
    }
  }

  // ---------------------------------------------------------------- sounds
  private panner(at: THREE.Vector3, ref = 6) {
    const p = this.ae.createPanner('ambience');
    p.refDistance = ref;
    p.positionX.value = at.x;
    p.positionY.value = at.y;
    p.positionZ.value = at.z;
    return p;
  }

  /** Two-tone wail moving slowly, muffled by distance. */
  private siren(at: THREE.Vector3) {
    const ctx = this.ctx!;
    const t = ctx.currentTime;
    const dur = 4 + Math.random() * 3;
    const p = this.panner(at, 40);
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 1800;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.16, t + 1.2);
    g.gain.setValueAtTime(0.16, t + dur - 1.5);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    g.connect(lp).connect(p);
    const o = ctx.createOscillator();
    o.type = 'triangle';
    const wail = Math.random() < 0.5;
    const period = wail ? 1.6 : 0.5;
    for (let k = 0, tt = t; tt < t + dur; k++, tt += period / 2) {
      if (wail) o.frequency.linearRampToValueAtTime(k % 2 ? 620 : 1250, tt + period / 2);
      else o.frequency.setValueAtTime(k % 2 ? 700 : 960, tt);
    }
    o.connect(g);
    o.start(t);
    o.stop(t + dur + 0.1);
    o.onended = () => p.disconnect();
    // slow drift, as if driving past far away
    p.positionX.linearRampToValueAtTime(at.x + (Math.random() - 0.5) * 60, t + dur);
  }

  /** "Hoo-hrr-hoo": a low sine with a throaty wobble. */
  private coo(at: THREE.Vector3) {
    const ctx = this.ctx!;
    const t = ctx.currentTime;
    const p = this.panner(at, 3);
    const base = 330 + Math.random() * 60;
    const g = ctx.createGain();
    g.gain.value = 0;
    g.connect(p);
    const o = ctx.createOscillator();
    o.type = 'sine';
    o.frequency.value = base;
    const wob = ctx.createOscillator();
    wob.frequency.value = 28;
    const wg = ctx.createGain();
    wg.gain.value = 18;
    wob.connect(wg).connect(o.frequency);
    o.connect(g);
    const notes: [number, number, number][] = [
      [0, 0.22, 1],
      [0.28, 0.35, 0.9],
      [0.7, 0.25, 1.05],
    ];
    for (const [dt, len, f] of notes) {
      g.gain.setValueAtTime(0.0001, t + dt);
      g.gain.exponentialRampToValueAtTime(0.18, t + dt + 0.05);
      g.gain.exponentialRampToValueAtTime(0.0001, t + dt + len);
      o.frequency.setValueAtTime(base * f, t + dt);
      o.frequency.linearRampToValueAtTime(base * f * 0.92, t + dt + len);
    }
    o.start(t);
    wob.start(t);
    o.stop(t + 1.1);
    wob.stop(t + 1.1);
    o.onended = () => p.disconnect();
  }

  /** Wing flaps: a burst of soft noise claps. */
  private flutter(at: THREE.Vector3) {
    const ctx = this.ctx!;
    const t = ctx.currentTime;
    const p = this.panner(at, 4);
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.value = 1400;
    bp.connect(p);
    const n = 6 + Math.floor(Math.random() * 6);
    for (let k = 0; k < n; k++) {
      const tt = t + k * 0.07;
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, tt);
      g.gain.exponentialRampToValueAtTime(0.25, tt + 0.008);
      g.gain.exponentialRampToValueAtTime(0.0001, tt + 0.05);
      g.connect(bp);
      const s = this.ae.noiseSource(false);
      s.connect(g);
      s.start(tt, Math.random(), 0.06);
    }
    setTimeout(() => p.disconnect(), n * 70 + 300);
  }

  /** Jackhammer: rapid noisy pulses through a metallic band. */
  private jackhammer(at: THREE.Vector3, dur: number) {
    const ctx = this.ctx!;
    const t = ctx.currentTime;
    const p = this.panner(at, 8);
    const gain = ctx.createGain();
    gain.gain.value = 0.0001;
    gain.gain.setTargetAtTime(0.5, t, 0.02);
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.value = 1500;
    bp.Q.value = 1.2;
    const pulse = ctx.createGain();
    pulse.gain.value = 0.5; // square LFO ±0.5 on top: pulses between 0 and 1
    const lfo = ctx.createOscillator();
    lfo.type = 'square';
    lfo.frequency.value = 24 + Math.random() * 6;
    const lg = ctx.createGain();
    lg.gain.value = 0.5;
    lfo.connect(lg).connect(pulse.gain);
    const s = this.ae.noiseSource();
    s.connect(bp).connect(pulse).connect(gain).connect(p);
    s.start(t);
    lfo.start(t);
    s.stop(t + dur + 0.3);
    lfo.stop(t + dur + 0.3);
    this.jack = { panner: p, gain, until: t + dur };
  }

  /** Steel clank: inharmonic partials with a fast decay. */
  private clank(at: THREE.Vector3) {
    const ctx = this.ctx!;
    const t = ctx.currentTime;
    const p = this.panner(at, 6);
    const base = 420 + Math.random() * 300;
    for (const [mul, v, d] of [[1, 0.2, 0.5], [2.76, 0.12, 0.3], [5.4, 0.07, 0.18], [8.9, 0.04, 0.1]]) {
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(v, t + 0.002);
      g.gain.exponentialRampToValueAtTime(0.0001, t + d);
      g.connect(p);
      const o = ctx.createOscillator();
      o.frequency.value = base * mul;
      o.connect(g);
      o.start(t);
      o.stop(t + d + 0.05);
    }
    setTimeout(() => p.disconnect(), 800);
  }
}

function nearest(list: THREE.Vector3[], to: THREE.Vector3, max: number) {
  let best: THREE.Vector3 | null = null;
  let bd = max;
  for (const v of list) {
    const d = Math.hypot(v.x - to.x, v.z - to.z);
    if (d < bd) {
      bd = d;
      best = v;
    }
  }
  return best;
}
