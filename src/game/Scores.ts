export interface ScoreEntry {
  money: number;
  deliveries: number;
  date: number;
  /** round length in minutes (entries from before the option are 1-minute rounds) */
  minutes?: number;
}

const KEY = 'yellowrush.scores';
const MAX = 10;

/** Local highscore lists: top 10 by money for each round length. */
export class Scores {
  list: ScoreEntry[] = [];

  constructor() {
    try {
      const raw = JSON.parse(localStorage.getItem(KEY) ?? '[]');
      if (Array.isArray(raw)) this.list = raw.filter((e) => typeof e?.money === 'number');
    } catch {
      this.list = [];
    }
  }

  /** top 10 for one round length */
  top(minutes: number) {
    return this.list.filter((e) => (e.minutes ?? 1) === minutes).slice(0, MAX);
  }

  best(minutes: number) {
    return this.top(minutes)[0]?.money ?? 0;
  }

  /** Adds a result and returns it (so it can be updated after "double money"). */
  add(money: number, deliveries: number, minutes: number): ScoreEntry {
    const e = { money, deliveries, date: Date.now(), minutes };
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
    const kept = new Map<number, number>();
    this.list = this.list.filter((e) => {
      const n = (kept.get(e.minutes ?? 1) ?? 0) + 1;
      kept.set(e.minutes ?? 1, n);
      return n <= MAX;
    });
    try {
      localStorage.setItem(KEY, JSON.stringify(this.list));
    } catch {
      /* storage may be blocked */
    }
  }
}
