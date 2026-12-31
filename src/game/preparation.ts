import { isWizardPath } from './specialization';
import type { CharacterData } from './character';
import { isUndead, UNDEAD, UNDEAD_KINDS } from './undead';
import type { WizardPath } from './specialization';
export const SLOT_NAMES = {
  skeleton: UNDEAD['skeleton'].name,
  zombie: UNDEAD['zombie'].name,
  'skeletal-archer': UNDEAD['skeletal-archer'].name,
  wraith: UNDEAD['wraith'].name,
  'death-knight': UNDEAD['death-knight'].name,
  lich: UNDEAD['lich'].name,
  shield: 'Shield',
  nuke: 'Nuke',
  missile: 'Missile',
  rest: 'Rest',
  explosion: 'Explosion',
  immolation: 'Immolation',
  enfeeblement: 'Enfeeblement',
  retribution: 'Retribution',
  celerity: 'Celerity',
};
export type StudySlot = keyof typeof SLOT_NAMES;
export type Preparations = Record<StudySlot, number>;

export function studySlots(path?: WizardPath): readonly StudySlot[] {
  if (path === 'necromancer') return [...UNDEAD_KINDS, 'rest'];
  if (path === 'evoker') return ['explosion', 'rest'];
  if (path === 'abjurer') return ['enfeeblement', 'retribution', 'immolation', 'celerity', 'rest'];
  return ['shield', 'nuke', 'missile', 'rest'];
}

export function meditationRecovery(max: number, current: number, slots: Preparations) {
  return Math.max(0, Math.min(Math.ceil(max / 4), max - reservedPoints(slots) - current));
}

export function isStudySlot(value: string): value is StudySlot {
  return Object.hasOwn(SLOT_NAMES, value);
}

export function emptyPreparations(): Preparations {
  return {
    skeleton: 0,
    zombie: 0,
    'skeletal-archer': 0,
    wraith: 0,
    'death-knight': 0,
    lich: 0,
    shield: 0,
    nuke: 0,
    missile: 0,
    rest: 0,
    explosion: 0,
    immolation: 0,
    enfeeblement: 0,
    retribution: 0,
    celerity: 0,
  };
}

export function reservedPoints(slots: Preparations): number {
  return Object.values(slots).reduce((sum, points) => sum + points, 0);
}

// Cunning + Arcana sets both base spell damage and the total Study budget.
export function remainingPreparation(spellPower: number, slots: Preparations) {
  return Math.max(0, spellPower - reservedPoints(slots));
}

export function restConcentration(current: number, points: number): number {
  return Math.min(1, (current * 10 + points) / 10);
}

export type SavedSlots = Partial<Preparations>;
export function savedSlots(slots: Preparations): SavedSlots | undefined {
  const held = Object.entries(slots).filter(([key, n]) => n && !isUndead(key));
  return held.length ? Object.fromEntries(held) : undefined;
}
export function validSlots(value: unknown, hero: CharacterData): value is SavedSlots | undefined {
  if (value === undefined) return true;
  if (hero.classId !== 'wizard' || !value || typeof value !== 'object' || Array.isArray(value)) return false;
  const path = isWizardPath(hero.specialization) ? hero.specialization : undefined;
  return Object.entries(value).every(
    ([k, n]) =>
      isStudySlot(k) &&
      !isUndead(k) &&
      studySlots(path).includes(k) &&
      Number.isSafeInteger(n) &&
      n > 0 &&
      (k !== 'nuke' || n === 1),
  );
}
