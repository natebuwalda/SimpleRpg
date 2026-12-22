import {
  consumableBuyPrice,
  consumableSellPrice,
  readConsumable,
  type ConsumableId,
} from '../game/consumables';
import { readGear, type GearId } from '../game/gear';
import { buyPrice, sellPrice, type Shop } from '../game/shops';
import type { ShopTrade } from '../game/shop-transactions';

interface ShopSelection {
  readonly shop: Shop;
  readonly gold: string;
  readonly mode: 'buy' | 'sell';
  readonly offerIndex: number;
  readonly consumableOffer: boolean;
  readonly saleItem?: GearId | ConsumableId;
}

export function shopViewModel({ shop, gold, mode, offerIndex, consumableOffer, saleItem }: ShopSelection) {
  const offer = (consumableOffer ? shop.consumableOffers : shop.offers)[offerIndex];
  const id = mode === 'buy' ? offer?.item : saleItem;
  const gear = readGear(id);
  const consumable = readConsumable(id);
  let command: ShopTrade;
  let price: number;
  if (consumable) {
    price = mode === 'buy' ? consumableBuyPrice(consumable.id) : consumableSellPrice(consumable.id);
    command =
      mode === 'buy'
        ? { type: 'buyConsumable', shop: shop.kind, offerIndex }
        : { type: 'sellConsumable', shop: shop.kind, item: consumable.id };
  } else if (gear) {
    price = mode === 'buy' ? buyPrice(shop, offerIndex) : sellPrice(gear.id);
    command =
      mode === 'buy'
        ? { type: 'buyGear', shop: shop.kind, offerIndex }
        : { type: 'sellGear', shop: shop.kind, item: gear.id };
  } else return null;
  const sold = mode === 'buy' && offer?.sold === true;
  const balance = BigInt(gold);
  const total = mode === 'buy' ? balance - BigInt(price) : balance + BigInt(price);
  const affordable = total >= 0n;
  const balanceText =
    mode === 'sell'
      ? `After sale · ${total} gold`
      : affordable
        ? `After purchase · ${total} gold`
        : `Short by ${-total} gold`;
  const buttonLabel = sold
    ? 'Sold out'
    : !affordable
      ? `Need ${price} gold`
      : `${mode === 'buy' ? 'Buy' : 'Sell'} for ${price} gold`;
  return { gear, consumable, sold, affordable, balanceText, buttonLabel, command };
}
