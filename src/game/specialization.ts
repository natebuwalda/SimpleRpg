import type { ClassId } from './combat-actions';

const SPECIALIZATION_LEVEL = 10;
const WARRIOR_PATHS = {
  champion: 'Champion',
  berserker: 'Berserker',
  spellsword: 'Spellsword',
  guardian: 'Guardian',
} as const;
const roguePaths = {
  masterThief: 'Master Thief',
  archer: 'Archer',
  assassin: 'Assassin',
  scout: 'Scout',
} as const;
const wizardPaths = {
  archmage: 'Archmage',
  evoker: 'Evoker',
  abjurer: 'Abjurer',
  necromancer: 'Necromancer',
} as const;
const clericPaths = {
  hierophant: 'Hierophant',
  paladin: 'Paladin',
  priest: 'Priest',
  cultist: 'Cultist',
} as const;
export type ClericPath = keyof typeof clericPaths;
export function isClericPath(value: unknown): value is ClericPath {
  return typeof value === 'string' && Object.hasOwn(clericPaths, value);
}
export const PATH_NAMES = { ...WARRIOR_PATHS, ...roguePaths, ...wizardPaths, ...clericPaths };
export type WarriorPath = keyof typeof WARRIOR_PATHS;
export type RoguePath = keyof typeof roguePaths;
export type WizardPath = keyof typeof wizardPaths;
export type ClassPath = keyof typeof PATH_NAMES;

// Combat uses bigint. Store decimal text so saves round-trip without a numeric cap.
export function validMomentum(value: unknown, path?: ClassPath) {
  return (
    value === undefined ||
    (path === 'spellsword' && typeof value === 'string' && /^(0|[1-9][0-9]*)$/.test(value))
  );
}

export function isWarriorPath(value: unknown): value is WarriorPath {
  return typeof value === 'string' && Object.hasOwn(WARRIOR_PATHS, value);
}
export function isRoguePath(value: unknown): value is RoguePath {
  return typeof value === 'string' && Object.hasOwn(roguePaths, value);
}
export function isWizardPath(value: unknown): value is WizardPath {
  return typeof value === 'string' && Object.hasOwn(wizardPaths, value);
}
export function pathsFor(classId: ClassId): ClassPath[] {
  if (classId === 'rogue') return ['masterThief', 'archer', 'assassin', 'scout'];
  if (classId === 'warrior') return ['champion', 'berserker', 'spellsword', 'guardian'];
  if (classId === 'cleric') return ['hierophant', 'paladin', 'priest', 'cultist'];
  if (classId === 'wizard') return ['archmage', 'evoker', 'abjurer', 'necromancer'];
  return [];
}
export function isPathFor(classId: ClassId, value: unknown): value is ClassPath {
  return (
    (classId === 'rogue' && isRoguePath(value)) ||
    (classId === 'cleric' && isClericPath(value)) ||
    (classId === 'warrior' && isWarriorPath(value)) ||
    (classId === 'wizard' && isWizardPath(value))
  );
}
export function canChoosePath(classId: ClassId, level: number) {
  return level >= SPECIALIZATION_LEVEL && pathsFor(classId).length > 0;
}
