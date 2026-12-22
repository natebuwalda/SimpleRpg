import { consumableBuyPrice, consumableSellPrice, readConsumable, type ConsumableId } from './consumables';
import { readGear, type GearId } from './gear';
import { canReachShop } from './shop-placement';
import { buyPrice, sellPrice, type ShopKind } from './shops';
import type { Checkpoint } from './types';

export type ShopTrade =
  | { type: 'buyGear'; shop: ShopKind; offerIndex: number }
  | { type: 'buyConsumable'; shop: ShopKind; offerIndex: number }
  | { type: 'sellGear'; shop: ShopKind; item: GearId }
  | { type: 'sellConsumable'; shop: ShopKind; item: ConsumableId };

type Inventory<T extends string> = Partial<Record<T, number>>;
type Offer<T extends string> = { item: T; sold: boolean };

function purchase<T extends string>(
  offers: Offer<T>[],
  index: number,
  bag: Inventory<T>,
  gold: bigint,
  priceFor: (item: T) => number,
) {
  if (!Number.isSafeInteger(index) || index < 0 || index >= offers.length) return null;
  const { item, sold } = offers[index];
  const price = BigInt(priceFor(item));
  const count = (bag[item] ?? 0) + 1;
  if (sold || gold < price || !Number.isSafeInteger(count)) return null;
  return {
    offers: offers.map((offer, at) => (at === index ? { ...offer, sold: true } : offer)),
    bag: { ...bag, [item]: count },
    gold: (gold - price).toString(),
  };
}

function sell<T extends string>(bag: Inventory<T>, item: T, gold: bigint, price: number) {
  const count = bag[item] ?? 0;
  if (count < 1) return null;
  const next = { ...bag };
  if (count === 1) delete next[item];
  else next[item] = count - 1;
  return { bag: next, gold: (gold + BigInt(price)).toString() };
}

export function applyShopTrade(checkpoint: Checkpoint, trade: ShopTrade): Checkpoint | null {
  const shop = checkpoint.shops.find((shop) => shop.kind === trade.shop);
  if (!shop || !canReachShop(checkpoint.position, shop)) return null;
  const gold = BigInt(checkpoint.gold);
  if (trade.type === 'buyGear') {
    const bought = purchase(shop.offers, trade.offerIndex, checkpoint.inventory, gold, () =>
      buyPrice(shop, trade.offerIndex),
    );
    return (
      bought && {
        ...checkpoint,
        gold: bought.gold,
        inventory: bought.bag,
        shops: checkpoint.shops.map((entry) => (entry === shop ? { ...shop, offers: bought.offers } : entry)),
      }
    );
  }
  if (trade.type === 'buyConsumable') {
    const bought = purchase(
      shop.consumableOffers,
      trade.offerIndex,
      checkpoint.consumables,
      gold,
      consumableBuyPrice,
    );
    return (
      bought && {
        ...checkpoint,
        gold: bought.gold,
        consumables: bought.bag,
        shops: checkpoint.shops.map((entry) =>
          entry === shop ? { ...shop, consumableOffers: bought.offers } : entry,
        ),
      }
    );
  }
  if (trade.type === 'sellGear') {
    const item = readGear(trade.item);
    const sold = item && sell(checkpoint.inventory, item.id, gold, sellPrice(item.id));
    return sold && { ...checkpoint, gold: sold.gold, inventory: sold.bag };
  }
  if (trade.type === 'sellConsumable') {
    const item = readConsumable(trade.item);
    const sold = item && sell(checkpoint.consumables, item.id, gold, consumableSellPrice(item.id));
    return sold && { ...checkpoint, gold: sold.gold, consumables: sold.bag };
  }
  return null;
}
