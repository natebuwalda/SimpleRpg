import { MAX_COMBAT_POOL, type RandomSource } from './dice';
import { BESTIARY, type MonsterId, type MonsterStats, type MonsterTier } from './monsters';
import {
  commonMonster,
  MONSTER_AFFIXES,
  MONSTER_RARITIES,
  monsterThreat,
  readMonsterTraits,
  type MonsterRarity,
  type MonsterVariant,
} from './monster-rarity';
import type { TrapTier } from './map-features';

export const FIRST_WAVE = 1;
export const MAX_WAVE = MAX_COMBAT_POOL - 2;
export type WaveRules = 'bestiary' | 'legacy-slime' | 'rarity';
type WaveRoster = readonly [MonsterId, MonsterId, MonsterId];

const firstRoster = ['slime', 'slime', 'slime'] as const;
const earlyBudgets = [3, 3, 3, 4, 4, 5, 5, 6, 6, 7, 8, 9];
const MAX_COMPOSITION_BUDGET = 9;
const unlockWave: Record<MonsterTier, number> = { easy: 2, medium: 4, hard: 7 };
const monsterIds = Object.keys(BESTIARY) as MonsterId[];

export function isWave(value: unknown): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value >= FIRST_WAVE && value <= MAX_WAVE;
}

export function waveBudget(wave: number): number {
  return earlyBudgets[wave - FIRST_WAVE] ?? wave - 3;
}

function compositionBudget(wave: number): number {
  return Math.min(waveBudget(wave), MAX_COMPOSITION_BUDGET);
}

export function trapTierForWave(wave: number): TrapTier | null {
  return wave < 2 ? null : wave < 4 ? 1 : wave < 7 ? 2 : 3;
}

export function totalWaveThreatBudget(wave: number): number {
  return waveBudget(wave) + (trapTierForWave(wave) ?? 0);
}

export function monsterScalingBonus(wave: number): number {
  return Math.max(0, waveBudget(wave) - MAX_COMPOSITION_BUDGET);
}

export function trapAttackPool(wave: number, tier: TrapTier): number {
  return Math.min(MAX_COMBAT_POOL, [7, 12, 16][tier - 1] + monsterScalingBonus(wave));
}

export function isValidWaveRoster(species: readonly MonsterId[], wave: number, rules: WaveRules): boolean {
  if (!isWave(wave) || species.length !== 3) return false;
  if (wave === FIRST_WAVE || rules === 'legacy-slime') return species.every((id) => id === 'slime');
  const monsters = species.map((id) => BESTIARY[id]);
  return (
    new Set(species).size === 3 &&
    monsters.every((monster) => wave >= unlockWave[monster.tier]) &&
    monsters.reduce((sum, monster) => sum + monster.threat, 0) === compositionBudget(wave)
  );
}

export function selectBestiaryMonsters(wave: number, rng: RandomSource = Math.random): WaveRoster {
  if (wave === FIRST_WAVE) return firstRoster;
  const eligible = monsterIds.filter((id) => wave >= unlockWave[BESTIARY[id].tier]);
  const mixes = new Map<string, WaveRoster[]>();
  for (let first = 0; first < eligible.length - 2; first++) {
    for (let second = first + 1; second < eligible.length - 1; second++) {
      for (let third = second + 1; third < eligible.length; third++) {
        const trio = [eligible[first], eligible[second], eligible[third]] as const;
        if (!isValidWaveRoster(trio, wave, 'bestiary')) continue;
        const key = trio
          .map((id) => BESTIARY[id].tier)
          .sort()
          .join(',');
        const bucket = mixes.get(key);
        if (bucket) bucket.push(trio);
        else mixes.set(key, [trio]);
      }
    }
  }
  const buckets = [...mixes.values()];
  if (buckets.length === 0) throw new RangeError(`No eligible monster roster for wave ${wave}`);
  const bucket = buckets[Math.floor(rng() * buckets.length)];
  const roster: [MonsterId, MonsterId, MonsterId] = [...bucket[Math.floor(rng() * bucket.length)]];
  for (let i = roster.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [roster[i], roster[j]] = [roster[j], roster[i]];
  }
  return roster;
}

const rarityBudgets = [3, 4, 5, 7, 8, 10, 11, 13, 14, 16, 18, 19];
const CAP_WAVE = 13;
export const MAX_WAVE_MONSTERS = 6;
const difficultyTiers = ['easy', 'medium', 'hard'] as const;
const rarityUnlock: Record<MonsterRarity, number> = { common: 1, rare: 2, epic: 4 };
const speciesByTier = difficultyTiers.map((tier) => monsterIds.filter((id) => BESTIARY[id].tier === tier));

