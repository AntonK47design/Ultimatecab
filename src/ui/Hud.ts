import * as THREE from 'three';
import { rules, type Wish } from '../config/rules';
import { drawFace, drawWishIcon, type Look } from './icons';
import { money, t, type StringKey } from './i18n';
import { el } from './Overlay';

interface Popup {
  node: HTMLDivElement;
  pos: THREE.Vector3;
  age: number;
  life: number;
}

const v = new THREE.Vector3();

/**
 * Driving HUD: time (top centre), money (top left, counts up), combo under the time,
 * pause button (top right), passenger card under it, world-anchored tip popups
 * and the distance label next to the target.
 */
export class Hud {
  readonly root: HTMLDivElement;
  private moneyEl: HTMLDivElement;
  private moneyGain: HTMLDivElement;
  private timeEl: HTMLDivElement;
  private timeVal: HTMLSpanElement;
  private timeGain: HTMLDivElement;
  private comboEl: HTMLDivElement;
  private comboVal: HTMLSpanElement;
  private comboBar: HTMLDivElement;
  private card: HTMLDivElement;
  private face: HTMLCanvasElement;
  private wishIcon: HTMLCanvasElement;
  private wishLabel: HTMLDivElement;
  private how: HTMLDivElement;
  private gauge: HTMLDivElement;
  private gaugeFill: HTMLDivElement;
  private address: HTMLDivElement;
  private distEl: HTMLDivElement;
  private toastEl: HTMLDivElement;
  private popupLayer: HTMLDivElement;
  private popups: Popup[] = [];

  private shownMoney = 0;
  private targetMoney = 0;
  private lastSecond = -1;
  private look: Look | null = null;
  private mood: 'happy' | 'worried' | 'angry' = 'happy';
  private toastTimer = 0;

  constructor(onPause: () => void) {
    this.root = el('div', 'hud hidden', '');
    this.moneyEl = el('div', 'hud-money', '$0', this.root);
    this.moneyGain = el('div', 'hud-money-gain', '', this.root);
    this.timeEl = el('div', 'hud-time', '<span>60</span>', this.root);
    this.timeVal = this.timeEl.querySelector('span')!;
    this.timeGain = el('div', 'hud-time-gain', '', this.root);
    this.comboEl = el('div', 'hud-combo hidden', `<span class="hud-combo-label">${t('combo')}</span> <span class="hud-combo-val">×1</span><div class="hud-combo-bar"><div></div></div>`, this.root);
    this.comboVal = this.comboEl.querySelector('.hud-combo-val')!;
    this.comboBar = this.comboEl.querySelector('.hud-combo-bar div')!;

    const btn = el('button', 'pause-btn', '<span></span><span></span>', this.root);
    btn.setAttribute('aria-label', t('paused'));
    btn.addEventListener('pointerdown', (e) => {
      e.stopPropagation();
      onPause();
    });

    this.card = el('div', 'hud-card hidden', `
      <canvas class="hud-face" width="128" height="128"></canvas>
      <div class="hud-card-body">
        <div class="hud-wish"><canvas width="64" height="64"></canvas><div class="hud-wish-label"></div></div>
        <div class="hud-gauge"><div></div></div>
        <div class="hud-how"></div>
        <div class="hud-address"></div>
      </div>`, this.root);
    this.face = this.card.querySelector('.hud-face')!;
    this.wishIcon = this.card.querySelector('.hud-wish canvas')!;
    this.wishLabel = this.card.querySelector('.hud-wish-label')!;
    this.gauge = this.card.querySelector('.hud-gauge')!;
    this.gaugeFill = this.card.querySelector('.hud-gauge div')!;
    this.address = this.card.querySelector('.hud-address')!;
    this.how = this.card.querySelector('.hud-how')!;

    this.distEl = el('div', 'hud-dist hidden', '', this.root);
    this.toastEl = el('div', 'hud-toast hidden', '', this.root);
    this.popupLayer = el('div', 'hud-popups', '', this.root);
  }

  show(v: boolean) {
    this.root.classList.toggle('hidden', !v);
    document.body.classList.toggle('playing', v);
  }

  reset(money: number, time: number) {
    this.shownMoney = this.targetMoney = money;
    this.moneyEl.textContent = '$' + money;
    this.lastSecond = -1;
    this.setTime(time, false);
    this.setCombo(0, 0);
    this.hideCard();
    for (const p of this.popups) p.node.remove();
    this.popups = [];
    this.toastEl.classList.add('hidden');
  }

  setMoney(v: number, gain?: number) {
    this.targetMoney = v;
    if (gain) flash(this.moneyGain, '+' + money(gain));
  }

