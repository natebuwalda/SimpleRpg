export const SKILL_GROUPS = {
  Combat: ['melee', 'magic', 'ranged', 'defense'],
  Subterfuge: ['stealth', 'detection', 'speed', 'evasion'],
  Lore: ['medicine', 'arcana', 'willpower', 'navigation'],
} as const;

export const UNUSED_SKILLS: Record<keyof typeof SKILL_GROUPS, readonly string[]> = {
  Combat: ['Craft'],
  Subterfuge: ['Technique'],
  Lore: ['Diplomacy'],
};

export const ACTIVE_SKILLS = Object.values(SKILL_GROUPS).flat();
// Keep the dormant Diplomacy rating in existing characters and progress records.
export type SkillKey = (typeof ACTIVE_SKILLS)[number] | 'diplomacy';
export type SkillRatings = Record<SkillKey, number>;
export const SKILL_KEYS: SkillKey[] = [...ACTIVE_SKILLS, 'diplomacy'];
export const STARTING_SKILL_POINTS = 12;
export const SKILL_POINTS_PER_LEVEL = 2;
const MAX_STARTING_SKILL = 5;
export const LEGACY_SKILL_KEYS = ['combat', 'subterfuge', 'lore'] as const;

export const SKILL_DESCRIPTIONS: Record<SkillKey, string> = {
  melee: 'Melee attack',
  magic: 'Magic attack',
  ranged: 'Ranged attack',
  defense: 'Defense against attacks and traps',
  stealth: 'Hide after Prepare',
  detection: 'Reveal traps',
  speed: 'Initiative',
  evasion: 'AoE defense and Exploration success',
  medicine: 'Heal, Sanctuary and restorative prayers',
  arcana:
    'Preparation, Nuke, Explosion, Smite and Divine Light. Each point adds two dice to maximum Paladin Inspiration and Fear. Strengthens Cultist Pacts.',
  diplomacy: 'Unused',
  willpower: 'Magic defense, Exploration fortitude and Cultist Pact capacity',
  navigation: 'Find secret rooms and class sanctuaries in Adventure and discover higher-Wave expeditions.',
};

export function emptySkills(): SkillRatings {
  return Object.fromEntries(SKILL_KEYS.map((key) => [key, 0])) as SkillRatings;
}

export function isStartingAllocation(value: unknown): value is SkillRatings {
  if (
    !value ||
    typeof value !== 'object' ||
    Array.isArray(value) ||
    Object.keys(value).length !== SKILL_KEYS.length
  )
    return false;
  const ratings = value as Partial<SkillRatings>;
  return (
    SKILL_KEYS.every(
      (key) =>
        Object.hasOwn(ratings, key) &&
        Number.isInteger(ratings[key]) &&
        ratings[key]! >= 0 &&
        ratings[key]! <= MAX_STARTING_SKILL,
    ) && SKILL_KEYS.reduce((sum, key) => sum + ratings[key]!, 0) === STARTING_SKILL_POINTS
  );
}
