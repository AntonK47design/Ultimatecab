/**
 * Common platform interface (Playgama Bridge, YouTube Playables).
 * Milestone 1 ships only the local implementation; the SDK adapters follow in milestone 4.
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
}

export class LocalPlatform implements Platform {
  readonly name = 'local';
  async init() {}
  gameReady() {}
  onAudioChange() {}
  onPauseChange() {}
}
