import { track } from '../platform/analytics';
import * as THREE from 'three';
import { t } from '../ui/i18n';
import type { Hud } from '../ui/Hud';
import { Save } from './Save';

type Step = 'find' | 'stop' | 'drive' | 'drop' | 'next' | 'done';
type Target = { pos: THREE.Vector3; kind: 'passenger' | 'destination' } | null;

/**
 * First-round onboarding: short prompts at the moment they matter
 * (find a passenger, stop next to them, follow the arrow, stop in the light, tips).
 * After the first delivery it points at the minimap (more passengers wait there) until the next
 * passenger gets in, then shows the tips line and ends. Remembered in the save from the first delivery.
 */
export class Tutorial {
  private step: Step = 'done';
  private hud: Hud | null = null;
  private again = 0;

  start(hud: Hud) {
    this.hud = hud;
    const progress = Save.get<{ tutorialDone?: boolean }>('progress');
    this.step = progress?.tutorialDone ? 'done' : 'find';
    this.again = 0.8;
  }

  update(dt: number, target: Target, taxi: THREE.Vector3) {
    if (this.step === 'done' || !this.hud) return;
    this.again -= dt;
    if (this.step === 'next') {
      // the next passenger got in: that is the loop, the tutorial is over
      if (target?.kind === 'destination') return this.finish();
      if (this.again <= 0) {
        this.again = 7;
        this.hud.toast(t('tut_next'), 'tutorial', 3.6);
        this.highlightMap(4);
      }
      return;
    }
    const d = target ? Math.hypot(target.pos.x - taxi.x, target.pos.z - taxi.z) : Infinity;
    let next: Step = this.step;
    if (target?.kind === 'passenger') next = d < 22 ? 'stop' : 'find';
    else if (target?.kind === 'destination') next = d < 30 ? 'drop' : 'drive';
    if (next !== this.step || this.again <= 0) {
      this.step = next;
      this.again = 6; // repeat the current prompt now and then
      this.hud.toast(t(`tut_${next}`), 'tutorial', 3.2);
    }
  }

  delivered() {
    if (this.step === 'done' || this.step === 'next') return;
    this.step = 'next';
    this.again = 1.8; // after the fare toast
    Save.write({ progress: { ...(Save.get<object>('progress') ?? {}), tutorialDone: true } });
    track('tutorial_completed');
  }

  /** Round over or left: nothing more to show (the save already says done). */
  stop() {
    if (this.step === 'next') this.step = 'done';
    this.highlightMap(0);
  }

  private finish() {
    this.step = 'done';
    this.highlightMap(0);
    this.hud?.toast(t('tut_tips'), 'tutorial', 4);
  }

  private mapTimer = 0;
  /** Let the minimap pulse for `seconds` (0: stop). */
  private highlightMap(seconds: number) {
    const el = document.querySelector('.hud-minimap');
    clearTimeout(this.mapTimer);
    el?.classList.toggle('hint', seconds > 0);
    if (seconds > 0) this.mapTimer = window.setTimeout(() => el?.classList.remove('hint'), seconds * 1000);
  }
}
