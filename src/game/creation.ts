import { isValidCharacter, type CharacterData } from './character';
import type { ClassId } from './combat-actions';
import { ACTIVE_SKILLS, emptySkills, STARTING_SKILL_POINTS } from './skills';

export type CharacterDraft = Omit<CharacterData, 'classId'> & { classId: ClassId | null };

export type AllocationGroup = 'attributes' | 'skills';
export const allocationRules = {
  attributes: { minimum: 1, points: 5 },
  skills: { minimum: 0, points: STARTING_SKILL_POINTS },
} as const;
export type AllocationChange =
  | { group: 'attributes'; key: keyof CharacterData['attributes']; delta: -1 | 1 }
  | { group: 'skills'; key: keyof CharacterData['skills']; delta: -1 | 1 };

export function createCharacterDraft(): CharacterDraft {
  return {
    name: '',
    classId: null,
    attributes: { prowess: 1, cunning: 1, resistance: 1 },
    skills: emptySkills(),
  };
}
export function remainingPoints(draft: CharacterDraft, group: AllocationGroup): number {
  const total =
    group === 'attributes'
      ? 3 * allocationRules.attributes.minimum + allocationRules.attributes.points
      : allocationRules.skills.points;
  return total - Object.values(draft[group]).reduce((sum, n) => sum + n, 0);
}
export function allocatePoint(draft: CharacterDraft, change: AllocationChange): CharacterDraft {
  const group = draft[change.group],
    value = (group as Record<string, number>)[change.key];
  const floor = allocationRules[change.group].minimum;
  if (
    (change.group === 'skills' && !ACTIVE_SKILLS.some((key) => key === change.key)) ||
    !Number.isInteger(value) ||
    ![-1, 1].includes(change.delta) ||
    value + change.delta < floor ||
    value + change.delta > 5 ||
    (change.delta > 0 && remainingPoints(draft, change.group) <= 0)
  )
    return draft;
  return { ...draft, [change.group]: { ...group, [change.key]: value + change.delta } };
}
export function finishCharacter(draft: CharacterDraft): CharacterData | null {
  const result = {
    ...draft,
    name: draft.name.trim(),
    attributes: { ...draft.attributes },
    skills: { ...draft.skills },
  };
  return isValidCharacter(result) ? result : null;
}
