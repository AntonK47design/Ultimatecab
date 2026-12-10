import { track } from '../platform/analytics';
import { AudioEngine } from '../audio/AudioEngine';
import { GameSfx } from '../audio/GameSfx';
import type { ScoreEntry, Scores } from '../game/Scores';
import type { Career } from '../game/Career';
import { rules } from '../config/rules';
import { careerConfig, MAX_LEVEL, UPGRADES, type UpgradeId } from '../config/career';
import { VARIANTS } from '../vehicle/variants';
import { districts, type District, type DistrictId } from '../config/districts';
import { carById, cars, type CarId } from '../config/cars';
import { saveSettings, settings, type Quality } from '../game/Settings';
import { dname, lang, money, t, type StringKey } from './i18n';
import { el } from './Overlay';
import { device } from '../platform/device';
import type { BoardEntry } from '../platform/Platform';
import type { ShopItem } from '../game/Shop';
import type { ProductId } from '../config/shop';

export interface ScreenHooks {
  play(): void;
  resume(): void;
  restart(): void;
  mainMenu(): void;
  continueAd(): Promise<boolean>;
  doubleAd(): Promise<boolean>;
  dailyAd(): Promise<boolean>;
  qualityChanged(q: Quality): void;
  travel(id: DistrictId): void;
  garageChanged(): void;
  moneySfx(): void;
  hasAds(): boolean;
  /** rewarded video in the garage: money */
  garageCashAd(): Promise<boolean>;
  /** rewarded video in the garage: one round with a locked vehicle */
  testDriveAd(id: CarId): Promise<boolean>;
  /** in-app products the platform offers (empty: no shop) */
  shopItems(): ShopItem[];
  buy(id: ProductId): Promise<boolean>;
  /** Global board for a round length; null when the platform has none to read. */
  worldBoard(minutes: number): Promise<BoardEntry[] | null>;
  /** Platform's own leaderboard overlay, where it has one. */
  worldPopup: ((minutes: number) => void) | null;
}

/** Career side of a finished round. */
export interface RoundProgress {
  banked: number;
  bank: number;
  stars: number;
  starsBefore: number;
  unlocked: District[];
  /** this round earned the last star of the game */
  allStars?: boolean;
  nextGoal: number | null;
}

export interface RoundResult extends RoundProgress {
  money: number;
  deliveries: number;
  bestTip: number;
  record: boolean;
  canContinue: boolean;
  canDouble: boolean;
  entry: ScoreEntry;
}

/** Our own website / local dev (not a portal): shows the test-only unlock button. The same build goes to the portals, so this is decided at runtime. */
function isTestBuild() {
  const h = location.hostname;
  return h.endsWith('github.io') || h === 'localhost' || h === '127.0.0.1';
}

type GarageTab = 'cars' | 'tuning' | 'styles' | 'shop';
type ScreenName = 'start' | 'pause' | 'results' | 'settings' | 'leaderboard' | 'garage' | 'districts' | 'daily' | 'travel' | 'none';

const LOGO = `<div class="logo"><span class="logo-a">TAXI</span><span class="logo-b">MAYHEM</span></div>`;

