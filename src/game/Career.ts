import { carById, cars, type CarId, type CarModel } from '../config/cars';
import { careerConfig as cc, MAX_LEVEL, UPGRADES, type UpgradeId } from '../config/career';
import { districts, districtById, type District, type DistrictId } from '../config/districts';
import { Save } from './Save';
import { vehicleConfig } from '../config/vehicle';
import { cabDesignById, defaultCab, type CabStyleId } from '../vehicle/cabDesigns';
import { allVariants, defaultLook, findVariant, VARIANTS } from '../vehicle/variants';

/** top speed from vehicle.ts before any garage vehicle or upgrade touches it (m/s) */
const BASE_TOP_SPEED = vehicleConfig.maxSpeed;

export type ChallengeKind = 'deliveries' | 'money' | 'jump' | 'drift' | 'nearMiss' | 'districtMoney' | 'cakes' | 'sights' | 'naps';

export interface Challenge {
  day: string;
  kind: ChallengeKind;
  target: number;
  district?: DistrictId;
  done: boolean;
}

interface CareerData {
  bank: number;
  earned: number;
  district: DistrictId;
  /** best money per round minute in each district */
  bestRate: Partial<Record<DistrictId, number>>;
  upgrades: Record<UpgradeId, number>;
  /** looks bought (all vehicles, see variants.ts), the yellow cab's body style and the others' looks in use */
  styles: string[];
  style: string;
  looks: Partial<Record<CarId, string>>;
  /** paint jobs bought in earlier versions (refunded once, then ignored) */
  paints?: string[];
  paint?: string;
  paintsRefunded?: boolean;
  cars: string[];
  car: string;
  daily: { day: string; streak: number };
  challenge: Challenge | null;
}

const fresh = (): CareerData => ({
  bank: 0,
  earned: 0,
  district: 'midtown',
  bestRate: {},
  upgrades: { engine: 0, tires: 0, meter: 0 },
  styles: [defaultCab],
  style: defaultCab,
  looks: {},
  paintsRefunded: true,
  cars: ['cab'],
  car: 'cab',
  daily: { day: '', streak: 0 },
  challenge: null,
});

/** Local calendar day, e.g. "2026-12-09". */
export function today(d = new Date()) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function dayIndex(day: string) {
  const [y, m, d] = day.split('-').map(Number);
  return Math.round(Date.UTC(y, m - 1, d) / 86400000);
}

/**
 * Career progress, saved in the 'progress' key (next to the tutorial flag):
 * money banked from every round, stars per district (from the best money per minute),
 * garage upgrades, vehicles and cab body styles, the daily bonus streak and the daily task.
 */
export class Career {
  private d: CareerData = fresh();

  constructor() {
    const raw = Save.get<Partial<CareerData>>('progress');
    if (raw && typeof raw === 'object') {
      const f = fresh();
      this.d = { ...f, ...raw, upgrades: { ...f.upgrades, ...(raw.upgrades ?? {}) }, daily: { ...f.daily, ...(raw.daily ?? {}) }, looks: { ...(raw.looks ?? {}) } } as CareerData;
      if (!Array.isArray(this.d.styles) || !this.d.styles.includes(defaultCab)) this.d.styles = [defaultCab, ...(Array.isArray(this.d.styles) ? this.d.styles : [])];
      if (!this.d.styles.includes(this.d.style)) this.d.style = defaultCab;
      // paint jobs became body styles: give back what was spent on paints, once
      if (!raw.paintsRefunded) {
        const spent = (Array.isArray(raw.paints) ? raw.paints : []).reduce((s, p) => s + (cc.legacyPaintPrices[p] ?? 0), 0);
        this.d.bank += spent;
        this.d.paintsRefunded = true;
        this.refunded = spent;
        if (spent > 0) this.save();
      }
      if (!Array.isArray(this.d.cars) || !this.d.cars.includes('cab')) this.d.cars = ['cab', ...(this.d.cars ?? [])];
      if (!this.d.cars.includes(this.d.car)) this.d.car = 'cab';
    }
    if (!this.unlocked(this.district)) this.d.district = 'midtown';
  }

