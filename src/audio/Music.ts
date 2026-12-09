import { audioConfig as cfg } from '../config/audio';
import { AudioEngine } from './AudioEngine';

/**
 * Procedural surf / garage-rock band on the music bus: drums, bass, distorted rhythm guitar,
 * tremolo-picked lead guitar, a clean arpeggio guitar for the menu, and extra percussion.
 * Everything is synthesised (no audio files). The composition is original.
 *
 * Layers follow the game: calm arpeggio in the menu, full band while driving, extra percussion
 * and a faster tempo in the last seconds, lead guitar at a high combo. Changes always wait for
 * the next bar line, with a short drum fill when the band comes in.
 */
export type MusicMode = 'off' | 'menu' | 'drive';
type Layer = 'drums' | 'bass' | 'rhythm' | 'lead' | 'arp' | 'perc';

const STEPS = 16; // 16th notes per bar
const BARS = 8;

/** chord per bar: root (MIDI, bass octave) and minor/major third */
const CHORDS: { root: number; minor: boolean }[] = [
  { root: 40, minor: true }, // Em
  { root: 40, minor: true }, // Em
  { root: 36, minor: false }, // C
  { root: 38, minor: false }, // D
  { root: 40, minor: true }, // Em
  { root: 40, minor: true }, // Em
  { root: 45, minor: true }, // Am
  { root: 35, minor: false }, // B
];

/** lead melody per bar: [step, MIDI note, length in steps] – tremolo picked */
const LEAD: [number, number, number][][] = [
  [[0, 71, 4], [4, 67, 2], [6, 76, 6], [12, 74, 4]],
  [[0, 71, 6], [6, 69, 2], [8, 67, 4], [12, 66, 4]],
  [[0, 64, 4], [4, 67, 4], [8, 72, 8]],
  [[0, 74, 4], [4, 72, 2], [6, 69, 2], [8, 66, 8]],
  [[0, 76, 4], [4, 71, 2], [6, 76, 2], [8, 79, 8]],
  [[0, 78, 4], [4, 76, 4], [8, 74, 4], [12, 71, 4]],
  [[0, 72, 4], [4, 69, 4], [8, 76, 4], [12, 72, 4]],
  [[0, 75, 4], [4, 78, 4], [8, 71, 8]],
];

/** driving bass: offsets from the root on the 8th notes */
const BASS_DRIVE = [0, 0, 12, 0, 0, 7, 12, 10];

const midiHz = (m: number) => 440 * Math.pow(2, (m - 69) / 12);

export class Music {
  private ae = AudioEngine.instance;
  private ctx: AudioContext | null = null;
  private out!: GainNode;
  private layers = {} as Record<Layer, GainNode>;
  private rhythmIn!: GainNode;
  private leadIn!: GainNode;
  private spring!: GainNode; // send into the fake spring reverb
  private shaperHard!: WaveShaperNode;
  private vibrato!: GainNode;

  private mode: MusicMode = 'off';
  private tense = false;
  private lead = false;
  private active = new Set<Layer>();
  private wantFill = false;

  private step = 0;
  private bar = 0;
  private nextTime = 0;
  private bpm = cfg.musicBpm;
  private timer = 0;

  constructor() {
    this.ae.onReady(() => this.build());
  }

  setMode(m: MusicMode) {
    if (m === this.mode) return;
    if (m === 'drive' && this.mode !== 'drive') this.wantFill = true;
    this.mode = m;
    if (m === 'drive') {
      this.lead = false;
      this.tense = false;
    }
  }

  /** last seconds of the round */
  setTense(on: boolean) {
    this.tense = on;
  }

  /** high combo */
  setLead(on: boolean) {
    this.lead = on;
  }

