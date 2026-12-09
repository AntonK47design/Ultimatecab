import { AudioEngine } from './AudioEngine';

/** Game-event sounds: cash register, combo blips, countdown ticks, UI clicks, jingles. */
export class GameSfx {
  private ae = AudioEngine.instance;

  private tone(at: number, freq: number, dur: number, level: number, type: OscillatorType = 'sine', glideTo?: number) {
    const ctx = this.ae.ctx!;
    const o = ctx.createOscillator();
    o.type = type;
    o.frequency.setValueAtTime(freq, at);
    if (glideTo) o.frequency.exponentialRampToValueAtTime(glideTo, at + dur);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0, at);
    g.gain.linearRampToValueAtTime(level, at + 0.006);
    g.gain.exponentialRampToValueAtTime(0.0008, at + dur);
    o.connect(g).connect(this.ae.bus('sfx'));
    o.start(at);
    o.stop(at + dur + 0.02);
  }

  private noise(at: number, dur: number, level: number, type: BiquadFilterType, freq: number) {
    const ctx = this.ae.ctx!;
    const n = this.ae.noiseSource(false);
    const f = ctx.createBiquadFilter();
    f.type = type;
    f.frequency.value = freq;
    const g = ctx.createGain();
    g.gain.setValueAtTime(level, at);
    g.gain.exponentialRampToValueAtTime(0.001, at + dur);
    n.connect(f).connect(g).connect(this.ae.bus('sfx'));
    n.start(at, Math.random(), dur + 0.05);
  }

  private get t() {
    return this.ae.ctx ? this.ae.ctx.currentTime + 0.01 : -1;
  }

  /** Ka-ching on payment. */
  cash() {
    const t = this.t;
    if (t < 0) return;
    this.noise(t, 0.05, 0.4, 'highpass', 3000); // drawer click
    this.tone(t + 0.02, 120, 0.08, 0.3, 'square');
    for (const [f, l] of [[1568, 0.22], [2093, 0.18], [3136, 0.08], [4186, 0.05]] as [number, number][]) this.tone(t + 0.08, f, 0.8, l, 'sine');
    for (let i = 0; i < 5; i++) this.tone(t + 0.12 + i * 0.045, 2600 + Math.random() * 1200, 0.06, 0.06, 'triangle');
  }

  /** Rising blip per combo level. */
  combo(level: number) {
    const t = this.t;
    if (t < 0) return;
    const base = 523 * Math.pow(2, Math.min(level - 1, 14) / 12 * 1.5);
    this.tone(t, base, 0.12, 0.2, 'triangle');
    this.tone(t + 0.06, base * 1.5, 0.16, 0.16, 'triangle');
  }

  /** Small sparkle for a stunt tip. */
  tip() {
    const t = this.t;
    if (t < 0) return;
    this.tone(t, 1318, 0.12, 0.12, 'sine');
    this.tone(t + 0.05, 1760, 0.18, 0.1, 'sine');
  }

  tick(urgent: boolean) {
    const t = this.t;
    if (t < 0) return;
    this.tone(t, urgent ? 1500 : 1100, 0.05, 0.22, 'square');
    this.noise(t, 0.02, 0.15, 'bandpass', 3000);
  }

  pickup() {
    const t = this.t;
    if (t < 0) return;
    this.tone(t, 659, 0.12, 0.18, 'triangle');
    this.tone(t + 0.09, 988, 0.2, 0.18, 'triangle');
  }

  timeBonus() {
    const t = this.t;
    if (t < 0) return;
    for (let i = 0; i < 3; i++) this.tone(t + i * 0.06, 880 * Math.pow(1.26, i), 0.14, 0.12, 'triangle');
  }

  cakeSplat() {
    const t = this.t;
    if (t < 0) return;
    this.noise(t, 0.25, 0.5, 'lowpass', 700);
    this.tone(t, 300, 0.2, 0.15, 'sine', 90);
  }

  late() {
    const t = this.t;
    if (t < 0) return;
    this.tone(t, 330, 0.35, 0.15, 'sawtooth', 160);
  }

  click() {
    const t = this.t;
    if (t < 0) return;
    this.tone(t, 900, 0.05, 0.15, 'triangle');
  }

  roundEnd() {
    const t = this.t;
    if (t < 0) return;
    [784, 659, 523, 392].forEach((f, i) => this.tone(t + i * 0.14, f, 0.3, 0.18, 'triangle'));
  }

  record() {
    const t = this.t;
    if (t < 0) return;
    [523, 659, 784, 1047, 1319].forEach((f, i) => this.tone(t + i * 0.09, f, 0.35, 0.16, 'triangle'));
  }

  /** Two-tone car horn from a traffic car, placed in the world. */
  honk(at: { x: number; y: number; z: number }) {
    const t = this.t;
    if (t < 0) return;
    const ctx = this.ae.ctx!;
    const pan = this.ae.createPanner('sfx');
    pan.positionX.value = at.x;
    pan.positionY.value = at.y;
    pan.positionZ.value = at.z;
    const f = ctx.createBiquadFilter();
    f.type = 'lowpass';
    f.frequency.value = 1800;
    const g = ctx.createGain();
    const dur = 0.28 + Math.random() * 0.25;
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(0.16, t + 0.02);
    g.gain.setValueAtTime(0.16, t + dur);
    g.gain.linearRampToValueAtTime(0, t + dur + 0.05);
    f.connect(g).connect(pan);
    const base = 330 + Math.random() * 90;
    for (const mul of [1, 1.26]) {
      const o = ctx.createOscillator();
      o.type = 'sawtooth';
      o.frequency.value = base * mul;
      o.connect(f);
      o.start(t);
      o.stop(t + dur + 0.08);
    }
    setTimeout(() => pan.disconnect(), (dur + 0.3) * 1000);
  }
}
