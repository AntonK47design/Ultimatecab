import { Save } from './Save';

export type Quality = 'low' | 'medium' | 'high';

export interface GameSettings {
  vibration: boolean;
  quality: Quality;
  /** round length in minutes (see rules.roundMinutes) */
  roundMinutes: number;
}

/** Game settings other than audio (audio volumes live in AudioEngine). Filled from the save at startup. */
export const settings: GameSettings = { roundMinutes: 1, vibration: true, quality: (navigator.hardwareConcurrency ?? 8) <= 4 ? 'medium' : 'high' };

/** Apply saved settings (called once after the save is loaded). */
export function loadSettings() {
  const saved = Save.get<Partial<GameSettings>>('settings');
  if (saved && typeof saved === 'object') Object.assign(settings, saved);
}

export function saveSettings() {
  Save.write({ settings: { ...settings } });
}

export function vibrate(pattern: number | number[]) {
  if (settings.vibration && 'vibrate' in navigator) navigator.vibrate(pattern);
}

/** Max device pixel ratio per quality level. */
export const qualityPixelRatio: Record<Quality, number> = { low: 1, medium: 1.5, high: 2 };
