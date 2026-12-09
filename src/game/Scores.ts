import { Save } from './Save';

export interface ScoreEntry {
  money: number;
  deliveries: number;
  date: number;
  /** round length in minutes (entries from before the option are 1-minute rounds) */
  minutes?: number;
  /** district (entries from before districts are Midtown) */
  district?: string;
}

const MAX = 10;

/** Local highscore lists: top 10 by money for each round length. */
export class Scores {
  list: ScoreEntry[] = [];

  constructor() {
    const raw = Save.get<ScoreEntry[]>('scores');
    if (Array.isArray(raw)) this.list = raw.filter((e) => typeof e?.money === 'number');
  }

  /** top 10 for one round length in one district */
  top(minutes: number, district: string) {
    return this.list.filter((e) => (e.minutes ?? 1) === minutes && (e.district ?? 'midtown') === district).slice(0, MAX);
  }

  best(minutes: number, district: string) {
    return this.top(minutes, district)[0]?.money ?? 0;
  }

  /** Best single round over every length and district (the one score sent to YouTube). */
  get overallBest() {
    return this.list.reduce((m, e) => Math.max(m, e.money), 0);
  }

  /** Adds a result and returns it (so it can be updated after "double money"). */
  add(money: number, deliveries: number, minutes: number, district: string): ScoreEntry {
    const e = { money, deliveries, date: Date.now(), minutes, district };
    this.list.push(e);
    this.sortAndSave();
    return e;
  }

  update(e: ScoreEntry, money: number) {
    e.money = money;
    this.sortAndSave();
  }

  private sortAndSave() {
    this.list.sort((a, b) => b.money - a.money);
    const kept = new Map<string, number>();
    this.list = this.list.filter((e) => {
      const k = `${e.district ?? 'midtown'}:${e.minutes ?? 1}`;
      const n = (kept.get(k) ?? 0) + 1;
      kept.set(k, n);
      return n <= MAX;
    });
    Save.write({ scores: this.list });
  }
}
