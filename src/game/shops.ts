import { ELIXIR_KINDS, POTION_KINDS, type ConsumableOffer } from './consumables';
import type { GearRarity } from './affixes';
import type { RandomSource } from './dice';
import { baseGearTier, GEAR_SLOTS, GEAR_VARIANTS, readGear, type GearId } from './gear';
import { gearRarityForWave, rollGearItem } from './loot';
import type { Position } from './types';

export const SHOP_LABELS = {
  general: 'General Store',
  traveling: 'Traveling Salesperson',
  'black-market': 'Black Market',
} as const;
export type ShopKind = keyof typeof SHOP_LABELS;
export function isShopKind(value: unknown): value is ShopKind {
  return typeof value === 'string' && Object.hasOwn(SHOP_LABELS, value);
}

export type ShopOffer = { item: GearId; sold: boolean };
export type Shop = {
  kind: ShopKind;
  position: Position;
  offers: ShopOffer[];
  consumableOffers: ConsumableOffer[];
  discountIndex: number | null;
};

const PRICES = {
  common: { sell: 2, buy: 6 },
  rare: { sell: 4, buy: 12 },
  epic: { sell: 6, buy: 18 },
} as const;

export function sellPrice(id: GearId): number {
  const item = readGear(id)!;
  return PRICES[item.rarity].sell * item.tier;
}

export function buyPrice(shop: Shop, offerIndex: number): number {
  const id = shop.offers[offerIndex].item;
  const item = readGear(id)!;
  const price = PRICES[item.rarity].buy * item.tier;
  return shop.discountIndex === offerIndex ? Math.max(sellPrice(id) + 1, Math.floor(price * 0.75)) : price;
}

export function chooseEarlyBlackMarketWave(afterWave: number, rng: RandomSource): number | null {
  const first = Math.max(2, afterWave + 1);
  return first <= 5 ? first + Math.floor(rng() * (6 - first)) : null;
}

export function shopsForWave(
  wave: number,
  startsBiomeBlock: boolean,
  earlyBlackMarketWave: number | null,
  rng: RandomSource,
): ShopKind[] {
  if (wave < 2) return [];
  const shops: ShopKind[] = [];
  if (startsBiomeBlock) shops.push('general');
  if (rng() < 0.2) shops.push('traveling');
  if (wave <= 5 ? wave === earlyBlackMarketWave : rng() < 0.05) shops.push('black-market');
  return shops;
}

export function stockShop(kind: ShopKind, position: Position, wave: number, rng: RandomSource): Shop {
  const tier = baseGearTier(wave);
  const pick = <T>(choices: readonly T[]) => choices[Math.floor(rng() * choices.length)];
  const offers: ShopOffer[] =
    kind === 'general'
      ? GEAR_SLOTS.flatMap((slot) => [
          { item: rollGearItem(slot, pick(GEAR_VARIANTS.slice(0, 3)), tier, 'common', rng), sold: false },
          { item: rollGearItem(slot, pick(GEAR_VARIANTS.slice(3)), tier, 'common', rng), sold: false },
        ])
      : Array.from({ length: 3 }, (_, index) => {
          const slot = pick(GEAR_SLOTS);
          const variant = pick(GEAR_VARIANTS);
          const rarity =
            kind === 'traveling'
              ? gearRarityForWave(wave, rng())
              : index === 2 && rng() < 0.25
                ? 'epic'
                : 'rare';
          return { item: rollGearItem(slot, variant, tier, rarity, rng), sold: false };
        });
  const discountIndex = kind === 'traveling' ? Math.floor(rng() * offers.length) : null;
  const potion = (rarity: GearRarity): ConsumableOffer => ({
    item: `${pick(POTION_KINDS)}:${rarity}:${tier}`,
    sold: false,
  });
  const elixir = (rarity: GearRarity): ConsumableOffer => ({
    item: `${pick(ELIXIR_KINDS)}:${rarity}:${tier}`,
    sold: false,
  });
  const consumableOffers: ConsumableOffer[] =
    kind === 'general'
      ? [
          { item: `health-potion:common:${tier}`, sold: false },
          { item: `health-potion:common:${tier}`, sold: false },
          { item: `resource-potion:common:${tier}`, sold: false },
          elixir('common'),
        ]
      : kind === 'traveling'
        ? [potion(gearRarityForWave(wave, rng())), elixir(gearRarityForWave(wave, rng()))]
        : [potion('rare'), elixir(rng() < 0.25 ? 'epic' : 'rare')];
  return { kind, position, offers, consumableOffers, discountIndex };
}
