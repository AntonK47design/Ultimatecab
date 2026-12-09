import type {} from '@playgama/bridge/global';
import { setAnalyticsSender } from './analytics';

/**
 * Common platform interface. The game talks only to this; `BridgePlatform` maps it to the
 * Playgama Bridge SDK, which in turn covers Playgama, YouTube Playables and the other portals.
 */
export interface Platform {
  readonly name: string;
  /** Initialise the SDK. Must finish before the game loads anything. */
  init(): Promise<void>;
  /** Loading progress 0..100 while the game loads (platform loader). */
  loadingProgress(percent: number): void;
  /** First playable frame is on screen. */
  gameReady(): void;
  /** Language chosen on the platform (ISO 639-1). */
  readonly language: string;
  /** 'desktop' | 'mobile' | 'tablet' | 'tv' */
  readonly deviceType: string;
  /** Platform audio state at startup (false: start muted). */
  readonly audioEnabled: boolean;
  /** Called by the platform when audio must be muted (ads, platform setting). */
  onAudioChange(cb: (enabled: boolean) => void): void;
  /** Called by the platform when the game must pause (ads, tab switch, overlays). */
  onPauseChange(cb: (paused: boolean) => void): void;
  /** Lifecycle messages for platform analytics. */
  message(m: 'level_started' | 'level_completed' | 'level_paused' | 'level_resumed' | 'in_game_loading_started' | 'in_game_loading_stopped'): void;
  /** Banner on idle screens (menus, results) where the platform has banners; hidden while driving. */
  setBanner(visible: boolean): void;

  // --- save data (the only persistence the game uses)
  load(keys: string[]): Promise<Record<string, unknown>>;
  save(values: Record<string, unknown>): Promise<void>;

  // --- ads
  /** Whether rewarded ads can be offered at all. */
  readonly hasRewardedAds: boolean;
  /** Show a rewarded ad; resolves true only when it was watched to the end. */
  showRewardedAd(placement: string): Promise<boolean>;
  /** Interstitial at a natural pause; the SDK decides whether it is shown. */
  showInterstitial(placement: string): void;

  // --- leaderboards
  /** 'not_available' | 'in_game' | 'native' | 'native_popup' */
  readonly leaderboardType: string;
  submitScore(leaderboard: string, score: number): void;
  showLeaderboardPopup(leaderboard: string): void;
  /** Global entries (only when leaderboardType is 'in_game'); null when unavailable. */
  leaderboardEntries(leaderboard: string): Promise<BoardEntry[] | null>;

  // --- payments
  readonly paymentsSupported: boolean;
  paymentsCatalog(): Promise<{ id: string; price: string }[]>;
  /** ids of active purchases (permanent ones, and consumables not consumed yet) */
  paymentsPurchases(): Promise<string[]>;
  /** true when the purchase went through */
  paymentsPurchase(id: string): Promise<boolean>;
  paymentsConsume(id: string): Promise<void>;
  /** "Remove ads" bought: no interstitials and no banners (rewarded videos stay, they are the player's choice). */
  setNoAds(on: boolean): void;
}

export interface BoardEntry {
  name: string;
  score: number;
  rank: number;
}

type Bridge = typeof globalThis.bridge;

/** Playgama Bridge SDK. Outside a portal it runs on the SDK's mock platform. */
export class BridgePlatform implements Platform {
  private b!: Bridge;
  private fakeAds = false;

  get name() {
    return this.b?.platform.id ?? 'bridge';
  }

  async init() {
    const b = window.bridge;
    if (!b) throw new Error('Playgama Bridge runtime missing');
    this.b = b;
    await b.initialize();
    // on our own website (no portal) the SDK's mock platform has no ads: keep a fake break for testing the flow
    this.fakeAds = b.platform.id === 'mock';
    if (b.analytics) setAnalyticsSender((e, d) => b.analytics.send(e, d));
  }

  loadingProgress(percent: number) {
    this.b.setGameLoadingProgress(Math.max(0, Math.min(100, Math.round(percent))));
  }

  gameReady() {
    this.b.platform.sendMessage('game_ready');
  }

  get language() {
    return this.b.platform.language ?? 'en';
  }

  get deviceType() {
    return this.b.device.type ?? 'desktop';
  }

  get audioEnabled() {
    return this.b.platform.isAudioEnabled !== false;
  }

  onAudioChange(cb: (enabled: boolean) => void) {
    this.b.platform.on(this.b.EVENT_NAME.AUDIO_STATE_CHANGED, (on: boolean) => cb(on));
  }

  onPauseChange(cb: (paused: boolean) => void) {
    this.b.platform.on(this.b.EVENT_NAME.PAUSE_STATE_CHANGED, (p: boolean) => cb(p));
  }