  // ---------------------------------------------------------------- graph
  private build() {
    const ctx = (this.ctx = this.ae.ctx!);
    this.out = ctx.createGain();
    this.out.connect(this.ae.bus('music'));

    for (const name of ['drums', 'bass', 'rhythm', 'lead', 'arp', 'perc'] as Layer[]) {
      const g = ctx.createGain();
      g.gain.value = 0;
      g.connect(this.out);
      this.layers[name] = g;
    }

    // fake spring reverb: short feedback delay with a dark filter
    const delay = ctx.createDelay(0.5);
    delay.delayTime.value = 0.095;
    const fb = ctx.createGain();
    fb.gain.value = 0.42;
    const damp = ctx.createBiquadFilter();
    damp.type = 'lowpass';
    damp.frequency.value = 2600;
    this.spring = ctx.createGain();
    this.spring.gain.value = 0.5;
    this.spring.connect(delay).connect(damp).connect(fb).connect(delay);
    const wet = ctx.createGain();
    wet.gain.value = 0.55;
    damp.connect(wet).connect(this.out);

    // rhythm guitar: notes → hard clip → cabinet filter
    this.shaperHard = ctx.createWaveShaper();
    this.shaperHard.curve = distortion(28);
    this.shaperHard.oversample = '2x';
    this.rhythmIn = ctx.createGain();
    const cab = ctx.createBiquadFilter();
    cab.type = 'lowpass';
    cab.frequency.value = 2800;
    const body = ctx.createBiquadFilter();
    body.type = 'peaking';
    body.frequency.value = 180;
    body.gain.value = -6;
    this.rhythmIn.connect(this.shaperHard).connect(body).connect(cab).connect(this.layers.rhythm);

    // lead guitar: softer clip, brighter, into the spring
    const shaperSoft = ctx.createWaveShaper();
    shaperSoft.curve = distortion(9);
    this.leadIn = ctx.createGain();
    const leadCab = ctx.createBiquadFilter();
    leadCab.type = 'lowpass';
    leadCab.frequency.value = 3600;
    this.leadIn.connect(shaperSoft).connect(leadCab);
    leadCab.connect(this.layers.lead);
    const send = ctx.createGain();
    send.gain.value = 0.6;
    leadCab.connect(send).connect(this.spring);
    // shared vibrato LFO (cents)
    const lfo = ctx.createOscillator();
    lfo.frequency.value = 5.6;
    this.vibrato = ctx.createGain();
    this.vibrato.gain.value = 14;
    lfo.connect(this.vibrato);
    lfo.start();

    this.nextTime = ctx.currentTime + 0.1;
    this.timer = window.setInterval(() => this.schedule(), 25);
  }

  dispose() {
    clearInterval(this.timer);
  }

  // ---------------------------------------------------------------- sequencer
  private schedule() {
    const ctx = this.ctx;
    if (!ctx || ctx.state !== 'running') return;
    if (this.nextTime < ctx.currentTime - 0.05) this.nextTime = ctx.currentTime + 0.05; // resumed after a pause
    while (this.nextTime < ctx.currentTime + 0.12) {
      if (this.step === 0) this.barStart(this.nextTime);
      this.playStep(this.nextTime);
      this.nextTime += 60 / this.bpm / 4;
      this.step++;
      if (this.step === STEPS) {
        this.step = 0;
        this.bar = (this.bar + 1) % BARS;
      }
    }
  }

  /** Layer changes and tempo only on the bar line. */
  private barStart(t: number) {
    const want = new Set<Layer>();
    if (this.mode === 'menu') want.add('arp').add('bass').add('drums');
    if (this.mode === 'drive') {
      want.add('drums').add('bass').add('rhythm');
      if (this.tense) want.add('perc');
      if (this.lead) want.add('lead');
    }
    this.bpm = this.mode === 'drive' && this.tense ? cfg.musicTenseBpm : cfg.musicBpm;
    for (const name of Object.keys(this.layers) as Layer[]) {
      const on = want.has(name);
      const g = this.layers[name].gain;
      g.cancelScheduledValues(t);
      g.setTargetAtTime(on ? cfg.musicLevels[name] ?? 0.5 : 0, t, on ? 0.01 : 0.08);
    }
    this.active = want;
    // the band comes in on bar 1 of the progression
    if (this.wantFill && this.mode === 'drive') {
      this.bar = 0;
      this.wantFill = false;
    }
  }

