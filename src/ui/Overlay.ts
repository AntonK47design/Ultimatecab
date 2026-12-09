import type { Taxi } from '../vehicle/Taxi';
import { t } from './i18n';

/** Minimal milestone-1 UI: start hint, pause button/screen, rotate hint, debug stats. */
export class Overlay {
  private hint: HTMLDivElement;
  private pause: HTMLDivElement;
  private stats: HTMLDivElement | null = null;
  private statsTimer = 0;

  constructor(onPauseClick: () => void) {
    const touch = matchMedia('(pointer: coarse)').matches;
    this.hint = el('div', 'start-hint', `
      <div class="hint-title">${t('tapToStart')}</div>
      <div class="hint-line">${t(touch ? 'controlsHintTouch' : 'controlsHint')}</div>
      <div class="hint-line">${t(touch ? 'driftHintTouch' : 'driftHint')}</div>`);
    const hide = () => {
      this.hint.classList.add('fade');
      window.removeEventListener('pointerdown', hide);
      window.removeEventListener('keydown', hide);
    };
    window.addEventListener('pointerdown', hide);
    window.addEventListener('keydown', hide);

    const btn = el('button', 'pause-btn', '<span></span><span></span>');
    btn.setAttribute('aria-label', t('paused'));
    btn.addEventListener('pointerdown', (e) => {
      e.stopPropagation();
      onPauseClick();
    });

    this.pause = el('div', 'pause-screen hidden', `
      <div class="pause-title">${t('paused')}</div>
      <div class="hint-line">${t('resumeHint')}</div>`);
    this.pause.addEventListener('pointerdown', () => onPauseClick());

    el('div', 'rotate-hint', `<div class="rotate-icon">⟳</div><div>${t('rotate')}</div>`);
  }

  showPause(p: boolean) {
    this.pause.classList.toggle('hidden', !p);
  }

  enableStats() {
    this.stats = el('div', 'stats', '');
  }

  updateStats(fps: number, taxi: Taxi, info: { calls: number; triangles: number }) {
    if (!this.stats) return;
    this.statsTimer++;
    if (this.statsTimer % 10) return;
    const kmh = Math.round(Math.abs(taxi.forwardSpeed) * 3.6);
    this.stats.textContent =
      `${fps.toFixed(0)} fps · ${info.calls} calls · ${(info.triangles / 1000).toFixed(1)}k tris\n` +
      `${kmh} km/h · gear ${taxi.gearbox.label} · ${Math.round(taxi.gearbox.rpm)} rpm` +
      `${taxi.drifting ? ' · DRIFT' : ''}${taxi.groundedCount === 0 ? ' · AIR' : ''} · ${taxi.surface}`;
  }
}

function el<K extends keyof HTMLElementTagNameMap>(tag: K, cls: string, html: string) {
  const e = document.createElement(tag);
  e.className = cls;
  e.innerHTML = html;
  document.body.appendChild(e);
  return e;
}
