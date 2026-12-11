import { AudioEngine } from './AudioEngine';
import { pick, samples } from './Samples';

/** Game-event sounds from recordings: cash register, coins, bell, clock ticks, UI clicks, jingles. */
export class GameSfx {
  private ae = AudioEngine.instance;

  private get t() {
    return this.ae.ctx ? this.ae.ctx.currentTime + 0.01 : -1;
  }

  /** Ka-ching on payment. */
  cash() {
    samples.play('cash', { gain: 0.6 });
  }

  /** Bell, a little higher with every combo level. */
  combo(level: number) {
    const rate = Math.pow(2, (Math.min(level - 1, 12) * 1.5) / 12);
    samples.play('bell', { gain: 0.45, rate });
  }

  /** Coins for a stunt tip. */
  tip() {
    samples.play('coin', { gain: 0.7, rate: 0.95 + Math.random() * 0.15 });
  }

  tick(urgent: boolean) {
    samples.play('tick', { gain: urgent ? 0.9 : 0.6, rate: urgent ? 1.25 : 1 });
  }

  /** Passenger gets in: car door. */
  pickup() {
    samples.play('door', { gain: 0.75, rate: 0.95 + Math.random() * 0.1 });
  }

  timeBonus() {
    samples.play('whoosh', { gain: 0.55 });
    const t = this.t;
    if (t > 0) samples.play('bell', { gain: 0.3, rate: 1.5, at: t + 0.12 });
  }

  /** the taxi lands in the water */
  splash() {
    samples.play('splat', { gain: 1, rate: 0.55 });
    samples.play('whoosh', { gain: 0.5, rate: 0.7 });
  }

  cakeSplat() {
    samples.play('splat', { gain: 0.8 });
  }

  late() {
    samples.play('wrong', { gain: 0.45 });
  }

  click() {
    samples.play('click', { gain: 0.5 });
  }

  roundEnd() {
    samples.play('whistle', { gain: 0.6 });
  }

  record() {
    samples.play('tada', { gain: 0.6 });
  }

  /** Car horn from a traffic car, placed in the world. */
  honk(at: { x: number; y: number; z: number }) {
    if (!this.ae.ctx) return;
    const pan = this.ae.createPanner('sfx');
    pan.positionX.value = at.x;
    pan.positionY.value = at.y;
    pan.positionZ.value = at.z;
    const src = samples.play(pick(['honk1', 'honk2'] as const), { dest: pan, gain: 0.5, rate: 0.9 + Math.random() * 0.25 });
    if (src) src.addEventListener('ended', () => pan.disconnect());
    else pan.disconnect();
  }
}
