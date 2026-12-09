/**
 * In-app products (Bridge payments). Prices and titles live in each platform's dashboard under the
 * same ids; the shop only appears when the platform's catalog actually lists a product.
 */
export interface ShopProduct {
  id: string;
  kind: 'permanent' | 'consumable';
  coins: number;
}
/**
 * Off for now: the game sells nothing. To sell again, list products here, e.g.
 * { id: 'remove_ads', kind: 'permanent', coins: 0 } or { id: 'coins_small', kind: 'consumable', coins: 2000 },
 * add the same ids under "payments" in public/playgama-bridge-config.json and create them in each dashboard.
 */
export const shopProducts: ShopProduct[] = [];
export type ProductId = string;