  private playStep(t: number) {
    const s = this.step;
    const chord = CHORDS[this.bar];
    const a = this.active;
    const menu = this.mode === 'menu';
    const tense = this.tense && this.mode === 'drive';
    const fillBar = this.bar === BARS - 1;

    // ---- drums
    if (a.has('drums')) {
      if (menu) {
        if (s % 2 === 0) this.hat(t, 0.12, s % 4 === 2);
        if (s === 0 || s === 10) this.kick(t, 0.5);
      } else {
        const kicks = tense ? [0, 4, 8, 12] : [0, 6, 8];
        if (kicks.includes(s)) this.kick(t, 1);
        if (s === 4 || s === 12) this.snare(t, 1);
        if (fillBar && s >= 13) this.snare(t, 0.45 + (s - 13) * 0.2);
        if (tense || s % 2 === 0) this.hat(t, s % 4 === 0 ? 0.35 : 0.22, s === 14);
        if (s === 0 && this.bar === 0) this.crash(t);
      }
    }
    // ---- extra percussion (last seconds)
    if (a.has('perc')) {
      if (s % 2 === 1) this.tambourine(t);
      if (fillBar && s >= 8 && s % 2 === 0) this.tom(t, 110 - (s - 8) * 7);
      if (s === 4 || s === 12) this.clap(t);
    }
    // ---- bass
    if (a.has('bass')) {
      if (menu) {
        if (s === 0) this.bassNote(t, chord.root, 0.9, 0.7);
        if (s === 8) this.bassNote(t, chord.root + 7, 0.9, 0.55);
      } else if (s % 2 === 0) {
        this.bassNote(t, chord.root + BASS_DRIVE[s / 2], 0.16, s % 4 === 0 ? 1 : 0.8);
      }
    }
    // ---- rhythm guitar: palm-muted 8ths, open accents
    if (a.has('rhythm')) {
      const accent = s === 0 || s === 6 || s === 10;
      if (accent) this.powerChord(t, chord.root + 12, 0.32, 1);
      else if (s % 2 === 0 || tense) this.powerChord(t, chord.root + 12, 0.07, 0.55);
    }
    // ---- clean arpeggio (menu)
    if (a.has('arp') && s % 2 === 0) {
      const third = chord.minor ? 3 : 4;
      const pat = [0, 7, 12, 12 + third, 19, 12 + third, 12, 7];
      this.pluck(t, chord.root + 24 + pat[s / 2], 0.5);
    }
    // ---- lead guitar: tremolo picking on every 16th while a note is held
    if (a.has('lead')) {
      for (const [st, note, len] of LEAD[this.bar]) {
        if (s >= st && s < st + len) this.leadPick(t, note, s === st ? 1 : 0.6);
      }
    }
  }

  // ---------------------------------------------------------------- instruments
  private env(t: number, peak: number, decay: number, dest: AudioNode, attack = 0.003) {
    const g = this.ctx!.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(peak, t + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t + attack + decay);
    g.connect(dest);
    return g;
  }

  private osc(type: OscillatorType, freq: number, t: number, dur: number, dest: AudioNode, detune = 0) {
    const o = this.ctx!.createOscillator();
    o.type = type;
    o.frequency.value = freq;
    o.detune.value = detune;
    o.connect(dest);
    o.start(t);
    o.stop(t + dur + 0.05);
    return o;
  }

  private noise(t: number, dur: number, dest: AudioNode) {
    const n = this.ae.noiseSource(false);
    n.connect(dest);
    n.start(t, Math.random() * 1.5, dur + 0.05);
  }

  private filter(type: BiquadFilterType, freq: number, dest: AudioNode, q = 0.7) {
    const f = this.ctx!.createBiquadFilter();
    f.type = type;
    f.frequency.value = freq;
    f.Q.value = q;
    f.connect(dest);
    return f;
  }

