import { AudioEngine } from './AudioEngine';

export type VoiceLine = 'hail' | 'destination' | 'whee' | 'scream' | 'scold' | 'cheer' | 'ohno' | 'hurry' | 'thanks' | 'snore';

/** Vowel formants (F1, F2) for the gibberish syllables. */
const VOWELS: [number, number][] = [
  [730, 1090], // a
  [530, 1840], // e
  [270, 2290], // i
  [570, 840], // o
  [300, 870], // u
];

const rand = (a: number, b: number) => a + Math.random() * (b - a);

/**
 * Gibberish passenger voices instead of real speech: syllables made of a
 * sawtooth "glottis" through two formant band-passes, a consonant noise tick
 * and a pitch contour per line. Each passenger has its own base pitch.
 */
export class Voices {
  private ae = AudioEngine.instance;
  private busyUntil = 0;

  say(line: VoiceLine, pitch: number) {
    const ctx = this.ae.ctx;
    if (!ctx) return;
    const now = ctx.currentTime;
    // don't stack lines on top of each other (except screams)
    if (now < this.busyUntil && line !== 'scream') return;
    let t = now + 0.02;
    const syl = (dur: number, p0: number, p1: number, vowel: number, level = 1, consonant = true) => {
      this.syllable(t, dur, p0, p1, VOWELS[vowel % VOWELS.length], level, consonant);
      t += dur * rand(0.92, 1.08);
    };
    const v = () => Math.floor(Math.random() * 5);
    switch (line) {
      case 'hail':
        syl(0.12, pitch, pitch * 1.1, 1);
        syl(0.22, pitch * 1.25, pitch * 1.45, 0, 1, false);
        break;
      case 'destination':
        for (let i = 0; i < 4; i++) syl(rand(0.09, 0.14), pitch * rand(0.95, 1.15), pitch * rand(0.95, 1.15), v());
        syl(0.2, pitch * 1.15, pitch * 0.9, v());
        break;
      case 'whee':
        syl(0.1, pitch, pitch * 1.2, 4);
        syl(0.45, pitch * 1.3, pitch * 2.0, 4, 1.1, false);
        break;
      case 'scream':
        this.scream(t, pitch);
        t += 0.6;
        break;
      case 'scold':
        for (let i = 0; i < 5; i++) syl(rand(0.07, 0.1), pitch * 0.85 * rand(0.95, 1.05), pitch * 0.8, v(), 1.1);
        syl(0.18, pitch * 0.95, pitch * 0.7, 3, 1.2);
        break;
      case 'cheer':
        syl(0.12, pitch * 1.1, pitch * 1.25, 2);
        syl(0.12, pitch * 1.25, pitch * 1.4, 2);
        syl(0.4, pitch * 1.5, pitch * 1.9, 0, 1.2, false);
        break;
      case 'ohno':
        syl(0.18, pitch * 1.2, pitch * 1.05, 3);
        syl(0.32, pitch * 1.05, pitch * 0.75, 3, 1, false);
        break;
      case 'hurry':
        for (let i = 0; i < 3; i++) syl(0.08, pitch * 1.2, pitch * 1.3, 0);
        break;
      case 'snore':
        // slow low in-breath and a rattly out-breath
        syl(0.5, pitch * 0.55, pitch * 0.6, 3, 0.45, false);
        syl(0.7, pitch * 0.5, pitch * 0.42, 0, 0.55, false);
        break;
      case 'thanks':
        syl(0.12, pitch, pitch * 1.1, 1);
        syl(0.22, pitch * 1.1, pitch * 0.95, 4);
        break;
    }
    this.busyUntil = t;
    this.ae.duck(['music'], 0.45, t - now + 0.2);
  }

  private syllable(at: number, dur: number, p0: number, p1: number, [f1, f2]: [number, number], level: number, consonant: boolean) {
    const ctx = this.ae.ctx!;
    const out = this.ae.bus('voice');
    const o = ctx.createOscillator();
    o.type = 'sawtooth';
    o.frequency.setValueAtTime(p0, at);
    o.frequency.linearRampToValueAtTime(p1, at + dur);
    const vib = ctx.createOscillator();
    vib.frequency.value = 6;
    const vibG = ctx.createGain();
    vibG.gain.value = p0 * 0.02;
    vib.connect(vibG).connect(o.frequency);
    const sum = ctx.createGain();
    for (const [f, q, lv] of [[f1, 6, 1], [f2, 9, 0.6]]) {
      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.value = f * rand(0.92, 1.08);
      bp.Q.value = q;
      const g = ctx.createGain();
      g.gain.value = lv;
      o.connect(bp).connect(g).connect(sum);
    }
    const env = ctx.createGain();
    env.gain.setValueAtTime(0, at);
    env.gain.linearRampToValueAtTime(0.9 * level, at + 0.015);
    env.gain.setValueAtTime(0.9 * level, at + dur * 0.7);
    env.gain.exponentialRampToValueAtTime(0.001, at + dur);
    sum.connect(env).connect(out);
    o.start(at);
    vib.start(at);
    o.stop(at + dur + 0.02);
    vib.stop(at + dur + 0.02);
    if (consonant) {
      const n = this.ae.noiseSource(false);
      const hp = ctx.createBiquadFilter();
      hp.type = 'highpass';
      hp.frequency.value = rand(2500, 5000);
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.25 * level, at);
      g.gain.exponentialRampToValueAtTime(0.001, at + 0.03);
      n.connect(hp).connect(g).connect(out);
      n.start(at, Math.random(), 0.05);
    }
  }

  private scream(at: number, pitch: number) {
    const ctx = this.ae.ctx!;
    const out = this.ae.bus('voice');
    const o = ctx.createOscillator();
    o.type = 'sawtooth';
    const p = pitch * 2.6;
    o.frequency.setValueAtTime(p, at);
    o.frequency.linearRampToValueAtTime(p * 1.25, at + 0.15);
    o.frequency.linearRampToValueAtTime(p * 0.9, at + 0.55);
    const vib = ctx.createOscillator();
    vib.frequency.value = 11;
    const vg = ctx.createGain();
    vg.gain.value = p * 0.05;
    vib.connect(vg).connect(o.frequency);
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.value = 1500;
    bp.Q.value = 2;
    const env = ctx.createGain();
    env.gain.setValueAtTime(0, at);
    env.gain.linearRampToValueAtTime(0.7, at + 0.03);
    env.gain.setValueAtTime(0.7, at + 0.4);
    env.gain.exponentialRampToValueAtTime(0.001, at + 0.6);
    o.connect(bp).connect(env).connect(out);
    o.start(at);
    vib.start(at);
    o.stop(at + 0.65);
    vib.stop(at + 0.65);
  }
}
