import { shopProducts, type ProductId } from '../config/shop';
import type { Platform } from '../platform/Platform';
import { track } from '../platform/analytics';
import type { Career } from './Career';

export interface ShopItem {
  id: ProductId;
  price: string;
  coins: number;
  owned: boolean;
}

/**
 * Remove-ads and coin packs through the platform's payments. Pending consumables (connection lost
 * mid-purchase) are granted and consumed on start, as the Bridge docs require.
 */
export class Shop {
  items: ShopItem[] = [];
  noAds = false;

  constructor(
    private platform: Platform,
    private career: Career,
  ) {}

  async init() {
    if (!this.platform.paymentsSupported) return;
    try {
      const [catalog, purchases] = await Promise.all([this.platform.paymentsCatalog(), this.platform.paymentsPurchases()]);
      for (const id of purchases) await this.grant(id, false);
      this.items = shopProducts
        .map((p) => {
          const c = catalog.find((x) => x.id === p.id);
          return c ? { id: p.id, price: c.price, coins: p.coins, owned: p.kind === 'permanent' && this.noAds } : null;
        })
        .filter((x): x is ShopItem => x !== null);
    } catch (e) {
      console.warn('shop init failed', e);
      this.items = [];
    }
  }

  async buy(id: ProductId) {
    try {
      const ok = await this.platform.paymentsPurchase(id);
      if (!ok) return false;
      await this.grant(id, true);
      track('iap_purchased', { item_id: id });
      return true;
    } catch (e) {
      console.warn('purchase failed', e);
      return false;
    }
  }

  private async grant(id: string, fresh: boolean) {
    const p = shopProducts.find((x) => x.id === id);
    if (!p) return;
    if (p.kind === 'permanent') {
      this.noAds = true;
      this.platform.setNoAds(true);
      const item = this.items.find((x) => x.id === id);
      if (item) item.owned = true;
      return;
    }
    this.career.addBonus(p.coins);
    await this.platform.paymentsConsume(id).catch(() => undefined);
    if (!fresh) track('iap_restored', { item_id: id });
  }
}
