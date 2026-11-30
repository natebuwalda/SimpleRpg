import type { RandomSource } from './dice';
import { baseGearTier, GEAR_SLOTS, GEAR_VARIANTS, readGear, type GearId } from './gear';
import type { Checkpoint, EncounterId } from './types';

export function rollVictoryLoot(wave: number, threat: number, rng: RandomSource): { gold: number; gear: GearId | null } {
  const gold = 1 + Math.floor(rng() * (threat * wave));
  if (rng() >= 0.5) return { gold, gear: null };
  let tier = baseGearTier(wave);
  if (rng() < 0.25) {
    tier++;
    if (rng() < 0.05) tier++;
  }
  const slot = GEAR_SLOTS[Math.floor(rng() * GEAR_SLOTS.length)];
  const variant = GEAR_VARIANTS[Math.floor(rng() * GEAR_VARIANTS.length)];
  return { gold, gear: `${slot}:${variant}:${tier}` };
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
