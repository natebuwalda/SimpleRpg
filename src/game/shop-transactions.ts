import { readGear, type GearId } from './gear';
import { canReachShop } from './shop-placement';
import { buyPrice, sellPrice, type ShopKind } from './shops';
import type { Checkpoint } from './types';

export type ShopTrade =
  | { type: 'buyGear'; shop: ShopKind; offerIndex: number }
  | { type: 'sellGear'; shop: ShopKind; item: GearId };

export function applyShopTrade(checkpoint: Checkpoint, trade: ShopTrade): Checkpoint | null {
  const shopIndex = checkpoint.shops.findIndex(shop => shop.kind === trade.shop);
  const shop = checkpoint.shops[shopIndex];
  if (!shop || !canReachShop(checkpoint.position, shop)) return null;
  const gold = BigInt(checkpoint.gold);
  if (trade.type === 'buyGear') {
    const index = trade.offerIndex;
    if (!Number.isSafeInteger(index) || index < 0 || index >= shop.offers.length) return null;
    const { item, sold } = shop.offers[index];
    const price = BigInt(buyPrice(shop, index));
    const count = (checkpoint.inventory[item] ?? 0) + 1;
    if (sold || gold < price || !Number.isSafeInteger(count)) return null;
    const offers = [...shop.offers];
    offers[index] = { item, sold: true };
    const shops = [...checkpoint.shops];
    shops[shopIndex] = { ...shop, offers };
    return { ...checkpoint, gold: (gold - price).toString(), inventory: { ...checkpoint.inventory, [item]: count }, shops };
  }

  const gear = readGear(trade.item);
  if (!gear) return null;
  const count = checkpoint.inventory[gear.id] ?? 0;
  if (count < 1) return null;
  const inventory = { ...checkpoint.inventory };
  if (count === 1) delete inventory[gear.id];
  else inventory[gear.id] = count - 1;
  return { ...checkpoint, gold: (gold + BigInt(sellPrice(gear.id))).toString(), inventory };
}
