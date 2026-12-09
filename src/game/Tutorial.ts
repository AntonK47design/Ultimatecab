import { track } from '../platform/analytics';
import * as THREE from 'three';
import { t } from '../ui/i18n';
import type { Hud } from '../ui/Hud';
import { Save } from './Save';

type Step = 'find' | 'stop' | 'drive' | 'drop' | 'tips' | 'done';
type Target = { pos: THREE.Vector3; kind: 'passenger' | 'destination' } | null;

/**
 * First-round onboarding: short prompts at the moment they matter
 * (find a passenger, stop next to them, follow the arrow, stop in the light, tips).
 * Shown until the first delivery; remembered in the save.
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
    if (this.step === 'done') return;
    this.step = 'done';
    setTimeout(() => this.hud?.toast(t('tut_tips'), 'tutorial', 4), 1800);
    Save.write({ progress: { ...(Save.get<object>('progress') ?? {}), tutorialDone: true } });
    track('tutorial_completed');
  }
}