/** Small inline icons (no emoji). */
const svg = (d: string, cls = 'ico') => `<svg class="${cls}" viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="${d}"/></svg>`;
const ICON_CUP = svg('M6 3h12v2h3v3a4 4 0 0 1-4 4h-.4A5 5 0 0 1 13 15v3h3v3H8v-3h3v-3a5 5 0 0 1-3.6-3H7a4 4 0 0 1-4-4V5h3V3zm12 4v3a2 2 0 0 0 1-2V7h-1zM5 7v1a2 2 0 0 0 1 2V7H5z');
const ICON_CAB = svg('M9 3h6v2h1.5a2 2 0 0 1 1.9 1.4L19.6 10H21v2h-.5v6a1 1 0 0 1-1 1H18a1 1 0 0 1-1-1v-1H7v1a1 1 0 0 1-1 1H4.5a1 1 0 0 1-1-1v-6H3v-2h1.4l1.2-3.6A2 2 0 0 1 7.5 5H9V3zm-1.5 4-1 3h11l-1-3h-9zM7 13a1.3 1.3 0 1 0 0 2.6A1.3 1.3 0 0 0 7 13zm10 0a1.3 1.3 0 1 0 0 2.6A1.3 1.3 0 0 0 17 13z');
/** side views of the garage vehicles (facing left) */
const CAR_ICON: Record<CarId, string> = {
  cab: svg('M1.5 13.5 3 10h3.5l2-3.5h6l2 3.5H20l2.5 1.2v3.3h-2a2.3 2.3 0 0 0-4.6 0H8.1a2.3 2.3 0 0 0-4.6 0H1.5zM9.4 7.8 8 10h3.4V7.8zm3.2 0V10H16l-1.3-2.2zM5.8 16.2a1.5 1.5 0 1 1 0 .01zm12.4 0a1.5 1.5 0 1 1 0 .01zM11 4.5h2.5v1.5H11z', 'car-ico'),
  london: svg('M2 14v-3l2-1 1.2-4.5h12.6L19 10l2 1v3h-1.6a2.3 2.3 0 0 0-4.6 0H9.2a2.3 2.3 0 0 0-4.6 0zm4.6-7.2L6 10h5V6.8zm6 0V10H17l-.8-3.2zM6.9 16.2a1.5 1.5 0 1 1 0 .01zm10.2 0a1.5 1.5 0 1 1 0 .01zM6.5 4h2v1.3h-2z', 'car-ico'),
  vespa: svg('M5 14.2a2.6 2.6 0 1 0 0 5.2 2.6 2.6 0 0 0 0-5.2zm0 1.7a.9.9 0 1 1 0 1.8.9.9 0 0 1 0-1.8zm14-1.7a2.6 2.6 0 1 0 0 5.2 2.6 2.6 0 0 0 0-5.2zm0 1.7a.9.9 0 1 1 0 1.8.9.9 0 0 1 0-1.8zM4 6h3.5v1.4H6.2l1.7 6.4 1.4 2.2h4.2c.3-2.2 1.8-4 4-4.5V9.8h4v1.6l-1.5 1.1a4.3 4.3 0 0 1 2 2.7l-1.5.4A3 3 0 0 0 16 16.8l-.2.7H8.4l-2.3-3.7L4.9 7.4H4z', 'car-ico'),
};
const STAR = 'M12 2.5l2.9 6 6.6.9-4.8 4.6 1.2 6.5L12 17.4l-5.9 3.1 1.2-6.5L2.5 9.4l6.6-.9z';
const ICON_LOCK = svg('M7 10V7a5 5 0 0 1 10 0v3h1.5a1 1 0 0 1 1 1v9a1 1 0 0 1-1 1h-13a1 1 0 0 1-1-1v-9a1 1 0 0 1 1-1H7zm2.5 0h5V7a2.5 2.5 0 0 0-5 0v3z');
const ICON_PIN = svg('M12 2a7 7 0 0 1 7 7c0 5-7 13-7 13S5 14 5 9a7 7 0 0 1 7-7zm0 4.3A2.7 2.7 0 1 0 12 11.7 2.7 2.7 0 0 0 12 6.3z');
const ICON_COIN = svg('M12 2a10 10 0 1 1 0 20 10 10 0 0 1 0-20zm1 4h-2v1.2c-1.7.3-2.8 1.4-2.8 2.8 0 1.8 1.5 2.4 3.4 2.9 1.5.4 2 .7 2 1.3s-.7 1-1.7 1c-1.1 0-1.9-.5-2-1.3H7.9c.1 1.6 1.3 2.6 3.1 2.9V19h2v-1.2c1.8-.3 2.9-1.4 2.9-2.9 0-1.9-1.6-2.5-3.5-3-1.4-.3-1.9-.6-1.9-1.2 0-.5.6-.9 1.5-.9s1.6.4 1.7 1.1h2c-.1-1.5-1.1-2.5-2.7-2.8V6z');
const ICON_CAL = svg('M7 2h2v2h6V2h2v2h2a2 2 0 0 1 2 2v13a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2V2zM5 9v10h14V9H5zm2 2h4v4H7v-4z');
const ICON_CHECK = svg('M9.5 16.2 5.3 12l-1.8 1.8 6 6L21 8.3l-1.8-1.8z');

