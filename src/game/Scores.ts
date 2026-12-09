export interface ScoreEntry {
  money: number;
  deliveries: number;
  date: number;
}

const KEY = 'yellowrush.scores';
const MAX = 10;

/** Local highscore list (top 10 by money). */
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

  get best() {
    return this.list[0]?.money ?? 0;
  }

  /** Adds a result and returns it (so it can be updated after "double money"). */
  add(money: number, deliveries: number): ScoreEntry {
    const e = { money, deliveries, date: Date.now() };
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
    this.list = this.list.slice(0, MAX);
    try {
      localStorage.setItem(KEY, JSON.stringify(this.list));
    } catch {
      /* storage may be blocked */
    }
  }
}
