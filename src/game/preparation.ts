export const SLOT_NAMES = { shield: 'Shield', nuke: 'Nuke', missile: 'Missile', rest: 'Rest' };
export type StudySlot = keyof typeof SLOT_NAMES;
export type Preparations = Record<StudySlot, number>;

export function isStudySlot(value: string): value is StudySlot {
  return Object.hasOwn(SLOT_NAMES, value);
}

export function emptyPreparations(): Preparations {
  return { shield: 0, nuke: 0, missile: 0, rest: 0 };
}

export function reservedPoints(slots: Preparations): number {
  return slots.shield + slots.nuke + slots.missile + slots.rest;
}

export function restConcentration(current: number, points: number): number {
  return Math.min(1, (current * 10 + points) / 10);
}