  message(m: 'level_started' | 'level_completed' | 'level_paused' | 'level_resumed' | 'in_game_loading_started' | 'in_game_loading_stopped') {
    this.b.platform.sendMessage(m);
  }

  private noAds = false;
  setNoAds(on: boolean) {
    this.noAds = on;
    if (on) this.setBanner(false);
  }

  get paymentsSupported() {
    return !!this.b.payments?.isSupported;
  }

  async paymentsCatalog() {
    const list = await this.b.payments.getCatalog();
    return (list ?? []).map((c) => ({ id: String(c.id), price: String(c.price ?? (c.priceValue !== undefined ? `${c.priceValue} ${c.priceCurrencyCode ?? ''}` : '')).trim() }));
  }

  async paymentsPurchases() {
    const list = await this.b.payments.getPurchases();
    return (list ?? []).map((p) => String(p.id));
  }

  async paymentsPurchase(id: string) {
    const p = await this.b.payments.purchase(id);
    return !!p;
  }

  async paymentsConsume(id: string) {
    await this.b.payments.consumePurchase(id);
  }

  private bannerOn = false;
  setBanner(visible: boolean) {
    const ad = this.b.advertisement;
    if (this.noAds) visible = false;
    if (!ad.isBannerSupported || visible === this.bannerOn) return;
    this.bannerOn = visible;
    try {
      if (visible) ad.showBanner('bottom', 'menu');
      else ad.hideBanner();
    } catch (e) {
      console.warn('banner failed', e);
    }
  }

  async load(keys: string[]) {
    const out: Record<string, unknown> = {};
    try {
      const data = (await this.b.storage.get(keys)) as unknown[];
      keys.forEach((k, i) => {
        const v = data?.[i];
        if (v === null || v === undefined || v === '') return;
        try {
          out[k] = typeof v === 'string' ? JSON.parse(v) : v;
        } catch {
          out[k] = v;
        }
      });
    } catch (e) {
      console.warn('storage.get failed', e);
    }
    return out;
  }

  async save(values: Record<string, unknown>) {
    const keys = Object.keys(values);
    try {
      await this.b.storage.set(
        keys,
        keys.map((k) => JSON.stringify(values[k])),
      );
    } catch (e) {
      console.warn('storage.set failed', e);
    }
  }

  get hasRewardedAds() {
    return this.fakeAds || this.b.advertisement.isRewardedSupported;
  }

  showRewardedAd(placement: string): Promise<boolean> {
    if (this.fakeAds) return fakeAdBreak();
    const ad = this.b.advertisement;
    return new Promise((resolve) => {
      let rewarded = false;
      const onState = (state: string) => {
        if (state === 'rewarded') rewarded = true;
        if (state === 'closed' || state === 'failed') {
          ad.off(this.b.EVENT_NAME.REWARDED_STATE_CHANGED, onState);
          resolve(rewarded);
        }
      };
      ad.on(this.b.EVENT_NAME.REWARDED_STATE_CHANGED, onState);
      ad.showRewarded(placement);
    });
  }

  showInterstitial(placement: string) {
    if (this.fakeAds || this.noAds) return;
    this.b.advertisement.showInterstitial(placement);
  }

  get leaderboardType() {
    return this.b.leaderboards.type ?? 'not_available';
  }

  submitScore(leaderboard: string, score: number) {
    if (this.leaderboardType === 'not_available') return;
    this.b.leaderboards.setScore(leaderboard, Math.round(score)).catch((e: unknown) => console.warn('setScore failed', e));
  }

  async leaderboardEntries(leaderboard: string): Promise<BoardEntry[] | null> {
    if (this.leaderboardType !== 'in_game') return null;
    try {
      const list = (await this.b.leaderboards.getEntries(leaderboard)) as unknown as { name?: string; score?: number; rank?: number }[];
      return (list ?? []).map((e, i) => ({ name: String(e.name || 'Driver'), score: Number(e.score) || 0, rank: Number(e.rank) || i + 1 }));
    } catch (e) {
      console.warn('getEntries failed', e);
      return null;
    }
  }

  showLeaderboardPopup(leaderboard: string) {
    if (this.leaderboardType === 'native_popup') this.b.leaderboards.showNativePopup(leaderboard).catch(() => undefined);
  }
}

/** Local stand-in for an ad: a short "AD" veil, so the reward flow can be tried on the website. */
async function fakeAdBreak() {
  const veil = document.createElement('div');
  veil.className = 'fake-ad';
  veil.textContent = 'AD';
  document.body.appendChild(veil);
  await new Promise((r) => setTimeout(r, 1200));
  veil.remove();
  return true;
}
