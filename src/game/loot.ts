import { GEAR_AFFIXES, type GearRarity } from './affixes';
import type { RandomSource } from './dice';
import { baseGearTier, GEAR_SLOTS, GEAR_VARIANTS, WEAPON_TYPES, readGear, type GearId, type GearSlot, type GearVariant } from './gear';
import type { Checkpoint, EncounterId } from './types';

const RARITY_BANDS = [
  { wave: 8, common: .50, epic: .88 },
  { wave: 4, common: .60, epic: .92 },
  { wave: 1, common: .70, epic: .95 },
] as const;

export function gearRarityForWave(wave: number, draw: number): GearRarity {
  const band = RARITY_BANDS.find(band => wave >= band.wave) ?? RARITY_BANDS[2];
  if (draw < band.common) return 'common';
  return draw < band.epic ? 'rare' : 'epic';
}

export function rollVictoryLoot(wave: number, threat: number, rng: RandomSource): { gold: number; gear: GearId | null } {
  const gold = 1 + Math.floor(rng() * (threat * wave));
  if (rng() >= 0.5) return { gold, gear: null };
  return { gold, gear: rollMonsterGear(wave, rng) };
}

export function rollMonsterGear(wave: number, rng: RandomSource): GearId {
  let tier = baseGearTier(wave);
  if (rng() < 0.25) {
    tier++;
    if (rng() < 0.05) tier++;
  }
  const slot = GEAR_SLOTS[Math.floor(rng() * GEAR_SLOTS.length)];
  const variant = GEAR_VARIANTS[Math.floor(rng() * GEAR_VARIANTS.length)];
  return rollGearItem(slot, variant, tier, gearRarityForWave(wave, rng()), rng);
}

export function rollGearItem(slot: GearSlot, variant: GearVariant, tier: number, rarity: GearRarity, rng: RandomSource): GearId {
  let suffix = '';
  if (rarity !== 'common') {
    const first = GEAR_AFFIXES[Math.floor(rng() * GEAR_AFFIXES.length)];
    suffix = `:rare:${first}`;
    if (rarity === 'epic') {
      const others = GEAR_AFFIXES.filter(affix => affix !== first);
      const second = others[Math.floor(rng() * others.length)];
      suffix = `:epic:${GEAR_AFFIXES.filter(affix => affix === first || affix === second).join(',')}`;
    }
  }
  const prefix = slot === 'weapon' ? `weapon:${WEAPON_TYPES[Math.floor(rng() * WEAPON_TYPES.length)]}` : 'armor';
  return `${prefix}:${variant}:${tier}${suffix}` as GearId;
}

export type VictoryAward = { encounterId: EncounterId; loot: ReturnType<typeof rollVictoryLoot> };

export function isValidVictoryLoot(value: unknown, wave: number, threat: number): value is VictoryAward['loot'] {
  if (!value || typeof value !== 'object') return false;
  const { gold, gear } = value as Partial<VictoryAward['loot']>;
  if (typeof gold !== 'number' || !Number.isSafeInteger(gold) || gold < 1 || gold > threat * wave) return false;
  if (gear === null) return true;
  const item = readGear(gear);
  const base = baseGearTier(wave);
  return !!item && item.tier >= base && item.tier <= base + 2;
}

export function applyVictoryLoot(checkpoint: Checkpoint, { gold, gear }: VictoryAward['loot']): Checkpoint {
  const inventory = gear ? { ...checkpoint.inventory, [gear]: (checkpoint.inventory[gear] ?? 0) + 1 } : checkpoint.inventory;
  return { ...checkpoint, inventory, gold: (BigInt(checkpoint.gold) + BigInt(gold)).toString() };
}