export function rarityWaveBudget(wave: number): number {
  return rarityBudgets[wave - 1] ?? 20;
}

export function isValidRarityRoster(monsters: readonly MonsterVariant[], wave: number): boolean {
  if (!isWave(wave) || !monsters.every((monster) => readMonsterTraits(monster.rarity, monster.affixes)))
    return false;
  if (wave === 1)
    return (
      monsters.length === 3 &&
      monsters.every((monster) => monster.species === 'slime' && monster.rarity === 'common')
    );
  if (new Set(monsters.map((monster) => monster.species)).size !== monsters.length) return false;
  if (wave >= CAP_WAVE)
    return (
      monsters.length === 4 &&
      monsters.every((monster) => BESTIARY[monster.species].tier === 'hard' && monster.rarity === 'epic')
    );
  return (
    monsters.length >= 2 &&
    monsters.length <= MAX_WAVE_MONSTERS &&
    monsters.every(
      (monster) => unlockWave[BESTIARY[monster.species].tier] <= wave && rarityUnlock[monster.rarity] <= wave,
    ) &&
    monsters.reduce((total, monster) => total + monsterThreat(monster), 0) === rarityWaveBudget(wave)
  );
}

type Entry = { tier: number; rarity: MonsterRarity; cost: number };
const waveCompositions = new Map<number, Entry[][][]>();

function mixesForWave(wave: number): Entry[][][] {
  const cached = waveCompositions.get(wave);
  if (cached) return cached;
  if (wave >= CAP_WAVE) return [[[...Array<Entry>(4).fill({ tier: 2, rarity: 'epic', cost: 5 })]]];
  const entries = difficultyTiers.flatMap((tier, index) =>
    wave < unlockWave[tier]
      ? []
      : MONSTER_RARITIES.flatMap((rarity, rank) =>
          wave < rarityUnlock[rarity] ? [] : [{ tier: index, rarity, cost: index + 1 + rank }],
        ),
  );
  const mixes = new Map<number, Entry[][]>();
  function spend(index: number, remaining: number, mix: Entry[]) {
    if (remaining === 0 && mix.length >= 2) {
      const sameCount = mixes.get(mix.length) ?? [];
      sameCount.push(mix);
      mixes.set(mix.length, sameCount);
      return;
    }
    if (mix.length >= MAX_WAVE_MONSTERS) return;
    for (let next = index; next < entries.length; next++) {
      const entry = entries[next];
      if (
        entry.cost <= remaining &&
        mix.filter((member) => member.tier === entry.tier).length < speciesByTier[entry.tier].length
      ) {
        spend(next, remaining - entry.cost, [...mix, entry]);
      }
    }
  }
  spend(0, rarityWaveBudget(wave), []);
  const buckets = [...mixes.entries()].sort(([a], [b]) => a - b).map(([, mixes]) => mixes);
  waveCompositions.set(wave, buckets);
  return buckets;
}

export function selectWaveMonsters(wave: number, rng: RandomSource = Math.random): MonsterVariant[] {
  if (wave === FIRST_WAVE) return firstRoster.map(commonMonster);
  const buckets = mixesForWave(wave);
  const bucket = buckets[Math.floor(rng() * buckets.length)];
  const picks = bucket[Math.floor(rng() * bucket.length)];
  const remaining = speciesByTier.map((ids) => [...ids]);
  return picks.map(({ tier, rarity }) => {
    const species = remaining[tier].splice(Math.floor(rng() * remaining[tier].length), 1)[0];
    const available = [...MONSTER_AFFIXES];
    const affixes = Array.from(
      { length: MONSTER_RARITIES.indexOf(rarity) },
      () => available.splice(Math.floor(rng() * available.length), 1)[0],
    );
    return { species, rarity, affixes };
  });
}

export function monsterStats(
  monster: MonsterId | MonsterVariant,
  wave: number,
  rules: WaveRules,
): MonsterStats {
  const variant = typeof monster === 'string' ? commonMonster(monster) : monster;
  if (rules === 'legacy-slime') {
    const rating = wave + 2;
    return { maxHp: rating, attack: rating, defense: rating, initiative: rating, xp: wave };
  }
  const { maxHp, attack, defense, initiative, threat } = BESTIARY[variant.species];
  const bonus = rules === 'rarity' ? Math.max(0, wave - CAP_WAVE) : monsterScalingBonus(wave);
  return {
    maxHp: maxHp + bonus,
    attack: attack + bonus,
    defense: defense + bonus,
    initiative: initiative + bonus,
    xp: rules === 'rarity' ? monsterThreat(variant) : threat,
  };
}
