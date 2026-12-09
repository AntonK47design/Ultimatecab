import { audioConfig as cfg } from '../config/audio';
import { AudioEngine } from './AudioEngine';

/**
 * Music from two recorded CC0 loops (see public/sfx/CREDITS.md): a laid-back guitar loop for
 * the menu and a groovy guitar-and-drums track while driving. They are streamed through audio
 * elements (a decoded minute of stereo would cost tens of MB on a phone) into the music bus.
 *
 * The game drives it as before: crossfade menu ↔ drive, a faster tempo in the last seconds
 * (pitch kept), a little lift at a high combo. Pausing the AudioEngine pauses the streams.
 */
export type MusicMode = 'off' | 'menu' | 'drive';
type Track = 'menu' | 'drive';

const BASE = `${import.meta.env.BASE_URL}sfx/`;

export class Music {
  private ae = AudioEngine.instance;
  private tracks = {} as Record<Track, { el: HTMLAudioElement; gain: GainNode }>;
  private built = false;
  private mode: MusicMode = 'off';
  private tense = false;
  private lead = false;
  /** district variant: tempo and a low-pass tint */
  private rate = 1;
  private tone!: BiquadFilterNode;
  private toneHz = 20000;

  constructor() {
    this.ae.onReady(() => this.build());
    this.ae.onPausedChange((p) => this.follow(p));
  }

  private build() {
    const ctx = this.ae.ctx!;
    this.tone = ctx.createBiquadFilter();
    this.tone.type = 'lowpass';
    this.tone.frequency.value = this.toneHz;
    this.tone.connect(this.ae.bus('music'));
    for (const name of ['menu', 'drive'] as Track[]) {
      const el = new Audio(`${BASE}music_${name}.mp3`);
      el.loop = true;
      el.preload = 'auto';
      (el as HTMLAudioElement & { preservesPitch?: boolean }).preservesPitch = true;
      const gain = ctx.createGain();
      gain.gain.value = 0;
      try {
        ctx.createMediaElementSource(el).connect(gain);
      } catch (e) {
        console.warn('music source failed', e);
        continue;
      }
      gain.connect(this.tone);
      this.tracks[name] = { el, gain };
    }
    this.built = true;
    this.apply();
    this.follow(this.ae.paused);
  }

  /** Streams stop while audio is paused (platform pause, ads, hidden tab, pause menu). */
  private follow(paused: boolean) {
    if (!this.built) return;
    for (const t of Object.values(this.tracks)) {
      if (paused) t.el.pause();
      else void t.el.play().catch(() => undefined);
    }
  }

  setMode(m: MusicMode) {
    if (m === this.mode) return;
    const wasDrive = this.mode === 'drive';
    this.mode = m;
    if (m === 'drive') {
      this.lead = false;
      this.tense = false;
      // a new round starts the driving track from the top
      if (!wasDrive && this.tracks.drive) this.tracks.drive.el.currentTime = 0;
    }
    this.apply();
  }

  /** District variant (M6): a slightly different tempo and colour of the same tracks. */
  setVariant(rate: number, tone: number) {
    this.rate = rate;
    this.toneHz = tone > 0 ? tone : 20000;
    this.apply();
  }

  /** last seconds of the round: faster */
  setTense(on: boolean) {
    if (on === this.tense) return;
    this.tense = on;
    this.apply();
  }

  /** high combo: a little louder */
  setLead(on: boolean) {
    if (on === this.lead) return;
    this.lead = on;
    this.apply();
  }

  private apply() {
    if (!this.built) return;
    const t = this.ae.now;
    const lv = cfg.musicLevels;
    const menu = this.mode === 'menu' ? lv.menu : 0;
    const drive = this.mode === 'drive' ? lv.drive * (this.lead ? 1.18 : 1) : 0;
    this.tracks.menu?.gain.gain.setTargetAtTime(menu, t, 0.5);
    this.tracks.drive?.gain.gain.setTargetAtTime(drive, t, this.mode === 'drive' ? 0.25 : 0.6);
    if (this.tracks.drive) this.tracks.drive.el.playbackRate = this.rate * (this.tense ? cfg.musicTenseRate : 1);
    if (this.tracks.menu) this.tracks.menu.el.playbackRate = this.rate;
    this.tone?.frequency.setTargetAtTime(this.toneHz, t, 0.4);
  }

  dispose() {
    for (const t of Object.values(this.tracks)) t.el.pause();
  }
}
