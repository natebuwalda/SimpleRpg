import { BESTIARY, type MonsterId } from './monsters';

export const MONSTER_RARITIES = ['common', 'rare', 'epic'] as const;
export const MONSTER_AFFIXES = ['swift', 'guarded', 'regenerating', 'frenzied'] as const;
export type MonsterRarity = (typeof MONSTER_RARITIES)[number];
export type MonsterAffix = (typeof MONSTER_AFFIXES)[number];
export type MonsterVariant = { species: MonsterId; rarity: MonsterRarity; affixes: MonsterAffix[] };

export const MONSTER_RARITY_LABELS = { common: 'Common', rare: 'Rare', epic: 'Epic' } as const;
export const MONSTER_AFFIX_LABELS = {
  swift: 'Swift',
  guarded: 'Guarded',
  regenerating: 'Regenerating',
  frenzied: 'Frenzied',
} as const;

export function monsterThreat(monster: MonsterVariant): number {
  return BESTIARY[monster.species].threat + MONSTER_RARITIES.indexOf(monster.rarity);
}

export function monsterAffixTier(wave: number): 1 | 2 | 3 {
  return wave <= 4 ? 1 : wave <= 8 ? 2 : 3;
}

export function commonMonster(species: MonsterId): MonsterVariant {
  return { species, rarity: 'common', affixes: [] };
}

export function readMonsterTraits(
  rarity: unknown,
  affixes: unknown,
): Pick<MonsterVariant, 'rarity' | 'affixes'> | null {
  const validRarity = MONSTER_RARITIES.find((value) => value === rarity);
  if (!validRarity) return null;
  const rank = MONSTER_RARITIES.indexOf(validRarity);
  if (
    !Array.isArray(affixes) ||
    affixes.length !== rank ||
    new Set(affixes).size !== rank ||
    !affixes.every((affix): affix is MonsterAffix => MONSTER_AFFIXES.includes(affix))
  )
    return null;
  return { rarity: validRarity, affixes: [...affixes] };
}
