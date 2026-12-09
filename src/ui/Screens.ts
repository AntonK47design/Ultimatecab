import { AudioEngine } from '../audio/AudioEngine';
import { GameSfx } from '../audio/GameSfx';
import type { ScoreEntry, Scores } from '../game/Scores';
import { rules } from '../config/rules';
import { saveSettings, settings, type Quality } from '../game/Settings';
import { lang, money, t } from './i18n';
import { el } from './Overlay';
import { device } from '../platform/device';

export interface ScreenHooks {
  play(): void;
  resume(): void;
  restart(): void;
  mainMenu(): void;
  continueAd(): Promise<boolean>;
  doubleAd(): Promise<boolean>;
  qualityChanged(q: Quality): void;
}

export interface RoundResult {
  money: number;
  deliveries: number;
  bestTip: number;
  record: boolean;
  canContinue: boolean;
  canDouble: boolean;
  entry: ScoreEntry;
}

type ScreenName = 'start' | 'pause' | 'results' | 'settings' | 'leaderboard' | 'garage' | 'none';

const LOGO = `<div class="logo"><span class="logo-a">TAXI</span><span class="logo-b">MAYHEM</span></div>`;

/** Small inline icons (no emoji). */
const ICON_CUP = `<svg class="ico" viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M6 3h12v2h3v3a4 4 0 0 1-4 4h-.4A5 5 0 0 1 13 15v3h3v3H8v-3h3v-3a5 5 0 0 1-3.6-3H7a4 4 0 0 1-4-4V5h3V3zm12 4v3a2 2 0 0 0 1-2V7h-1zM5 7v1a2 2 0 0 0 1 2V7H5z"/></svg>`;
const ICON_CAB = `<svg class="ico" viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M9 3h6v2h1.5a2 2 0 0 1 1.9 1.4L19.6 10H21v2h-.5v6a1 1 0 0 1-1 1H18a1 1 0 0 1-1-1v-1H7v1a1 1 0 0 1-1 1H4.5a1 1 0 0 1-1-1v-6H3v-2h1.4l1.2-3.6A2 2 0 0 1 7.5 5H9V3zm-1.5 4-1 3h11l-1-3h-9zM7 13a1.3 1.3 0 1 0 0 2.6A1.3 1.3 0 0 0 7 13zm10 0a1.3 1.3 0 1 0 0 2.6A1.3 1.3 0 0 0 17 13z"/></svg>`;

/** Menu screens (HTML). Only one is visible at a time; settings/leaderboard/garage return to the previous one. */
export class Screens {
  private root: HTMLDivElement;
  private current: ScreenName = 'none';
  private previous: ScreenName = 'start';
  private sfx = new GameSfx();
  private result: RoundResult | null = null;
  private busy = false;

  constructor(
    private hooks: ScreenHooks,
    private scores: Scores,
  ) {
    this.root = el('div', 'screens hidden', '');
    this.root.addEventListener('click', (e) => {
      const btn = (e.target as HTMLElement).closest<HTMLElement>('[data-act]');
      if (!btn || this.busy) return;
      this.sfx.click();
      void this.act(btn.dataset.act!, btn);
    });
    this.root.addEventListener('input', (e) => {
      const inp = e.target as HTMLInputElement;
      const v = Number(inp.value) / 100;
      if (inp.name === 'music') AudioEngine.instance.setMusicVolume(v);
      if (inp.name === 'sfx') {
        AudioEngine.instance.setSfxVolume(v);
      }
    });
    this.root.addEventListener('change', (e) => {
      const name = (e.target as HTMLInputElement).name;
      if (name === 'sfx') this.sfx.tip();
      if (name === 'sfx' || name === 'music') AudioEngine.instance.persist();
    });
  }

  get name() {
    return this.current;
  }

  private async act(a: string, btn: HTMLElement) {
    switch (a) {
      case 'play':
        this.hide();
        this.hooks.play();
        break;
      case 'resume':
        this.hide();
        this.hooks.resume();
        break;
      case 'restart':
        this.hide();
        this.hooks.restart();
        break;
      case 'menu':
        this.hooks.mainMenu();
        break;
      case 'settings':
      case 'leaderboard':
      case 'garage':
        this.previous = this.current;
        this.show(a);
        break;
      case 'back':
        this.show(this.previous);
        break;
      case 'vibration':
        settings.vibration = !settings.vibration;
        saveSettings();
        this.show('settings');
        break;
      case 'minutes':
        settings.roundMinutes = Number(btn.dataset.m);
        saveSettings();
        this.show(this.current);
        break;
      case 'quality':
        settings.quality = btn.dataset.q as Quality;
        saveSettings();
        this.hooks.qualityChanged(settings.quality);
        this.show('settings');
        break;
      case 'continue':
        this.busy = true;
        try {
          if (await this.hooks.continueAd()) this.hide();
        } finally {
          this.busy = false;
        }
        break;
      case 'double':
        this.busy = true;
        try {
          if ((await this.hooks.doubleAd()) && this.result) {
            this.result.money *= 2;
            this.result.canDouble = false;
            this.result.record = this.result.money >= this.scores.best(settings.roundMinutes) && this.result.money > 0;
            this.showResults(this.result);
          }
        } finally {
          this.busy = false;
        }
        break;
    }
  }

  hide() {
    this.current = 'none';
    this.root.classList.add('hidden');
  }

  showResults(r: RoundResult) {
    this.result = r;
    this.show('results');
  }

