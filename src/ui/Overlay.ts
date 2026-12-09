import type { Taxi } from '../vehicle/Taxi';
import { t } from './i18n';

/** Always-present overlays: rotate hint (portrait phones) and debug stats. */
export class Overlay {
  private stats: HTMLDivElement | null = null;
  private statsTimer = 0;

  constructor() {
    el('div', 'rotate-hint', `<div class="rotate-icon">⟳</div><div>${t('rotate')}</div>`);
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

export function el<K extends keyof HTMLElementTagNameMap>(tag: K, cls: string, html: string, parent: HTMLElement = document.body) {
  const e = document.createElement(tag);
  e.className = cls;
  e.innerHTML = html;
  parent.appendChild(e);
  return e;
}
