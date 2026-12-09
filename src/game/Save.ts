import type { Platform } from '../platform/Platform';

/** Keys of everything the game keeps between sessions. */
export const SAVE_KEYS = ['settings', 'scores', 'audio', 'progress'] as const;
export type SaveKey = (typeof SAVE_KEYS)[number];

let platform: Platform | null = null;
const data: Partial<Record<SaveKey, unknown>> = {};

/**
 * Save data through the platform (Playgama Bridge storage, with cloud saves where the
 * portal has them). Everything is read once at startup; writes happen only on real changes.
 */
export const Save = {
  async init(p: Platform) {
    platform = p;
    Object.assign(data, await p.load([...SAVE_KEYS]));
  },

  get<T>(key: SaveKey): T | undefined {
    return data[key] as T | undefined;
  },

  /** Store changed values (one storage call for all of them). */
  write(values: Partial<Record<SaveKey, unknown>>) {
    Object.assign(data, values);
    void platform?.save(values);
  },
};