  private kick(t: number, v: number) {
    const g = this.env(t, 0.9 * v, 0.28, this.layers.drums, 0.002);
    const o = this.osc('sine', 150, t, 0.3, g);
    o.frequency.setValueAtTime(150, t);
    o.frequency.exponentialRampToValueAtTime(42, t + 0.12);
  }

  private snare(t: number, v: number) {
    const g = this.env(t, 0.55 * v, 0.16, this.layers.drums, 0.001);
    this.noise(t, 0.2, this.filter('bandpass', 1900, g, 0.6));
    const b = this.env(t, 0.35 * v, 0.07, this.layers.drums, 0.001);
    this.osc('triangle', 185, t, 0.1, b);
  }

  private hat(t: number, v: number, open: boolean) {
    const g = this.env(t, v, open ? 0.14 : 0.035, this.layers.drums, 0.001);
    this.noise(t, open ? 0.18 : 0.06, this.filter('highpass', 7500, g));
  }

  private crash(t: number) {
    const g = this.env(t, 0.3, 1.1, this.layers.drums, 0.002);
    this.noise(t, 1.2, this.filter('highpass', 4500, g));
  }

  private tambourine(t: number) {
    const g = this.env(t, 0.3, 0.06, this.layers.perc, 0.002);
    this.noise(t, 0.08, this.filter('bandpass', 9500, g, 1.5));
  }

  private clap(t: number) {
    for (let k = 0; k < 3; k++) {
      const g = this.env(t + k * 0.011, 0.3, 0.05, this.layers.perc, 0.001);
      this.noise(t + k * 0.011, 0.07, this.filter('bandpass', 1300, g, 1.2));
    }
  }

  private tom(t: number, f: number) {
    const g = this.env(t, 0.6, 0.22, this.layers.perc, 0.002);
    const o = this.osc('sine', f, t, 0.25, g);
    o.frequency.exponentialRampToValueAtTime(f * 0.65, t + 0.2);
  }

  private bassNote(t: number, midi: number, len: number, v: number) {
    const lp = this.filter('lowpass', 520, this.layers.bass, 2);
    lp.frequency.setValueAtTime(1100, t);
    lp.frequency.exponentialRampToValueAtTime(380, t + len);
    const g = this.env(t, 0.45 * v, len, lp, 0.004);
    const f = midiHz(midi);
    this.osc('sawtooth', f, t, len, g);
    this.osc('square', f, t, len, g, -8);
  }

  private powerChord(t: number, midi: number, len: number, v: number) {
    const g = this.env(t, 0.22 * v, len, this.rhythmIn, 0.003);
    for (const [iv, det] of [[0, -6], [7, 5], [12, 3]]) this.osc('sawtooth', midiHz(midi + iv), t, len, g, det);
  }

  private pluck(t: number, midi: number, v: number) {
    const g = this.env(t, 0.22 * v, 0.55, this.layers.arp, 0.002);
    const lp = this.filter('lowpass', 2400, g);
    this.osc('triangle', midiHz(midi), t, 0.6, lp);
    this.osc('square', midiHz(midi), t, 0.25, this.env(t, 0.03 * v, 0.2, lp));
    const send = this.ctx!.createGain();
    send.gain.value = 0.5;
    g.connect(send).connect(this.spring);
  }

  private leadPick(t: number, midi: number, v: number) {
    const len = 60 / this.bpm / 4;
    const g = this.env(t, 0.2 * v, len * 0.9, this.leadIn, 0.002);
    const f = midiHz(midi);
    const a = this.osc('sawtooth', f, t, len, g);
    const b = this.osc('square', f, t, len, g, 7);
    this.vibrato.connect(a.detune);
    this.vibrato.connect(b.detune);
    a.onended = () => this.vibrato.disconnect(a.detune);
    b.onended = () => this.vibrato.disconnect(b.detune);
  }
}

function distortion(k: number) {
  const n = 1024;
  const curve = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const x = (i / (n - 1)) * 2 - 1;
    curve[i] = ((1 + k) * x) / (1 + k * Math.abs(x));
  }
  return curve;
}
