import { ELIXIR_KINDS, POTION_KINDS, type ConsumableId } from './consumables';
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

export type SecretTreasure = { kind: 'secret'; gold: number; gear: GearId; items: ConsumableId[] };
export type ChestReward = { kind: 'gear'; item: GearId } | { kind: 'consumable'; item: ConsumableId };
export class LootRoller {
  constructor(
    private readonly wave: number,
    private readonly rng: RandomSource,
  ) {}
  rarity(): GearRarity {
    const draw = this.rng();
    const band = RARITY_BANDS.find((band) => this.wave >= band.wave) ?? RARITY_BANDS[2];
    if (draw < band.common) return 'common';
    return draw < band.epic ? 'rare' : 'epic';
  }

  monster(threat: number, rarity: MonsterRarity = 'common'): VictoryAward['loot'] {
    const gold = 1 + Math.floor(this.rng() * (threat * this.wave));
    if (rarity === 'common' && this.rng() >= 0.5) return { gold, gear: null };
    return { gold, gear: this.monsterGear(rarity === 'epic' ? 'rare' : 'common') };
  }

  boss(threat: number, bossId?: BossId): { gold: number; gear: GearId } {
    if (bossId === TUTORIAL_BOSS_ID) {
      const gold = 1 + Math.floor(this.rng() * SLYMOK_GOLD_MAX);
      const { slot, variant } = this.profile();
      return { gold, gear: this.gear(slot, variant, 1, 'rare') };
    }
    return { gold: 1 + Math.floor(this.rng() * threat * this.wave), gear: this.monsterGear('epic') };
  }

  private monsterGear(rarityFloor: GearRarity = 'common'): GearId {
    let tier = baseGearTier(this.wave);
    if (this.rng() < 0.25) {
      tier++;
      if (this.rng() < 0.05) tier++;
    }
    const { slot, variant } = this.profile();
    const rarity = this.rarity();
    return this.gear(
      slot,
      variant,
      tier,
      rarityFloor === 'epic' || rarity === 'common' ? rarityFloor : rarity,
    );
  }

  private pick<T>(choices: readonly T[]): T {
    const choice = choices[Math.floor(this.rng() * choices.length)];
    if (choice === undefined) throw new RangeError('Missing loot choice');
    return choice;
  }
  private profile() {
    return {
      slot: this.pick(GEAR_SLOTS),
      variant: this.pick(GEAR_VARIANTS),
    };
  }

  gear(slot: GearSlot, variant: GearVariant, tier: number, rarity: GearRarity): GearId {
    let suffix = '';
    if (rarity !== 'common') {
      const first = this.pick(GEAR_AFFIXES);
      suffix = `:rare:${first}`;
      if (rarity === 'epic') {
        const others = GEAR_AFFIXES.filter((affix) => affix !== first);
        const second = this.pick(others);
        suffix = `:epic:${GEAR_AFFIXES.filter((affix) => affix === first || affix === second).join(',')}`;
      }
    }
    const prefix = slot === 'weapon' ? `weapon:${this.pick(WEAPON_TYPES)}` : 'armor';
    return `${prefix}:${variant}:${tier}${suffix}` as GearId;
  }

  chest(): ChestReward {
    if (this.rng() >= 0.8) return { kind: 'gear', item: this.monsterGear() };
    return { kind: 'consumable', item: this.consumable() };
  }

  forbiddenKnowledge(): GearId {
    const { slot, variant } = this.profile();
    return this.gear(slot, variant, baseGearTier(this.wave), 'epic');
  }

  secretChest(): SecretTreasure {
    const tier = baseGearTier(this.wave) + (this.rng() < 0.25 ? 2 : 1);
    const { slot, variant } = this.profile();
    return {
      kind: 'secret',
      gold: this.wave * (1 + Math.floor(this.rng() * 5)),
      gear: this.gear(slot, variant, tier, this.rarity()),
      items: Array.from({ length: 3 }, () => this.consumable()),
    };
  }

  private consumable(): ConsumableId {
    const type = this.pick([...POTION_KINDS, 'elixir'] as const);
    const kind = type === 'elixir' ? this.pick(ELIXIR_KINDS) : type;
    return `${kind}:${this.rarity()}:${baseGearTier(this.wave)}`;
  }
}

export type VictoryAward = { encounterId: EncounterId; loot: { gold: number; gear: GearId | null } };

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
