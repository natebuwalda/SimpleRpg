import type { GearRarity } from './affixes';
import { MAX_GEAR_TIER } from './gear';

export const POTION_KINDS = ['health-potion', 'resource-potion'] as const;
export const ELIXIR_KINDS = ['prowess-elixir', 'cunning-elixir', 'resistance-elixir'] as const;
type ConsumableKind = (typeof POTION_KINDS)[number] | (typeof ELIXIR_KINDS)[number];
export type ConsumableId = `${ConsumableKind}:${GearRarity}:${number}`;
export type ConsumableInventory = Partial<Record<ConsumableId, number>>;
export type ConsumableOffer = { item: ConsumableId; sold: boolean };
export type ActiveElixir = { item: ConsumableId; remaining: number };

const RARITY_BONUS = { common: 1, rare: 2, epic: 3 } as const;
const ATTRIBUTES = {
  'prowess-elixir': 'prowess',
  'cunning-elixir': 'cunning',
  'resistance-elixir': 'resistance',
} as const;
const STARTER_HEALTH_POTION = 'health-potion:common:1' as const;

export function readConsumable(value: unknown) {
  if (typeof value !== 'string') return null;
  const [kind, rawRarity, rawTier, extra] = value.split(':');
  if (extra !== undefined || !Object.hasOwn(RARITY_BONUS, rawRarity) || !/^[1-9][0-9]*$/.test(rawTier ?? ''))
    return null;
  const rarity = rawRarity as GearRarity;
  const tier = Number(rawTier);
  if (tier > MAX_GEAR_TIER || String(tier) !== rawTier) return null;
  const bonus = RARITY_BONUS[rarity];
  const base = { id: value as ConsumableId, tier, rarity, bonus };
  if (kind === 'health-potion') return { ...base, kind, amount: tier + bonus } as const;
  if (kind === 'resource-potion') return { ...base, kind, amount: tier, victories: 4 - bonus } as const;
  if (!Object.hasOwn(ATTRIBUTES, kind)) return null;
  return {
    ...base,
    kind: 'elixir',
    attribute: ATTRIBUTES[kind as keyof typeof ATTRIBUTES],
    amount: bonus,
    victories: 1 + tier,
  } as const;
}

export function parseConsumableInventory(value: unknown): ConsumableInventory | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  const inventory: ConsumableInventory = {};
  for (const [id, count] of Object.entries(value)) {
    const item = readConsumable(id);
    if (!item || typeof count !== 'number' || !Number.isSafeInteger(count) || count < 1) return null;
    inventory[item.id] = count;
  }
  return inventory;
}

export function starterConsumables(): ConsumableInventory {
  return { [STARTER_HEALTH_POTION]: 2 };
}

export function consumableSellPrice(id: ConsumableId): number {
  const { tier, bonus } = readConsumable(id)!;
  return tier * bonus;
}

export function consumableBuyPrice(id: ConsumableId): number {
  return 3 * consumableSellPrice(id);
}
