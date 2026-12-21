import { isClassId, type ClassId } from './combat-actions';
import { emptySkills, isStartingAllocation, LEGACY_SKILL_KEYS, type SkillRatings } from './skills';

export type CharacterRatings = {
  attributes: { prowess: number; cunning: number; resistance: number };
  skills: SkillRatings;
};
export type Character = CharacterRatings & { name: string; classId: ClassId };

export function createStarterCharacter(): Character {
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
export function deriveStats({ attributes: a, skills }: CharacterRatings) {
  return {
    maxHp: a.prowess + a.resistance,
    initiative: a.prowess + a.cunning + skills.speed,
    resourceCapacity: a.cunning + a.resistance,
  };
}
export function isStarterCharacter(value: unknown): value is CharacterRatings {
  if (!value || typeof value !== 'object') return false;
  const ratings = value as Partial<CharacterRatings>;
  if (!ratings.attributes || !isStartingAllocation(ratings.skills)) return false;
  const { attributes, skills } = ratings;
  const starter = createStarterCharacter();
  return (
    Object.entries(starter.attributes).every(
      ([key, rating]) => attributes[key as keyof Character['attributes']] === rating,
    ) && Object.entries(starter.skills).every(([key, rating]) => skills[key as keyof SkillRatings] === rating)
  );
}

export type LegacyCharacter = Omit<Character, 'skills'> & {
  skills: Record<(typeof LEGACY_SKILL_KEYS)[number], number>;
};

function hasValidIdentity(value: unknown): value is Omit<Character, 'skills'> & { skills: unknown } {
  if (!value || typeof value !== 'object') return false;
  const v = value as Partial<Character>;
  if (typeof v.name !== 'string' || !v.name.length || v.name.length > 24 || v.name !== v.name.trim())
    return false;
  if (!isClassId(v.classId)) return false;
  if (!v.attributes || typeof v.attributes !== 'object' || Array.isArray(v.attributes)) return false;
  const { prowess, cunning, resistance } = v.attributes;
  return (
    [prowess, cunning, resistance].every((n) => Number.isInteger(n) && n >= 1 && n <= 5) &&
    prowess + cunning + resistance === 8
  );
}

export function isValidCharacter(value: unknown): value is Character {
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
