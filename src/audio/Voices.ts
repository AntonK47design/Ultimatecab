import { AudioEngine } from './AudioEngine';
import { pick, samples, type SampleName } from './Samples';
import { audioConfig as ac } from '../config/audio';

export type VoiceLine = 'hail' | 'destination' | 'whee' | 'scream' | 'scold' | 'cheer' | 'ohno' | 'hurry' | 'thanks' | 'snore';

/** Recorded lines per situation (one voice actor, CC0); a random one is picked. */
const LINES: Record<VoiceLine, SampleName[]> = {
  hail: ['v_hey', 'v_yo'],
  destination: ['v_letsgo', 'v_thisway'],
  whee: ['v_whoooo'],
  scream: ['v_scream'],
  scold: ['v_ugh', 'v_dang'],
  cheer: ['v_wedidit', 'v_whoooo'],
  ohno: ['v_nooo'],
  hurry: ['v_letsmove'],
  thanks: ['v_nice', 'v_alright'],
  snore: ['v_snore'],
};

/** Passenger voices: each passenger has its own pitch, so the same actor sounds like different people. */
export class Voices {
  private ae = AudioEngine.instance;
  private busyUntil = 0;

  say(line: VoiceLine, pitch: number) {
    const ctx = this.ae.ctx;
    if (!ctx) return;
    const now = ctx.currentTime;
    // don't stack lines on top of each other (except screams)
    if (now < this.busyUntil && line !== 'scream') return;
    const name = pick(LINES[line]);
    // voice pitch 95..320 Hz → playback rate around the actor's own voice
    const rate = Math.min(1.32, Math.max(0.8, Math.sqrt(pitch / 150)));
    const src = samples.play(name, { bus: 'voice', gain: line === 'snore' ? 0.45 : line === 'scream' ? ac.screamVolume : ac.voiceVolume, rate });
    if (!src) return;
    const dur = samples.duration(name) / rate;
    if (line === 'scream') return; // short and quiet: no ducking
    this.busyUntil = now + dur;
    this.ae.duck(['music'], 0.45, dur + 0.2);
  }
}
