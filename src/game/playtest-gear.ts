import {
  baseGearTier,
  GEAR_VARIANTS,
  WEAPON_TYPES,
  GEAR_SLOTS,
  readGear,
  starterGear,
  parseGearLoadout,
  type GearId,
  type GearSlot,
  type GearLoadout,
} from './gear';
import type { GearRarity } from './affixes';
import { ELIXIR_KINDS, type ConsumableId, type ConsumableInventory } from './consumables';
import type { SharedCharacterState } from './roster';

export function playtestGearOptions(source: SharedCharacterState, slot: GearSlot, wave: number) {
  const tier = baseGearTier(wave);
  const current = source.equipment[slot];
  const template = readGear(current ?? starterGear(source.character.classId)[slot])!;
  const prefix = template.slot === 'weapon' ? 'weapon:' + template.weaponType : 'armor';
  const suffix = template.rarity === 'common' ? '' : ':' + template.rarity + ':' + template.affixes.join(',');
  const scaled = readGear([prefix, template.variant, Math.max(tier, template.tier)].join(':') + suffix)!.id;
  const common: GearId[] =
    slot === 'weapon'
      ? WEAPON_TYPES.flatMap((type) =>
          GEAR_VARIANTS.map((variant) => `weapon:${type}:${variant}:${tier}` as const),
        )
      : GEAR_VARIANTS.map((variant) => `armor:${variant}:${tier}` as const);
  return { scaled, current, common };
}

export function equipPlaytestCopy(source: SharedCharacterState, wave: number, loadout: GearLoadout) {
  const equipment = parseGearLoadout(loadout);
  if (!equipment) return null;
  const inventory = { ...source.inventory };
  for (const slot of GEAR_SLOTS) {
    const item = equipment[slot];
    const { scaled, current, common } = playtestGearOptions(source, slot, wave);
    if (item === current) continue;
    if (!item || (item !== scaled && !common.includes(item))) return null;
    // Spawn the new item directly, leaving any identical copies in the bag.
    if (current) {
      const count = (inventory[current] ?? 0) + 1;
      if (!Number.isSafeInteger(count)) return null;
      inventory[current] = count;
    }
  }
  return { equipment, inventory };
}

export const PLAYTEST_SUPPLIES = ['rare', 'common', 'epic', 'keep'] as const;
export type PlaytestSupplies = (typeof PLAYTEST_SUPPLIES)[number];
export const PLAYTEST_COUNTS = { health: 5, resource: 3, elixir: 1 } as const;

export function playtestItems(wave: number, rarity: GearRarity) {
  const tier = baseGearTier(wave);
  const health: ConsumableId = `health-potion:${rarity}:${tier}`;
  const resource: ConsumableId = `resource-potion:${rarity}:${tier}`;
  const elixirs = ELIXIR_KINDS.map((kind) => `${kind}:${rarity}:${tier}` as const);
  return { health, resource, elixirs };
}

export function stockPlaytestCopy(bag: ConsumableInventory, wave: number, supplies: PlaytestSupplies) {
  if (supplies === 'keep') return bag;
  if (!PLAYTEST_SUPPLIES.includes(supplies)) return null;
  const { health, resource, elixirs } = playtestItems(wave, supplies);
  const stocked: ConsumableInventory = {
    [health]: PLAYTEST_COUNTS.health,
    [resource]: PLAYTEST_COUNTS.resource,
  };
  for (const id of elixirs) stocked[id] = PLAYTEST_COUNTS.elixir;
  for (const id of Object.keys(bag) as ConsumableId[]) {
    const count = (stocked[id] ?? 0) + bag[id]!;
    if (!Number.isSafeInteger(count)) return null;
    stocked[id] = count;
  }
  return stocked;
}