  private save() {
    Save.write({ progress: { ...(Save.get<object>('progress') ?? {}), ...this.d } });
  }

  /** Test builds only: every district (3 stars), car, body style and upgrade, plus spending money. */
  unlockAll() {
    for (const d of districts) this.d.bestRate[d.id] = Math.max(this.d.bestRate[d.id] ?? 0, d.starGoals[2]);
    for (const u of UPGRADES) this.d.upgrades[u] = MAX_LEVEL;
    this.d.styles = allVariants().map((v) => v.id);
    this.d.cars = cars.map((c) => c.id);
    this.d.bank += 100000;
    this.save();
  }

  // ------------------------------------------------------------ bank
  get bank() {
    return this.d.bank;
  }

  addMoney(m: number) {
    if (m <= 0) return;
    this.d.bank += m;
    this.d.earned += m;
    this.save();
  }

  private spend(price: number) {
    if (this.d.bank < price) return false;
    this.d.bank -= price;
    return true;
  }

  // ------------------------------------------------------------ districts
  get district(): District {
    return districtById(this.d.district);
  }

  setDistrict(id: DistrictId) {
    if (!this.unlocked(districtById(id))) return false;
    this.d.district = id;
    this.save();
    return true;
  }

  stars(d: District) {
    const rate = this.d.bestRate[d.id] ?? 0;
    return d.starGoals.filter((g) => rate >= g).length;
  }

  get totalStars() {
    return districts.reduce((a, d) => a + this.stars(d), 0);
  }

  unlocked(d: District) {
    return this.totalStars >= d.unlockStars;
  }

  /** Records a finished round; returns stars before/after and districts that just unlocked. */
  recordRound(money: number, minutes: number, bankAmount = money) {
    const d = this.district;
    const starsBefore = this.stars(d);
    const lockedBefore = districts.filter((x) => !this.unlocked(x));
    const rate = money / Math.max(1, minutes);
    if (rate > (this.d.bestRate[d.id] ?? 0)) this.d.bestRate[d.id] = Math.round(rate);
    if (bankAmount > 0) this.addMoney(bankAmount);
    else this.save();
    return { starsBefore, starsAfter: this.stars(d), unlockedNow: lockedBefore.filter((x) => this.unlocked(x)) };
  }

  /** Money needed in a round of this length for the next star (null = all stars). */
  nextGoal(minutes: number) {
    const d = this.district;
    const s = this.stars(d);
    return s >= 3 ? null : d.starGoals[s] * minutes;
  }

  // ------------------------------------------------------------ garage
  level(u: UpgradeId) {
    return this.d.upgrades[u] ?? 0;
  }

  upgradePrice(u: UpgradeId) {
    const l = this.level(u);
    return l >= MAX_LEVEL ? null : cc.upgradePrices[l];
  }

  /** What an upgrade gives at a level, for the garage: top speed km/h, grip %, seconds per delivery. */
  upgradeValue(u: UpgradeId, lvl: number) {
    if (u === 'engine') return Math.round((this.car.handling.maxSpeed ?? BASE_TOP_SPEED) * (1 + cc.engineSpeedPerLevel * lvl) * 3.6);
    if (u === 'tires') return Math.round(cc.tiresGripPerLevel * lvl * 100);
    return cc.meterSecondsPerLevel * lvl;
  }

  buyUpgrade(u: UpgradeId) {
    const p = this.upgradePrice(u);
    if (p === null || !this.spend(p)) return false;
    this.d.upgrades[u]++;
    this.save();
    return true;
  }

  /** money given back for paint jobs bought in earlier versions (this session, for a notice) */
  refunded = 0;

  /** Body style of the yellow cab. */
  get style(): CabStyleId {
    return cabDesignById(this.d.style).id;
  }

