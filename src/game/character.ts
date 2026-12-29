import {
  isClassId,
  type ClassId,
  getCappedCombatStats,
  getCombatPools,
  type OffensiveAction,
} from './combat-actions';
import { MAX_COMBAT_POOL } from './dice';
import { isPathFor, type ClassPath } from './specialization';
import {
  SKILL_KEYS,
  emptySkills,
  isStartingAllocation,
  LEGACY_SKILL_KEYS,
  type SkillRatings,
} from './skills';

export type CharacterRatings = {
  attributes: { prowess: number; cunning: number; resistance: number };
  skills: SkillRatings;
};
export type CharacterData = CharacterRatings & {
  name: string;
  classId: ClassId;
  specialization?: ClassPath;
};

export function createStarterCharacter(): CharacterData {
  return {
    name: 'Adventurer',
    classId: 'warrior',
    attributes: { prowess: 3, cunning: 3, resistance: 2 },
    skills: {
      ...emptySkills(),
      melee: 2,
      magic: 1,
      defense: 2,
      detection: 2,
      medicine: 1,
      arcana: 1,
      evasion: 3,
    },
  };
}
export class Character {
  constructor(private readonly ratings: Readonly<CharacterRatings>) {}

  get stats() {
    const { prowess, cunning, resistance } = this.ratings.attributes;
    return {
      maxHp: prowess + resistance,
      initiative: prowess + cunning + this.ratings.skills.speed,
      resourceCapacity: cunning + resistance,
    };
  }

  combatStats(offense: OffensiveAction) {
    return getCappedCombatStats(this.ratings, offense, this.stats.initiative);
  }

  get hasSupportedCombatPools(): boolean {
    const character = this.ratings;
    return (
      SKILL_KEYS.every((key) => Number.isSafeInteger(character.skills[key])) &&
      (['melee', 'magic', 'ranged'] as const).every((action) => {
        const { attack, defense } = getCombatPools(character, action);
        return attack <= MAX_COMBAT_POOL && defense <= MAX_COMBAT_POOL;
      })
    );
  }
}
export function isStarterCharacter(value: unknown): value is CharacterRatings {
  if (!value || typeof value !== 'object') return false;
  const ratings = value as Partial<CharacterRatings>;
  if (!ratings.attributes || !isStartingAllocation(ratings.skills)) return false;
  const { attributes, skills } = ratings;
  const starter = createStarterCharacter();
  return (
    Object.entries(starter.attributes).every(
      ([key, rating]) => attributes[key as keyof CharacterData['attributes']] === rating,
    ) && Object.entries(starter.skills).every(([key, rating]) => skills[key as keyof SkillRatings] === rating)
  );
}

export type LegacyCharacter = Omit<CharacterData, 'skills'> & {
  skills: Record<(typeof LEGACY_SKILL_KEYS)[number], number>;
};

function hasValidIdentity(value: unknown): value is Omit<CharacterData, 'skills'> & { skills: unknown } {
  if (!value || typeof value !== 'object') return false;
  const v = value as Partial<CharacterData>;
  if (typeof v.name !== 'string' || !v.name.length || v.name.length > 24 || v.name !== v.name.trim())
    return false;
  if (!isClassId(v.classId)) return false;
  if (v.specialization !== undefined && !isPathFor(v.classId, v.specialization)) return false;
  if (!v.attributes || typeof v.attributes !== 'object' || Array.isArray(v.attributes)) return false;
  const { prowess, cunning, resistance } = v.attributes;
  return (
    [prowess, cunning, resistance].every((n) => Number.isInteger(n) && n >= 1 && n <= 5) &&
    prowess + cunning + resistance === 8
  );
}

export function isValidCharacter(value: unknown): value is CharacterData {
  return hasValidIdentity(value) && isStartingAllocation(value.skills);
}

export function isValidLegacyCharacter(value: unknown): value is LegacyCharacter {
  if (
    !hasValidIdentity(value) ||
    !value.skills ||
    typeof value.skills !== 'object' ||
    Array.isArray(value.skills)
  )
    return false;
  const ratings = value.skills as Partial<LegacyCharacter['skills']>;
  return (
    LEGACY_SKILL_KEYS.every(
      (key) => Number.isInteger(ratings[key]) && ratings[key]! >= 0 && ratings[key]! <= 5,
    ) && LEGACY_SKILL_KEYS.reduce((sum, key) => sum + ratings[key]!, 0) === 5
  );
}

export function wildSenses(character: CharacterData) {
  return character.specialization === 'scout' ? 2 : 0;
}
