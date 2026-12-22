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

function quoteTrade({ shop, mode, offerIndex, consumableOffer, saleItem }: ShopSelection) {
  const offer = (consumableOffer ? shop.consumableOffers : shop.offers)[offerIndex];
  const id = mode === 'buy' ? offer?.item : saleItem;

  const consumable = readConsumable(id);
  const sold = mode === 'buy' && offer?.sold === true;
  if (consumable) {
    const price = mode === 'buy' ? consumableBuyPrice(consumable.id) : consumableSellPrice(consumable.id);
    const command: ShopTrade =
      mode === 'buy'
        ? { type: 'buyConsumable', shop: shop.kind, offerIndex }
        : { type: 'sellConsumable', shop: shop.kind, item: consumable.id };
    return { consumable, gear: null, price, command, sold };
  }
  const gear = readGear(id);
  if (!gear) return null;
  const price = mode === 'buy' ? buyPrice(shop, offerIndex) : sellPrice(gear.id);
  const command: ShopTrade =
    mode === 'buy'
      ? { type: 'buyGear', shop: shop.kind, offerIndex }
      : { type: 'sellGear', shop: shop.kind, item: gear.id };
  return { gear, consumable: null, price, command, sold };
}

export function shopViewModel(selection: ShopSelection) {
  const quote = quoteTrade(selection);
  if (!quote) return null;
  const { mode, gold } = selection;
  const { price, ...trade } = quote;
  const balance = BigInt(gold);
  const total = mode === 'buy' ? balance - BigInt(price) : balance + BigInt(price);
  const affordable = total >= 0n;
  const balanceText =
    mode === 'sell'
      ? `After sale · ${total} gold`
      : affordable
        ? `After purchase · ${total} gold`
        : `Short by ${-total} gold`;
  const buttonLabel = trade.sold
    ? 'Sold out'
    : !affordable
      ? `Need ${price} gold`
      : `${mode === 'buy' ? 'Buy' : 'Sell'} for ${price} gold`;
  return { ...trade, affordable, balanceText, buttonLabel };
}