  /** The look in use for a vehicle (variants.ts). */
  look(car: CarId): string {
    if (car === 'cab') return this.style;
    const id = this.d.looks[car];
    return id && VARIANTS[car].some((v) => v.id === id) && this.ownsStyle(id) ? id : defaultLook[car];
  }

  /** Bought, or free with its vehicle. */
  ownsStyle(id: string) {
    return this.d.styles.includes(id) || findVariant(id)?.price === 0;
  }

  /** Buy (if needed) and select a look; its vehicle (which must be owned) becomes the one in use. */
  chooseLook(id: string) {
    const v = findVariant(id);
    if (!v || !this.ownsCar(v.car)) return false;
    if (!this.ownsStyle(id)) {
      if (!this.spend(v.price)) return false;
      this.d.styles.push(id);
    }
    if (v.car === 'cab') this.d.style = id;
    else this.d.looks[v.car] = id;
    this.d.car = v.car;
    this.trial = null;
    this.save();
    return true;
  }

  /** Locked vehicle lent for one round after a rewarded video (not saved). */
  trial: CarId | null = null;

  get car(): CarModel {
    return carById(this.trial ?? this.d.car);
  }

  startTrial(id: CarId) {
    if (this.ownsCar(id)) return false;
    this.trial = id;
    return true;
  }

  /** Ends a test drive; true when one was running (the garage must be re-applied). */
  endTrial() {
    const was = this.trial !== null;
    this.trial = null;
    return was;
  }

  /** Rewarded garage money (not counted as round earnings). */
  addBonus(m: number) {
    this.addMoney(m);
  }

  ownsCar(id: CarId) {
    return this.d.cars.includes(id);
  }

  /** Buy (if needed) and drive a garage vehicle. */
  chooseCar(id: CarId) {
    this.trial = null;
    const c = carById(id);
    if (!this.ownsCar(id)) {
      if (!this.spend(c.price)) return false;
      this.d.cars.push(id);
    }
    this.d.car = id;
    this.save();
    return true;
  }

  // ------------------------------------------------------------ daily bonus
  /** Bonus waiting today (null if already claimed): amount and the streak day it belongs to. */
  dailyAvailable() {
    const t = today();
    if (this.d.daily.day === t) return null;
    const cont = this.d.daily.day && dayIndex(t) - dayIndex(this.d.daily.day) === 1;
    const streak = cont ? this.d.daily.streak + 1 : 1;
    return { streak, amount: cc.dailyBonus[Math.min(streak, cc.dailyBonus.length) - 1] };
  }

  claimDaily(double: boolean) {
    const a = this.dailyAvailable();
    if (!a) return 0;
    this.d.daily = { day: today(), streak: a.streak };
    const amount = a.amount * (double ? 2 : 1);
    this.addMoney(amount);
    return amount;
  }

  get streak() {
    return this.d.daily.streak;
  }

  // ------------------------------------------------------------ daily task
  get challenge(): Challenge {
    const t = today();
    if (this.d.challenge?.day === t) return this.d.challenge;
    // deterministic per day; district tasks only in unlocked districts
    const n = dayIndex(t);
    const open = districts.filter((d) => this.unlocked(d));
    const kinds: ChallengeKind[] = ['deliveries', 'cakes', 'money', 'jump', 'sights', 'drift', 'nearMiss', 'naps', 'districtMoney'];
    const kind = kinds[n % kinds.length];
    const dist = open[(n >> 1) % open.length];
    const target = { deliveries: 5, money: 120, jump: 4, drift: 5, nearMiss: 5, cakes: 3, sights: 2, naps: 2, districtMoney: Math.round(dist.starGoals[0] * 1.2) }[kind];
    this.d.challenge = { day: t, kind, target, district: kind === 'districtMoney' ? dist.id : undefined, done: false };
    this.save();
    return this.d.challenge;
  }

  completeChallenge() {
    const c = this.challenge;
    if (c.done) return false;
    c.done = true;
    this.addMoney(cc.challengeReward);
    return true;
  }
}
