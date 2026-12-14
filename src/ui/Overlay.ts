import type { Taxi } from '../vehicle/Taxi';

/** Debug stats overlay. (Portrait is supported, so there is no rotate hint any more.) */
export class Overlay {
  private stats: HTMLDivElement | null = null;
  private statsTimer = 0;

  private t0 = 0;
  /** JS time of the frame (ms, smoothed) and the worst frame gap of the last second */
  private js = 0;
  private gapMax = 0;
  private gapShown = 0;
  private gapT = 0;
  private last = 0;

  enableStats() {
    this.stats ??= el('div', 'stats', '');
  }

  toggleStats() {
    if (this.stats) {
      this.stats.remove();
      this.stats = null;
    } else this.enableStats();
  }

  frameStart(now: number) {
    this.t0 = now;
    if (this.last) {
      const gap = now - this.last;
      this.gapMax = Math.max(this.gapMax, gap);
      this.gapT += gap;
      if (this.gapT > 1000) {
        this.gapShown = this.gapMax;
        this.gapMax = this.gapT = 0;
      }
    }
    this.last = now;
  }

  updateStats(fps: number, taxi: Taxi, info: { calls: number; triangles: number }, extra = '') {
    if (!this.stats) return;
    this.js += (performance.now() - this.t0 - this.js) * 0.1;
    this.statsTimer++;
    if (this.statsTimer % 10) return;
    const kmh = Math.round(Math.abs(taxi.forwardSpeed) * 3.6);
    this.stats.textContent =
      `${fps.toFixed(0)} fps · js ${this.js.toFixed(1)} ms · worst ${this.gapShown.toFixed(0)} ms\n` +
      `${info.calls} calls · ${(info.triangles / 1000).toFixed(1)}k tris · ${extra}\n` +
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
