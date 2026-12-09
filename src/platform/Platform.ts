/**
 * Common platform interface (Playgama Bridge, YouTube Playables).
 * Only the local implementation exists so far; the SDK adapters follow in milestone 4.
 */
export interface Platform {
  readonly name: string;
  init(): Promise<void>;
  /** Platform finished loading – hide its loader / report ready. */
  gameReady(): void;
  /** Called by the platform when audio must be muted (ads, platform setting). */
  onAudioChange(cb: (enabled: boolean) => void): void;
  /** Called by the platform when the game must pause (ads, overlays). */
  onPauseChange(cb: (paused: boolean) => void): void;
  /** Whether rewarded ads can be offered at all. */
  readonly hasRewardedAds: boolean;
  /** Show a rewarded ad; resolves true when the reward was earned. */
  showRewardedAd(): Promise<boolean>;
}

/** Local stand-in: "ads" are a short fake break so the flow can be tested. */
export class LocalPlatform implements Platform {
  readonly name = 'local';
  readonly hasRewardedAds = true;
  private pauseCbs: ((p: boolean) => void)[] = [];
  async init() {}
  gameReady() {}
  onAudioChange() {}
  onPauseChange(cb: (p: boolean) => void) {
    this.pauseCbs.push(cb);
  }
  async showRewardedAd() {
    const veil = document.createElement('div');
    veil.className = 'fake-ad';
    veil.textContent = 'AD';
    document.body.appendChild(veil);
    await new Promise((r) => setTimeout(r, 1200));
    veil.remove();
    return true;
  }
}