const stars = (n: number, cls = 'stars') => `<span class="${cls}">${[0, 1, 2].map((i) => svg(STAR, `star ${i < n ? 'on' : ''}`)).join('')}</span>`;
const fill = (s: string, v: Record<string, string>) => s.replace(/\{(\w+)\}/g, (_, k) => v[k] ?? '');

/** Menu screens (HTML). Only one is visible at a time; settings/leaderboard/garage/districts return to the previous one. */
export class Screens {
  private root: HTMLDivElement;
  private current: ScreenName = 'none';
  get screen() {
    return this.current;
  }
  private previous: ScreenName = 'start';
  private sfx = new GameSfx();
  private result: RoundResult | null = null;
  private busy = false;
  private dailyShown = false;
  /** had finished rounds before this session */
  private returning: boolean;
  private boardTab: 'local' | 'world' = 'local';
  private garageAdsLeft = careerConfig.garageAdsPerSession;
  private garageTab: GarageTab = 'cars';
  /** whether the platform has a readable global board (unknown until first asked) */
  private hasWorld: boolean | null = null;

  constructor(
    private hooks: ScreenHooks,
    private scores: Scores,
    private career: Career,
  ) {
    this.returning = scores.list.length > 0;
    this.root = el('div', 'screens hidden', '');
    this.root.addEventListener('click', (e) => {
      const btn = (e.target as HTMLElement).closest<HTMLElement>('[data-act]');
      if (!btn || this.busy || btn.hasAttribute('disabled')) return;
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

  private async withBusy(fn: () => Promise<void>) {
    this.busy = true;
    try {
      await fn();
    } finally {
      this.busy = false;
    }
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
      case 'districts':
        this.previous = this.current === 'results' || this.current === 'pause' ? this.current : 'start';
        this.show(a);
        break;
      case 'back':
        this.show(this.previous);
        break;
      case 'travel':
        this.hooks.travel(btn.dataset.d as DistrictId);
        break;
      case 'upgrade':
        if (this.career.buyUpgrade(btn.dataset.u as UpgradeId)) {
          track('upgrade_purchased', { upgrade_id: btn.dataset.u!, level: this.career.level(btn.dataset.u as UpgradeId) });
          this.hooks.moneySfx();
          this.hooks.garageChanged();
        }
        this.show('garage');
        break;
      case 'garageCash':
        await this.withBusy(async () => {
          if (this.garageAdsLeft > 0 && (await this.hooks.garageCashAd())) {
            this.garageAdsLeft--;
            this.career.addBonus(careerConfig.garageAdCash);
            this.hooks.moneySfx();
            track('rewarded_garage_cash', { amount: careerConfig.garageAdCash });
          }
        });
        this.show('garage');
        break;
      case 'buy':
        await this.withBusy(async () => {
          if (await this.hooks.buy(btn.dataset.p as ProductId)) this.hooks.moneySfx();
        });
        this.show('garage');
        break;
      case 'testDrive':
        await this.withBusy(async () => {
          const id = btn.dataset.c as CarId;
          if (await this.hooks.testDriveAd(id)) track('rewarded_test_drive', { item_id: id });
        });
        break;
      case 'car':
        if (this.career.chooseCar(btn.dataset.c as CarId)) {
          if (btn.dataset.buy) track('car_bought', { item_id: btn.dataset.c! });
          this.hooks.garageChanged();
          if (btn.dataset.buy) this.hooks.moneySfx();
        }
        this.show('garage');
        break;
      case 'style':
        if (this.career.chooseLook(btn.dataset.s!)) {
          if (btn.dataset.buy) track('style_bought', { item_id: btn.dataset.s! });
          this.hooks.garageChanged();
          if (btn.dataset.buy) this.hooks.moneySfx();
        }
        this.show('garage');
        break;
      case 'collect':
        this.career.claimDaily(false);
        this.hooks.moneySfx();
        this.show('start');
        break;
      case 'dailyDouble':
        await this.withBusy(async () => {
          if (await this.hooks.dailyAd()) {
            this.career.claimDaily(true);
            this.hooks.moneySfx();
            this.show('start');
          }
        });
        break;
      case 'unlockAll':
        this.career.unlockAll();
        this.hooks.garageChanged();
        this.hooks.moneySfx();
        this.show('settings');
        break;
      case 'vibration':
        settings.vibration = !settings.vibration;
        saveSettings();
        this.show('settings');
        break;
      case 'garageTab':
        this.garageTab = (btn.dataset.tab as GarageTab) ?? 'cars';
        this.show('garage');
        break;
      case 'boardTab':
        this.boardTab = btn.dataset.tab === 'world' ? 'world' : 'local';
        this.show('leaderboard');
        break;
      case 'worldPopup':
        this.hooks.worldPopup?.(settings.roundMinutes);
        break;
      case 'minutes':
        settings.roundMinutes = Number(btn.dataset.m);
        saveSettings();
        this.show(this.current);
        break;
      case 'quality':
        settings.quality = btn.dataset.q as Quality;
        settings.qualityPicked = true;
        saveSettings();
        this.hooks.qualityChanged(settings.quality);
        this.show('settings');
        break;
      case 'continue':
        await this.withBusy(async () => {
          if (await this.hooks.continueAd()) this.hide();
        });
        break;
      case 'double':
        await this.withBusy(async () => {
          if ((await this.hooks.doubleAd()) && this.result) {
            this.result.money *= 2;
            this.result.canDouble = false;
            this.result.record = this.result.money >= this.scores.best(settings.roundMinutes, this.career.district.id) && this.result.money > 0;
            this.showResults(this.result);
          }
        });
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

  /** New career numbers after "double money" (shown with the next render). */
  updateProgress(p: RoundProgress) {
    if (this.result) Object.assign(this.result, p, { unlocked: [...this.result.unlocked, ...p.unlocked], allStars: this.result.allStars || p.allStars });
  }

  /** Title card while a district is being built. */
  showTravel(d: District) {
    this.current = 'travel';
    this.root.classList.remove('hidden');
    this.root.dataset.screen = 'travel';
    this.root.innerHTML = `
      <div class="travel">
        <div class="travel-to">${t('travelTo')}</div>
        <div class="travel-name">${dname(d)}</div>
        <div class="travel-blurb">${t(d.blurb as StringKey)}</div>
      </div>`;
  }

  // ------------------------------------------------------------ pieces
  private taskText() {
    const c = this.career.challenge;
    const n = c.kind === 'money' || c.kind === 'districtMoney' ? money(c.target) : String(c.target);
    const d = c.district ? (() => { const x = districts.find((x) => x.id === c.district); return x ? dname(x) : ''; })() : '';
    return fill(t(`task_${c.kind}` as StringKey), { n, d });
  }

  private taskBlock(cls: string) {
    const c = this.career.challenge;
    return `<div class="${cls} ${c.done ? 'done' : ''}">
        <div class="task-head">${ICON_CAL} ${t('dailyTask')}<span class="chip">${c.done ? ICON_CHECK + ' ' + t('done') : '+' + money(careerConfig.challengeReward)}</span></div>
        <div class="task-text">${this.taskText()}</div>
      </div>`;
  }

  /** Top 5 for the chosen district and round length, shown on the right of the start screen (landscape), plus the daily task. */
  private boardCard() {
    const top = this.scores.top(settings.roundMinutes, this.career.district.id).slice(0, 5);
    const rows = Array.from({ length: 5 }, (_, i) => {
      const e = top[i];
      return `<li class="${e ? '' : 'empty'}"><span class="rank r${i + 1}">${i + 1}</span><b>${e ? money(e.money) : '—'}</b><span class="rides">${e ? `${e.deliveries} ${ICON_CAB}` : ''}</span></li>`;
    }).join('');
    return `
      <div class="side-cards">
        <div class="board-card" data-act="leaderboard">
          <div class="board-head"><span>${ICON_CUP} ${t('topDrivers')}</span><span class="chip">${settings.roundMinutes} ${t('min')}</span></div>
          <ol>${rows}</ol>
          ${top.length ? '' : `<div class="board-empty">${t('beFirst')}</div>`}
          <div class="board-foot">${t('allScores')} ›</div>
        </div>
        ${this.taskBlock('task-card')}
      </div>`;
  }

  private bankChip() {
    return `<div class="bank-chip">${ICON_COIN}<b>${money(this.career.bank)}</b><span class="total-stars">${svg(STAR, 'star on')}${this.career.totalStars}</span></div>`;
  }

  private districtChip() {
    const d = this.career.district;
    return `<button class="district-chip" data-act="districts">${ICON_PIN}<span class="dname">${dname(d)}</span>${stars(this.career.stars(d))}<span class="dchange">${t('change')} ›</span></button>`;
  }

  // ------------------------------------------------------------ screens
  show(name: ScreenName) {
    // the daily bonus greets the player once per session on the start screen
    // not in a player's very first session: they should drive before any popup
    if (name === 'start' && !this.dailyShown && this.returning && this.career.dailyAvailable()) {
      this.dailyShown = true;
      name = 'daily';
    }
    this.current = name;
    this.root.classList.toggle('hidden', name === 'none');
    this.root.dataset.screen = name;
    const touch = device.touch;
    const district = this.career.district;
    const best = this.scores.best(settings.roundMinutes, district.id);
    const minutes = `<div class="minutes"><span>${t('roundLength')}</span><div class="segs">${rules.roundMinutes
      .map((m) => `<button class="seg ${settings.roundMinutes === m ? 'on' : ''}" data-act="minutes" data-m="${m}">${m} ${t('min')}</button>`)
      .join('')}</div></div>`;
    switch (name) {
      case 'start':
        this.root.innerHTML = `
          ${this.bankChip()}
          <div class="panel start">
            ${LOGO}
            <button class="btn big" data-act="play">${t('drive')}</button>
            ${this.districtChip()}
            ${minutes}
            <div class="row">
              <button class="btn small" data-act="garage">${t('garage')}</button>
              <button class="btn small lb-btn" data-act="leaderboard">${t('leaderboard')}</button>
              <button class="btn small" data-act="settings">${t('settings')}</button>
            </div>
            ${this.taskBlock('task-line')}
            <div class="hint">${t('goal')}<br>${t(touch ? 'controlsHintTouch' : 'controlsHint')}<br>${touch ? '' : t('mouseHint') + '<br>'}${t(touch ? 'driftHintTouch' : 'driftHint')}</div>
          </div>
          ${this.boardCard()}`;
        break;
      case 'daily': {
        const a = this.career.dailyAvailable() ?? { streak: this.career.streak, amount: 0 };
        const days = careerConfig.dailyBonus
          .map((v, i) => `<div class="day ${i + 1 < a.streak ? 'past' : i + 1 === a.streak ? 'today' : ''}"><span>${t('day')} ${i + 1}</span><b>${money(v)}</b></div>`)
          .join('');
        this.root.innerHTML = `
          <div class="panel daily">
            <h1>${t('dailyBonus')}</h1>
            <div class="days">${days}</div>
            <div class="result-money">+${money(a.amount)}</div>
            <button class="btn big" data-act="collect">${t('collect')}</button>
            ${this.hooks.hasAds() ? `<button class="btn ad" data-act="dailyDouble">▶ ${t('doubleDaily')} (${money(a.amount * 2)})</button>` : ''}
            <p class="small-note">${t('dailyHint')}</p>
          </div>`;
        break;
      }
      case 'districts': {
        const total = this.career.totalStars;
        const cards = districts
          .map((d) => {
            const open = this.career.unlocked(d);
            const here = d.id === district.id;
            return `<button class="dcard ${open ? '' : 'locked'} ${here ? 'here' : ''} d-${d.id}" data-act="travel" data-d="${d.id}" ${open ? '' : 'disabled'}>
              <span class="dcard-name">${dname(d)}</span>
              ${open ? stars(this.career.stars(d)) : `<span class="dcard-lock">${ICON_LOCK} ${d.unlockStars} ${t('starsNeeded')}</span>`}
              <span class="dcard-blurb">${t(d.blurb as StringKey)}</span>
              <span class="dcard-rule">${t(`rule_${d.rule}` as StringKey)}</span>
              <span class="dcard-fare">${t('moneyX')} ×${d.moneyFactor}</span>
            </button>`;
          })
          .join('');
        this.root.innerHTML = `
          <div class="panel districts">
            <h1>${t('districts')} <span class="total-stars dark">${svg(STAR, 'star on')}${total}</span></h1>
            <div class="dgrid">${cards}</div>
            <button class="btn" data-act="back">${t('back')}</button>
          </div>`;
        break;
      }
      case 'garage': {
        const c = this.career;
        const ups = UPGRADES.map((u) => {
          const lvl = c.level(u);
          const price = c.upgradePrice(u);
          const pips = Array.from({ length: MAX_LEVEL }, (_, i) => `<i class="${i < lvl ? 'on' : ''}"></i>`).join('');
          const fmt = (v: number) => (u === 'engine' ? `${v} km/h` : u === 'tires' ? `+${v} %` : `+${v} s`);
          const now = fmt(c.upgradeValue(u, lvl));
          const stat = `<span class="stat-l">${t(`${u}_stat` as StringKey)}</span> ${price === null ? `<b>${now}</b>` : `${now} → <b>${fmt(c.upgradeValue(u, lvl + 1))}</b>`}`;
          return `<div class="upg">
              <div class="upg-txt"><b>${t(u)}</b><em class="upg-stat">${stat}</em><div class="pips">${pips}</div></div>
              ${price === null ? `<span class="chip">${t('maxed')}</span>` : `<button class="btn small buy" data-act="upgrade" data-u="${u}" ${c.bank >= price ? '' : 'disabled'}>${money(price)}</button>`}
            </div>`;
        }).join('');
        // looks of every vehicle, the one in use first; a vehicle's looks unlock once it is bought
        const order = [c.car.id, ...cars.map((m) => m.id).filter((id) => id !== c.car.id)];
        const styles = order
          .map((carId) => {
            const hasCar = c.ownsCar(carId);
            const cards = VARIANTS[carId]
              .map((v) => {
                const own = c.ownsStyle(v.id);
                const on = c.car.id === carId && c.look(carId) === v.id;
                const can = hasCar && (own || c.bank >= v.price);
                const tint = v.color === null ? '' : ` style="color:#${v.color.toString(16).padStart(6, '0')}"`;
                return `<button class="paint style ${on ? 'on' : ''}"${tint} data-act="style" data-s="${v.id}" ${own ? '' : 'data-buy="1"'} ${can ? '' : 'disabled'}>
                ${v.silhouette()}
                <span class="pname">${t(`style_${v.id}` as StringKey)}</span>
                <span class="pprice">${on ? t('equipped') : !hasCar ? `🔒 ${money(v.price || carById(carId).price)}` : own ? t('choose') : money(v.price)}</span>
              </button>`;
              })
              .join('');
            return `<div class="look-sec"><h3>${t(`car_${carId}` as StringKey)}${hasCar ? '' : ` <small>${t('lookLocked')}</small>`}</h3><div class="paints styles">${cards}</div></div>`;
          })
          .join('');
        const ads = this.hooks.hasAds();
        const carRows = cars
          .map((m) => {
            const own = c.ownsCar(m.id);
            const on = c.car.id === m.id;
            const can = own || c.bank >= m.price;
            let act: string;
            if (on) act = `<span class="chip-on">${t('equipped')}</span>`;
            else if (own) act = `<button class="btn small" data-act="car" data-c="${m.id}">${t('choose')}</button>`;
            else {
              act = `<button class="btn small buy" data-act="car" data-c="${m.id}" data-buy="1" ${can ? '' : 'disabled'}>${money(m.price)}</button>`;
              if (!can && ads) act += `<button class="btn small ad" data-act="testDrive" data-c="${m.id}">▶ ${t('testDrive')}</button>`;
            }
            return `<div class="car-row ${on ? 'on' : ''} ${own ? '' : 'locked'}">
                ${CAR_ICON[m.id]}
                <div class="car-txt"><b>${t(`car_${m.id}` as StringKey)}</b><span>${t(`carinfo_${m.id}` as StringKey)}</span></div>
                <div class="car-act">${act}</div>
              </div>`;
          })
          .join('');
        const items = this.hooks.shopItems();
        const shop = items
          .map((i) =>
            i.coins
              ? `<button class="btn small buy" data-act="buy" data-p="${i.id}">${ICON_COIN}${money(i.coins)} · ${i.price}</button>`
              : `<button class="btn small buy" data-act="buy" data-p="${i.id}" ${i.owned ? 'disabled' : ''}>${t('removeAds')} · ${i.owned ? t('owned') : i.price}</button>`,
          )
          .join('');
        if (this.garageTab === 'shop' && !items.length) this.garageTab = 'cars';
        const tabs: [GarageTab, string][] = [
          ['cars', t('tabCars')],
          ['tuning', t('tabTuning')],
          ['styles', t('tabStyles')],
        ];
        if (items.length) tabs.push(['shop', t('shop')]);
        const body =
          this.garageTab === 'cars'
            ? carRows
            : this.garageTab === 'tuning'
              ? `${ups}<p class="g-hint">${t('tuningFor')}</p>`
              : this.garageTab === 'styles'
                ? `${styles}<p class="g-hint">${t('stylesFor')}</p>`
                : `<div class="shop">${shop}</div>`;
        const cashAd = ads && this.garageAdsLeft > 0 ? `<button class="btn small ad" data-act="garageCash">▶ +${money(careerConfig.garageAdCash)}</button>` : '';
        this.root.innerHTML = `
          <div class="panel garage">
            <div class="g-head"><button class="btn small g-back" data-act="back">‹ ${t('back')}</button><h1>${t('garage')}</h1><span class="g-bank">${ICON_COIN}${money(c.bank)}</span>${cashAd}</div>
            <div class="g-tabs">${tabs.map(([k, label]) => `<button class="seg ${this.garageTab === k ? 'on' : ''}" data-act="garageTab" data-tab="${k}">${label}</button>`).join('')}</div>
            <div class="g-body">${body}</div>
            <button class="btn g-back-bottom" data-act="back">${t('back')}</button>
          </div>`;
        break;
      }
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
        const goal = r.nextGoal === null ? `<span>${t('allStars')}</span>` : `<span>${t('nextStar')}: <b>${money(r.nextGoal)}</b> / ${settings.roundMinutes} ${t('min')}</span>`;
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
            <div class="progress-row">
              <span class="pdist">${dname(district)}</span>${stars(r.stars, `stars ${r.stars > r.starsBefore ? 'new' : ''}`)}${goal}
            </div>
            <div class="bank-line">${ICON_COIN} +${money(r.banked)} ${t('banked')} · ${t('bank')}: <b>${money(r.bank)}</b></div>
            ${r.unlocked.map((d) => `<div class="unlock">${t('unlockedNew')} <b>${dname(d)}</b></div>`).join('')}
            ${r.allStars ? `<div class="unlock">${t('cityComplete')}</div>` : ''}
            <button class="btn big" data-act="restart">${t('again')}</button>
            <div class="row">
              ${r.canContinue ? `<button class="btn ad" data-act="continue">▶ ${t('continueAd')}</button>` : ''}
              ${r.canDouble && r.money > 0 ? `<button class="btn ad" data-act="double">▶ ${t('doubleAd')}</button>` : ''}
            </div>
            <div class="row">
              <button class="btn small" data-act="garage">${t('garage')}</button>
              <button class="btn small" data-act="menu">${t('mainMenu')}</button>
            </div>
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
            ${isTestBuild() ? `<button class="btn small" data-act="unlockAll">TEST: unlock everything</button>` : ''}
            <button class="btn" data-act="back">${t('back')}</button>
          </div>`;
        break;
      }
      case 'leaderboard': {
        const fmt = new Intl.DateTimeFormat(lang, { day: '2-digit', month: '2-digit' });
        const world = this.boardTab === 'world' && this.hasWorld !== false;
        const rows = this.scores
          .top(settings.roundMinutes, district.id)
          .map((e, i) => `<tr${e === this.result?.entry ? ' class="mine"' : ''}><td>${i + 1}.</td><td>${money(e.money)}</td><td>${e.deliveries} ${ICON_CAB}</td><td>${fmt.format(e.date)}</td></tr>`)
          .join('');
        const tab = (k: 'local' | 'world', label: string) => `<button class="seg ${(world ? 'world' : 'local') === k ? 'on' : ''}" data-act="boardTab" data-tab="${k}">${label}</button>`;
        const tabs = this.hasWorld ? `<div class="segs board-tabs">${tab('local', dname(district))}${tab('world', t('world'))}</div>` : '';
        const popup = this.hooks.worldPopup ? `<button class="btn small" data-act="worldPopup">${t('worldRanking')}</button>` : '';
        this.root.innerHTML = `
          <div class="panel">
            <h1>${t('leaderboard')}</h1>
            ${tabs || `<div class="sub">${dname(district)}</div>`}
            ${minutes}
            <div class="board">${world ? `<p>${t('loading')}</p>` : rows ? `<table class="scores">${rows}</table>` : `<p>${t('noScores')}</p>`}</div>
            ${popup}
            <button class="btn" data-act="back">${t('back')}</button>
          </div>`;
        void this.fillWorld(world);
        break;
      }
      case 'travel':
      case 'none':
        break;
    }
    this.fit();
  }

  /** Menus never scroll: a panel too tall or wide for the screen is zoomed down to fit. */
  fit() {
    const kids = [...this.root.children].filter((k) => !/absolute|fixed/.test(getComputedStyle(k).position)) as HTMLElement[];
    for (const k of kids) k.style.zoom = '';
    if (this.root.classList.contains('hidden') || !kids.length) return;
    const cs = getComputedStyle(this.root);
    const availH = this.root.clientHeight - parseFloat(cs.paddingTop) - parseFloat(cs.paddingBottom);
    const availW = this.root.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight);
    // measured per panel: a centred panel overflows up and down, which scrollHeight does not see
    for (const k of kids) {
      const r = k.getBoundingClientRect();
      const f = Math.min(availH / r.height, availW / r.width);
      if (f < 1) k.style.zoom = String(Math.max(0.4, f * 0.98));
    }
  }

  /** Asks the platform for the global board: shows the tab once one exists, fills it when it is open. */
  private async fillWorld(open: boolean) {
    const m = settings.roundMinutes;
    const list = await this.hooks.worldBoard(m);
    if (this.current !== 'leaderboard' || settings.roundMinutes !== m) return;
    const had = this.hasWorld;
    this.hasWorld = list !== null;
    if (had !== this.hasWorld) {
      if (!this.hasWorld) this.boardTab = 'local';
      this.show('leaderboard');
      return;
    }
    if (!open || !list) return;
    const box = this.root.querySelector('.board');
    if (!box) return;
    const esc = (x: string) => x.replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`);
    box.innerHTML = list.length
      ? `<table class="scores">${list
          .slice(0, 10)
          .map((e) => `<tr><td>${e.rank}.</td><td>${money(e.score)}</td><td colspan="2">${esc(e.name.slice(0, 18))}</td></tr>`)
          .join('')}</table>`
      : `<p>${t('noScores')}</p>`;
    this.fit();
  }
}
