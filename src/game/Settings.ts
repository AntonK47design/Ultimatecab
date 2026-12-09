export type Quality = 'low' | 'medium' | 'high';

export interface GameSettings {
  vibration: boolean;
  quality: Quality;
  /** round length in minutes (see rules.roundMinutes) */
  roundMinutes: number;
}

const KEY = 'yellowrush.settings';

function load(): GameSettings {
  const def: GameSettings = { roundMinutes: 1, vibration: true, quality: (navigator.hardwareConcurrency ?? 8) <= 4 ? 'medium' : 'high' };
  try {
    return { ...def, ...JSON.parse(localStorage.getItem(KEY) ?? '{}') };
  } catch {
    return def;
  }
}

/** Game settings other than audio (audio volumes live in AudioEngine). */
export const settings = load();

export function saveSettings() {
  try {
    localStorage.setItem(KEY, JSON.stringify(settings));
  } catch {
    /* storage may be blocked */
  }
}

export function vibrate(pattern: number | number[]) {
  if (settings.vibration && 'vibrate' in navigator) navigator.vibrate(pattern);
}

/** Max device pixel ratio per quality level. */
export const qualityPixelRatio: Record<Quality, number> = { low: 1, medium: 1.5, high: 2 };
