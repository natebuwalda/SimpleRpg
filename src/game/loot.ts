import { GEAR_AFFIXES, type GearRarity } from './affixes';
import { SLYMOK_GOLD_MAX, TUTORIAL_BOSS_ID, type BossId } from './bosses';
import type { RandomSource } from './dice';
import type { MonsterRarity } from './monster-rarity';
import {
  baseGearTier,
  GEAR_SLOTS,
  GEAR_VARIANTS,
  WEAPON_TYPES,
  readGear,
  type GearId,
  type GearSlot,
  type GearVariant,
} from './gear';
import type { Checkpoint, EncounterId } from './types';

const RARITY_BANDS = [
  { wave: 8, common: 0.5, epic: 0.88 },
  { wave: 4, common: 0.6, epic: 0.92 },
  { wave: 1, common: 0.7, epic: 0.95 },
] as const;

export function gearRarityForWave(wave: number, draw: number): GearRarity {
  const band = RARITY_BANDS.find((band) => wave >= band.wave) ?? RARITY_BANDS[2];
  if (draw < band.common) return 'common';
  return draw < band.epic ? 'rare' : 'epic';
}

export function rollVictoryLoot(
  wave: number,
  threat: number,
  rng: RandomSource,
  rarity: MonsterRarity = 'common',
): { gold: number; gear: GearId | null } {
  const gold = 1 + Math.floor(rng() * (threat * wave));
  if (rarity === 'common' && rng() >= 0.5) return { gold, gear: null };
  return { gold, gear: rollMonsterGear(wave, rng, rarity === 'epic' ? 'rare' : 'common') };
}

export function rollBossVictoryLoot(
  wave: number,
  threat: number,
  rng: RandomSource,
  bossId?: BossId,
): { gold: number; gear: GearId } {
  if (bossId === TUTORIAL_BOSS_ID) {
    const gold = 1 + Math.floor(rng() * SLYMOK_GOLD_MAX);
    const { slot, variant } = rollGearProfile(rng);
    return { gold, gear: rollGearItem(slot, variant, 1, 'rare', rng) };
  }
  return { gold: 1 + Math.floor(rng() * threat * wave), gear: rollMonsterGear(wave, rng, 'epic') };
}

export function rollMonsterGear(wave: number, rng: RandomSource, rarityFloor: GearRarity = 'common'): GearId {
  let tier = baseGearTier(wave);
  if (rng() < 0.25) {
    tier++;
    if (rng() < 0.05) tier++;
  }
  const { slot, variant } = rollGearProfile(rng);
  const rarity = gearRarityForWave(wave, rng());
  return rollGearItem(
    slot,
    variant,
    tier,
    rarityFloor === 'epic' || rarity === 'common' ? rarityFloor : rarity,
    rng,
  );
}

function rollGearProfile(rng: RandomSource) {
  return {
    slot: GEAR_SLOTS[Math.floor(rng() * GEAR_SLOTS.length)],
    variant: GEAR_VARIANTS[Math.floor(rng() * GEAR_VARIANTS.length)],
  };
}

export function rollGearItem(
  slot: GearSlot,
  variant: GearVariant,
  tier: number,
  rarity: GearRarity,
  rng: RandomSource,
): GearId {
  let suffix = '';
  if (rarity !== 'common') {
    const first = GEAR_AFFIXES[Math.floor(rng() * GEAR_AFFIXES.length)];
    suffix = `:rare:${first}`;
    if (rarity === 'epic') {
      const others = GEAR_AFFIXES.filter((affix) => affix !== first);
      const second = others[Math.floor(rng() * others.length)];
      suffix = `:epic:${GEAR_AFFIXES.filter((affix) => affix === first || affix === second).join(',')}`;
    }
  }
  const prefix =
    slot === 'weapon' ? `weapon:${WEAPON_TYPES[Math.floor(rng() * WEAPON_TYPES.length)]}` : 'armor';
  return `${prefix}:${variant}:${tier}${suffix}` as GearId;
}

export type VictoryAward = { encounterId: EncounterId; loot: ReturnType<typeof rollVictoryLoot> };

export function isValidVictoryLoot(
  value: unknown,
  wave: number,
  threat: number,
  rarity: MonsterRarity = 'common',
): value is VictoryAward['loot'] {
  if (!value || typeof value !== 'object') return false;
  const { gold, gear } = value as Partial<VictoryAward['loot']>;
  if (typeof gold !== 'number' || !Number.isSafeInteger(gold) || gold < 1 || gold > threat * wave)
    return false;
  if (gear === null) return rarity === 'common';
  const item = readGear(gear);
  const base = baseGearTier(wave);
  return (
    !!item && (rarity !== 'epic' || item.rarity !== 'common') && item.tier >= base && item.tier <= base + 2
  );
}

export function isValidBossVictoryLoot(
  value: unknown,
  wave: number,
  threat: number,
  bossId?: BossId,
): value is VictoryAward['loot'] {
  if (bossId === TUTORIAL_BOSS_ID) {
    if (wave !== 1 || !isValidVictoryLoot(value, wave, SLYMOK_GOLD_MAX, 'epic')) return false;
    const gear = readGear(value.gear);
    return gear?.tier === 1 && gear.rarity === 'rare';
  }
  return isValidVictoryLoot(value, wave, threat, 'epic') && readGear(value.gear)?.rarity === 'epic';
}

export function applyVictoryLoot(checkpoint: Checkpoint, { gold, gear }: VictoryAward['loot']): Checkpoint {
  const inventory = gear
    ? { ...checkpoint.inventory, [gear]: (checkpoint.inventory[gear] ?? 0) + 1 }
    : checkpoint.inventory;
  return { ...checkpoint, inventory, gold: (BigInt(checkpoint.gold) + BigInt(gold)).toString() };
}