  /** Top 5 for the chosen round length, shown on the right of the start screen (landscape). */
  private boardCard() {
    const top = this.scores.top(settings.roundMinutes).slice(0, 5);
    const rows = Array.from({ length: 5 }, (_, i) => {
      const e = top[i];
      return `<li class="${e ? '' : 'empty'}"><span class="rank r${i + 1}">${i + 1}</span><b>${e ? money(e.money) : '—'}</b><span class="rides">${e ? `${e.deliveries} ${ICON_CAB}` : ''}</span></li>`;
    }).join('');
    return `
      <div class="board-card" data-act="leaderboard">
        <div class="board-head"><span>${ICON_CUP} ${t('topDrivers')}</span><span class="chip">${settings.roundMinutes} ${t('min')}</span></div>
        <ol>${rows}</ol>
        ${top.length ? '' : `<div class="board-empty">${t('beFirst')}</div>`}
        <div class="board-foot">${t('allScores')} ›</div>
      </div>`;
  }

  show(name: ScreenName) {
    this.current = name;
    this.root.classList.toggle('hidden', name === 'none');
    this.root.dataset.screen = name;
    const touch = device.touch;
    const best = this.scores.best(settings.roundMinutes);
    const minutes = `<div class="minutes"><span>${t('roundLength')}</span><div class="segs">${rules.roundMinutes
      .map((m) => `<button class="seg ${settings.roundMinutes === m ? 'on' : ''}" data-act="minutes" data-m="${m}">${m} ${t('min')}</button>`)
      .join('')}</div></div>`;
    switch (name) {
      case 'start':
        this.root.innerHTML = `
          <div class="panel start">
            ${LOGO}
            <button class="btn big" data-act="play">${t('drive')}</button>
            ${minutes}
            <div class="row">
              <button class="btn small" data-act="garage">${t('garage')}</button>
              <button class="btn small lb-btn" data-act="leaderboard">${t('leaderboard')}</button>
              <button class="btn small" data-act="settings">${t('settings')}</button>
            </div>
            <div class="hint">${t('goal')}<br>${t(touch ? 'controlsHintTouch' : 'controlsHint')}<br>${t(touch ? 'driftHintTouch' : 'driftHint')}</div>
            ${best > 0 ? `<div class="best">${t('best')} (${settings.roundMinutes} ${t('min')}): <b>${money(best)}</b></div>` : ''}
          </div>
          ${this.boardCard()}`;
        break;
      case 'pause':
        this.root.innerHTML = `
          <div class="panel">
            <h1>${t('paused')}</h1>
            <button class="btn big" data-act="resume">${t('resume')}</button>
            <button class="btn" data-act="restart">${t('restart')}</button>
            <button class="btn" data-act="settings">${t('settings')}</button>
            <button class="btn" data-act="menu">${t('mainMenu')}</button>
          </div>`;
        break;
      case 'results': {
        const r = this.result!;
        this.root.innerHTML = `
          <div class="panel results">
            <h1>${t('timeUp')}</h1>
            ${r.record ? `<div class="record">${t('newRecord')}</div>` : ''}
            <div class="result-money">${money(r.money)}</div>
            <div class="result-stats">
              <div><span>${t('deliveries')}</span><b>${r.deliveries}</b></div>
              <div><span>${t('bestTip')}</span><b>${money(r.bestTip)}</b></div>
              <div><span>${t('best')}</span><b>${money(Math.max(best, r.money))}</b></div>
            </div>
            <button class="btn big" data-act="restart">${t('again')}</button>
            <div class="row">
              ${r.canContinue ? `<button class="btn ad" data-act="continue">▶ ${t('continueAd')}</button>` : ''}
              ${r.canDouble && r.money > 0 ? `<button class="btn ad" data-act="double">▶ ${t('doubleAd')}</button>` : ''}
            </div>
            <button class="btn small" data-act="menu">${t('mainMenu')}</button>
          </div>`;
        break;
      }
      case 'settings': {
        const a = AudioEngine.instance.settings;
        const q = (k: Quality) => `<button class="seg ${settings.quality === k ? 'on' : ''}" data-act="quality" data-q="${k}">${t(k)}</button>`;
        this.root.innerHTML = `
          <div class="panel settings">
            <h1>${t('settings')}</h1>
            <label class="set"><span>${t('music')}</span><input type="range" name="music" min="0" max="100" value="${Math.round(a.music * 100)}"></label>
            <label class="set"><span>${t('effects')}</span><input type="range" name="sfx" min="0" max="100" value="${Math.round(a.sfx * 100)}"></label>
            <div class="set"><span>${t('vibration')}</span><button class="seg on-off ${settings.vibration ? 'on' : ''}" data-act="vibration">${t(settings.vibration ? 'on' : 'off')}</button></div>
            <div class="set"><span>${t('quality')}</span><div class="segs">${q('low')}${q('medium')}${q('high')}</div></div>
            <button class="btn" data-act="back">${t('back')}</button>
          </div>`;
        break;
      }
      case 'leaderboard': {
        const fmt = new Intl.DateTimeFormat(lang, { day: '2-digit', month: '2-digit' });
        const rows = this.scores
          .top(settings.roundMinutes)
          .map((e, i) => `<tr${e === this.result?.entry ? ' class="mine"' : ''}><td>${i + 1}.</td><td>${money(e.money)}</td><td>${e.deliveries} ${ICON_CAB}</td><td>${fmt.format(e.date)}</td></tr>`)
          .join('');
        this.root.innerHTML = `
          <div class="panel">
            <h1>${t('leaderboard')}</h1>
            ${minutes}
            ${rows ? `<table class="scores">${rows}</table>` : `<p>${t('noScores')}</p>`}
            <button class="btn" data-act="back">${t('back')}</button>
          </div>`;
        break;
      }
      case 'garage':
        this.root.innerHTML = `
          <div class="panel">
            <h1>${t('garage')}</h1>
            <p>${t('comingSoon')}</p>
            <button class="btn" data-act="back">${t('back')}</button>
          </div>`;
        break;
      case 'none':
        break;
    }
  }
}
