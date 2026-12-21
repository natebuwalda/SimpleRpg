import type { BiomeId } from './biomes';
import type { MonsterStats } from './monsters';
import { rarityWaveBudget } from './waves';

export const BOSS_IDS_BY_BIOME = {
  forest: 'dire-boar',
  swamp: 'black-dragon',
  grass: 'bandit-lord',
  cave: 'cave-bear',
  desert: 'toxic-scorpion',
  badlands: 'stone-basilisk',
  crypt: 'flesh-golem',
  dungeon: 'ogre-hulk',
} as const satisfies Record<BiomeId, string>;

export const TUTORIAL_BOSS_ID = 'slymok';
export const SLYMOK_GOLD_MAX = 3;
export type BossId = (typeof BOSS_IDS_BY_BIOME)[BiomeId] | typeof TUTORIAL_BOSS_ID;
type BossDefinition = Omit<MonsterStats, 'xp'> & { name: string };

export const BOSSES = {
  'dire-boar': { name: 'Dire Boar', maxHp: 16, attack: 7, defense: 5, initiative: 5 },
  'black-dragon': { name: 'Black Dragon', maxHp: 17, attack: 6, defense: 5, initiative: 6 },
  'bandit-lord': { name: 'Bandit Lord', maxHp: 14, attack: 6, defense: 6, initiative: 6 },
  'cave-bear': { name: 'Cave Bear', maxHp: 17, attack: 6, defense: 4, initiative: 4 },
  'toxic-scorpion': { name: 'Toxic Scorpion', maxHp: 14, attack: 6, defense: 5, initiative: 7 },
  'stone-basilisk': { name: 'Stone Basilisk', maxHp: 15, attack: 6, defense: 6, initiative: 5 },
  'flesh-golem': { name: 'Flesh Golem', maxHp: 17, attack: 6, defense: 4, initiative: 3 },
  'ogre-hulk': { name: 'Ogre Hulk', maxHp: 18, attack: 6, defense: 5, initiative: 4 },
  slymok: { name: 'Slymok', maxHp: 8, attack: 4, defense: 3, initiative: 3 },
} as const satisfies Record<BossId, BossDefinition>;

export function isBossId(value: unknown): value is BossId {
  return typeof value === 'string' && Object.hasOwn(BOSSES, value);
}

export function bossStats(id: BossId, wave: number): MonsterStats {
  const { maxHp, attack, defense, initiative } = BOSSES[id];
  if (id === TUTORIAL_BOSS_ID) return { maxHp, attack, defense, initiative, xp: 1 };
  const bonus = Math.floor(Math.max(0, Math.min(wave, 13) - 4) / 3) + Math.max(0, wave - 13);
  return {
    maxHp: maxHp + bonus,
    attack: attack + bonus,
    defense: defense + bonus,
    initiative: initiative + bonus,
    xp: rarityWaveBudget(wave),
  };
}
