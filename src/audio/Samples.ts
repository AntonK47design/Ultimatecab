import meta from './sampleMeta.json';
import { AudioEngine, type BusName } from './AudioEngine';

/**
 * Recorded sounds (CC0, see public/sfx/CREDITS.md). Files are fetched after the first frame,
 * so they never hold up loading, and decoded once the AudioContext exists (first tap or key).
 * Loops carry PAD seconds of wrap-around audio on both ends: they play from PAD to PAD + body,
 * which keeps them seamless whatever padding the mp3 decoder adds.
 */
export type SampleName = keyof typeof meta;
type Meta = { dur?: number; loop?: boolean; pad?: number; body?: number };
const info = meta as Record<SampleName, Meta>;

const BASE = `${import.meta.env.BASE_URL}sfx/`;

/** Load order: what is heard first comes first. Music streams separately (Music.ts). */
const ORDER: SampleName[] = [
  'click', 'eng_cab', 'road', 'squeal', 'horn', 'door', 'cash', 'coin', 'bell', 'tick', 'whoosh',
  'v_hey', 'v_yo', 'v_letsgo', 'v_thisway', 'v_alright', 'v_nice', 'v_whoooo', 'v_wedidit',
  'v_nooo', 'v_ugh', 'v_dang', 'v_letsmove', 'v_scream', 'v_snore',
  'thud', 'bump', 'clank', 'crash', 'glass', 'scrape', 'gravel', 'backfire', 'honk1', 'honk2',
  'splat', 'wrong', 'whistle', 'tada', 'eng_london', 'eng_vespa',
  'amb_street', 'amb_square', 'siren', 'coo', 'wings', 'jackhammer', 'gulls', 'shiphorn', 'amb_birds',
].filter((n) => !(n as string).startsWith('music')) as SampleName[];

export interface PlayOptions {
  bus?: BusName;
  /** node to connect to instead of a bus (e.g. a panner) */
  dest?: AudioNode;
  gain?: number;
  rate?: number;
  at?: number;
  offset?: number;
  duration?: number;
}

class SampleBank {
  private ae = AudioEngine.instance;
  private buffers = new Map<SampleName, AudioBuffer>();
  private waiting = new Map<SampleName, ((b: AudioBuffer) => void)[]>();
  private started = false;

  /** Start fetching every sample (once). Decoding waits for the AudioContext. */
  preload() {
    if (this.started) return;
    this.started = true;
    const fetches = new Map<SampleName, Promise<ArrayBuffer | null>>();
    // a few at a time, in order
    let i = 0;
    const next = (): Promise<void> => {
      const name = ORDER[i++];
      if (!name) return Promise.resolve();
      const p = fetch(BASE + name + '.mp3')
        .then((r) => (r.ok ? r.arrayBuffer() : null))
        .catch(() => null);
      fetches.set(name, p);
      this.ae.onReady(() => void p.then((data) => data && this.decode(name, data)));
      return p.then(next);
    };
    for (let k = 0; k < 4; k++) void next();
  }

  private async decode(name: SampleName, data: ArrayBuffer) {
    const ctx = this.ae.ctx!;
    try {
      const buf = await new Promise<AudioBuffer>((res, rej) => {
        const r = ctx.decodeAudioData(data, res, rej);
        if (r && typeof r.then === 'function') r.then(res, rej);
      });
      this.buffers.set(name, buf);
      const cbs = this.waiting.get(name) ?? [];
      this.waiting.delete(name);
      cbs.forEach((cb) => cb(buf));
    } catch (e) {
      console.warn('decode failed', name, e);
    }
  }

  get(name: SampleName) {
    return this.buffers.get(name) ?? null;
  }

  /** Runs now if loaded, otherwise once the sample is decoded. */
  whenLoaded(name: SampleName, cb: (b: AudioBuffer) => void) {
    const b = this.buffers.get(name);
    if (b) cb(b);
    else this.waiting.set(name, [...(this.waiting.get(name) ?? []), cb]);
  }

  /** One-shot. Returns the source (or null when the sample isn't there yet). */
  play(name: SampleName, o: PlayOptions = {}) {
    const ctx = this.ae.ctx;
    const buf = this.buffers.get(name);
    if (!ctx || !buf) return null;
    const src = ctx.createBufferSource();
    src.buffer = buf;
    src.playbackRate.value = o.rate ?? 1;
    const g = ctx.createGain();
    g.gain.value = o.gain ?? 1;
    src.connect(g).connect(o.dest ?? this.ae.bus(o.bus ?? 'sfx'));
    const at = o.at ?? ctx.currentTime;
    if (o.duration !== undefined) {
      // short fade at the cut so it doesn't click
      g.gain.setValueAtTime(o.gain ?? 1, at + Math.max(0, o.duration - 0.05));
      g.gain.linearRampToValueAtTime(0, at + o.duration);
      src.start(at, o.offset ?? 0, o.duration);
    } else src.start(at, o.offset ?? 0);
    src.onended = () => g.disconnect();
    return src;
  }

  /** Endless loop into `dest`, starting at a random point of the loop. */
  loop(name: SampleName, dest: AudioNode, rate = 1) {
    const ctx = this.ae.ctx;
    const buf = this.buffers.get(name);
    if (!ctx || !buf) return null;
    const m = info[name];
    const src = ctx.createBufferSource();
    src.buffer = buf;
    src.loop = true;
    const pad = m.pad ?? 0;
    const body = m.body ?? buf.duration;
    src.loopStart = pad;
    src.loopEnd = pad + body;
    src.playbackRate.value = rate;
    src.connect(dest);
    src.start(ctx.currentTime, pad + Math.random() * body);
    return src;
  }

  duration(name: SampleName) {
    return this.buffers.get(name)?.duration ?? info[name].dur ?? 0;
  }
}

export const samples = new SampleBank();

/** A random one of several samples. */
export function pick<T>(list: readonly T[]): T {
  return list[Math.floor(Math.random() * list.length)];
}
