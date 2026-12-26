import type { ClassId } from './combat-actions';

const SPECIALIZATION_LEVEL = 10;
export const WARRIOR_PATHS = { champion: 'Champion', berserker: 'Berserker' } as const;
export type WarriorPath = keyof typeof WARRIOR_PATHS;

export function isWarriorPath(value: unknown): value is WarriorPath {
  return typeof value === 'string' && Object.hasOwn(WARRIOR_PATHS, value);
}

export function canChooseWarriorPath(classId: ClassId, level: number) {
  return classId === 'warrior' && level >= SPECIALIZATION_LEVEL;
}