  setTime(seconds: number, low: boolean) {
    const s = Math.max(0, Math.ceil(seconds));
    if (s !== this.lastSecond) {
      this.lastSecond = s;
      this.timeVal.textContent = `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
    }
    this.timeEl.classList.toggle('low', low);
  }

  timeBonus(sec: number) {
    flash(this.timeGain, `+${Math.round(sec)}${t('extraTime')}`);
  }

  setCombo(level: number, frac: number) {
    const on = level >= 2;
    this.comboEl.classList.toggle('hidden', !on);
    if (!on) return;
    const txt = '×' + level;
    if (this.comboVal.textContent !== txt) {
      this.comboVal.textContent = txt;
      this.comboEl.classList.remove('bump');
      void this.comboEl.offsetWidth;
      this.comboEl.classList.add('bump');
    }
    this.comboBar.style.transform = `scaleX(${Math.max(0, Math.min(1, frac))})`;
  }

  showCard(look: Look, wish: Wish, address: string) {
    this.look = look;
    this.mood = 'happy';
    this.drawFace();
    const g = this.wishIcon.getContext('2d')!;
    g.clearRect(0, 0, 64, 64);
    drawWishIcon(g, wish, 4, 4, 56);
    this.wishLabel.textContent = wish === 'tourist' ? t('sightseeing') : wish === 'grandpa' ? t('asleep') : t(wish);
    this.card.dataset.wish = wish;
    this.how.textContent = wish === 'none' ? '' : t(`how_${wish}` as StringKey);
    this.gauge.classList.toggle('hidden', wish === 'none');
    this.address.textContent = '→ ' + address;
    this.card.classList.remove('hidden');
    this.card.classList.remove('pop');
    void this.card.offsetWidth;
    this.card.classList.add('pop');
  }

  hideCard() {
    this.card.classList.add('hidden');
    this.look = null;
  }

  /** gauge 0..1; mood changes redraw the face. */
  updateCard(gauge: number, mood: 'happy' | 'worried' | 'angry', label?: string) {
    if (!this.look) return;
    this.gaugeFill.style.transform = `scaleX(${Math.max(0, Math.min(1, gauge))})`;
    this.gauge.classList.toggle('danger', gauge < 0.3);
    if (label !== undefined && this.wishLabel.textContent !== label) this.wishLabel.textContent = label;
    if (mood !== this.mood) {
      this.mood = mood;
      this.drawFace();
      this.card.classList.remove('shake');
      void this.card.offsetWidth;
      if (mood !== 'happy') this.card.classList.add('shake');
    }
  }

  private drawFace() {
    if (!this.look) return;
    const g = this.face.getContext('2d')!;
    g.clearRect(0, 0, 128, 128);
    drawFace(g, this.look, 128, this.mood);
  }

  /** Floating text at a world position (tips, fares). */
  popup(text: string, at: THREE.Vector3, cls = '') {
    const node = el('div', 'hud-popup ' + cls, text, this.popupLayer);
    this.popups.push({ node, pos: at.clone().add(new THREE.Vector3(0, 2.2, 0)), age: 0, life: 1.6 });
  }

  /** `sub` adds a smaller second line (e.g. what a passenger's wish asks of the driver). */
  toast(text: string, cls = '', duration = 1.6, sub?: string) {
    this.toastEl.textContent = text;
    if (sub) el('div', 'hud-toast-sub', '', this.toastEl).textContent = sub;
    this.toastEl.className = 'hud-toast ' + cls;
    void this.toastEl.offsetWidth;
    this.toastEl.classList.add('in');
    this.toastTimer = duration;
  }

  setDistance(meters: number | null, at: THREE.Vector3 | null, kind: 'passenger' | 'destination', camera: THREE.Camera) {
    if (meters === null || !at) {
      this.distEl.classList.add('hidden');
      return;
    }
    v.copy(at).project(camera);
    if (v.z > 1) {
      this.distEl.classList.add('hidden');
      return;
    }
    this.distEl.classList.remove('hidden');
    this.distEl.dataset.kind = kind;
    // "Stop here" only once a stop actually picks up / drops off (a little inside the radius)
    const radius = kind === 'passenger' ? rules.pickupRadius : rules.dropRadius;
    this.distEl.textContent = meters < radius - 0.5 ? t('stopHere') : `${Math.round(meters)} m`;
    this.distEl.style.transform = `translate(${((v.x + 1) / 2) * innerWidth}px, ${((1 - v.y) / 2) * innerHeight}px) translate(-50%, -100%)`;
  }

  update(dt: number, camera: THREE.Camera) {
    // money counter rolls up
    if (this.shownMoney !== this.targetMoney) {
      const diff = this.targetMoney - this.shownMoney;
      const step = Math.max(1, Math.abs(diff) * dt * 4);
      this.shownMoney = Math.abs(diff) <= step ? this.targetMoney : this.shownMoney + Math.sign(diff) * step;
      this.moneyEl.textContent = money(this.shownMoney);
      this.moneyEl.classList.add('counting');
    } else this.moneyEl.classList.remove('counting');

    if (this.toastTimer > 0) {
      this.toastTimer -= dt;
      if (this.toastTimer <= 0) this.toastEl.classList.remove('in');
    }

    const w = innerWidth;
    const h = innerHeight;
    this.popups = this.popups.filter((p) => {
      p.age += dt;
      if (p.age > p.life) {
        p.node.remove();
        return false;
      }
      v.copy(p.pos);
      v.y += p.age * 1.4;
      v.project(camera);
      if (v.z > 1) {
        p.node.style.opacity = '0';
        return true;
      }
      const x = ((v.x + 1) / 2) * w;
      const y = ((1 - v.y) / 2) * h;
      const k = p.age / p.life;
      const s = k < 0.12 ? 0.6 + (k / 0.12) * 0.6 : 1.2 - Math.min(0.2, (k - 0.12) * 0.6);
      p.node.style.opacity = String(k > 0.7 ? 1 - (k - 0.7) / 0.3 : 1);
      p.node.style.transform = `translate(${x}px, ${y}px) translate(-50%, -50%) scale(${s})`;
      return true;
    });
  }
}

function flash(node: HTMLElement, text: string) {
  node.textContent = text;
  node.classList.remove('flash');
  void node.offsetWidth;
  node.classList.add('flash');
}
