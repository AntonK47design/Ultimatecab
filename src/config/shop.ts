/**
 * In-app products (Bridge payments). Prices and titles live in each platform's dashboard under the
 * same ids; the shop only appears when the platform's catalog actually lists a product.
 */
export const shopProducts = [
  { id: 'remove_ads', kind: 'permanent' as const, coins: 0 },
  { id: 'coins_small', kind: 'consumable' as const, coins: 2000 },
  { id: 'coins_large', kind: 'consumable' as const, coins: 6000 },
];
export type ProductId = (typeof shopProducts)[number]['id'];
