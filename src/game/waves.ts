import { MAX_COMBAT_POOL, type RandomSource } from './dice';
import { BESTIARY, type MonsterId, type MonsterStats, type MonsterTier } from './monsters';
import type { TrapTier } from './map-features';

export const FIRST_WAVE = 1;
export const MAX_WAVE = MAX_COMBAT_POOL - 2;
export type WaveRules = 'bestiary' | 'legacy-slime';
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
  if (wave === FIRST_WAVE || rules === 'legacy-slime') return species.every(id => id === 'slime');
  const monsters = species.map(id => BESTIARY[id]);
  return new Set(species).size === 3
    && monsters.every(monster => wave >= unlockWave[monster.tier])
    && monsters.reduce((sum, monster) => sum + monster.threat, 0) === compositionBudget(wave);
}

export function selectWaveMonsters(wave: number, rng: RandomSource = Math.random): WaveRoster {
  if (wave === FIRST_WAVE) return firstRoster;
  const eligible = monsterIds.filter(id => wave >= unlockWave[BESTIARY[id].tier]);
  const mixes = new Map<string, WaveRoster[]>();
  for (let first = 0; first < eligible.length - 2; first++) {
    for (let second = first + 1; second < eligible.length - 1; second++) {
      for (let third = second + 1; third < eligible.length; third++) {
        const trio = [eligible[first], eligible[second], eligible[third]] as const;
        if (!isValidWaveRoster(trio, wave, 'bestiary')) continue;
        const key = trio.map(id => BESTIARY[id].tier).sort().join(',');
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

export function monsterStats(id: MonsterId, wave: number, rules: WaveRules): MonsterStats {
  if (rules === 'legacy-slime') {
    const rating = wave + 2;
    return { maxHp: rating, attack: rating, defense: rating, initiative: rating, xp: wave };
  }
  const { maxHp, attack, defense, initiative, threat } = BESTIARY[id];
  const bonus = monsterScalingBonus(wave);
  return { maxHp: maxHp + bonus, attack: attack + bonus, defense: defense + bonus, initiative: initiative + bonus, xp: threat };
}
