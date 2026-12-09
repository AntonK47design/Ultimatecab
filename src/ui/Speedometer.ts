import { vehicleConfig } from '../config/vehicle';

const MAX_KMH = 140;
const START = -120; // degrees, 0 = straight up
const SWEEP = 240;
const R = 100; // svg units; viewBox is 240 × 240 centred on (120, 120)

const polar = (deg: number, r: number) => {
  const a = ((deg - 90) * Math.PI) / 180;
  return [120 + Math.cos(a) * r, 120 + Math.sin(a) * r];
};

function arcPath(from: number, to: number, r: number) {
  const [x0, y0] = polar(from, r);
  const [x1, y1] = polar(to, r);
  const large = to - from > 180 ? 1 : 0;
  return `M ${x0.toFixed(1)} ${y0.toFixed(1)} A ${r} ${r} 0 ${large} 1 ${x1.toFixed(1)} ${y1.toFixed(1)}`;
}

/**
 * Analogue speedometer like a real dashboard: km/h dial with needle, digital
 * readout, gear indicator and a rev arc that turns pink towards the redline.
 * Static parts are drawn once as SVG; per frame only the needle, the rev arc
 * and the numbers change (and only when their value changes).
 */
export class Speedometer {
  readonly root: HTMLDivElement;
  private needle: SVGGElement;
  private rev: SVGPathElement;
  private digits: HTMLSpanElement;
  private gear: HTMLSpanElement;
  private lastKmh = -1;
  private lastAngle = 1e9;
  private lastRev = -1;
  private lastGear = '';
  private revLength = 0;

  constructor() {
    this.root = document.createElement('div');
    this.root.className = 'speedo';

    let ticks = '';
    for (let v = 0; v <= MAX_KMH; v += 10) {
      const deg = START + (v / MAX_KMH) * SWEEP;
      const major = v % 20 === 0;
      const [x0, y0] = polar(deg, R - (major ? 16 : 10));
      const [x1, y1] = polar(deg, R - 2);
      ticks += `<line x1="${x0.toFixed(1)}" y1="${y0.toFixed(1)}" x2="${x1.toFixed(1)}" y2="${y1.toFixed(1)}" class="${major ? 'major' : 'minor'}"/>`;
      if (major) {
        const [tx, ty] = polar(deg, R - 32);
        ticks += `<text x="${tx.toFixed(1)}" y="${ty.toFixed(1)}">${v}</text>`;
      }
    }
    // the taxi's real top speed as a small accent mark
    const vmax = vehicleConfig.maxSpeed * 3.6;
    const redFrom = START + (vmax / MAX_KMH) * SWEEP;

    this.root.innerHTML = `
      <svg viewBox="0 0 240 240" aria-hidden="true">
        <circle cx="120" cy="120" r="116" class="bezel"/>
        <circle cx="120" cy="120" r="108" class="face"/>
        <path d="${arcPath(START, START + SWEEP, R - 22)}" class="rev-bg"/>
        <path d="${arcPath(START, START + SWEEP, R - 22)}" class="rev"/>
        <path d="${arcPath(redFrom, START + SWEEP, R - 4)}" class="redzone"/>
        ${ticks}
        <g class="needle"><polygon points="117,124 123,124 120.6,34 119.4,34"/></g>
        <circle cx="120" cy="120" r="11" class="hub"/>
      </svg>
      <div class="speedo-readout">
        <span class="speedo-kmh">0</span>
        <span class="speedo-unit">km/h</span>
      </div>
      <span class="speedo-gear">1</span>`;
    document.body.appendChild(this.root);

    this.needle = this.root.querySelector('.needle')!;
    this.rev = this.root.querySelector('.rev')!;
    this.digits = this.root.querySelector('.speedo-kmh')!;
    this.gear = this.root.querySelector('.speedo-gear')!;
    this.revLength = this.rev.getTotalLength();
    this.rev.style.strokeDasharray = `${this.revLength} ${this.revLength}`;
    this.setAngle(START);
  }

  private setAngle(deg: number) {
    this.needle.setAttribute('transform', `rotate(${deg.toFixed(1)} 120 120)`);
  }

  update(speedMs: number, rpm: number, gear: string) {
    const kmh = Math.abs(speedMs) * 3.6;
    const angle = START + (Math.min(kmh, MAX_KMH) / MAX_KMH) * SWEEP;
    if (Math.abs(angle - this.lastAngle) > 0.2) {
      this.setAngle(angle);
      this.lastAngle = angle;
    }
    const shown = Math.round(kmh);
    if (shown !== this.lastKmh) {
      this.digits.textContent = String(shown);
      this.lastKmh = shown;
    }
    const revN = Math.max(0, Math.min(1, (rpm - vehicleConfig.idleRpm * 0.6) / (vehicleConfig.redlineRpm - vehicleConfig.idleRpm * 0.6)));
    const q = Math.round(revN * 100);
    if (q !== this.lastRev) {
      this.rev.style.strokeDashoffset = String(this.revLength * (1 - revN));
      this.rev.classList.toggle('high', revN > 0.85);
      this.lastRev = q;
    }
    if (gear !== this.lastGear) {
      this.gear.textContent = gear;
      this.lastGear = gear;
    }
  }
}
