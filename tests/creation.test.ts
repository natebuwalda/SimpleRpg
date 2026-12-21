import { sampleSkills } from './skill-fixtures';
import { emptySkills, SKILL_KEYS } from '../src/game/skills';
import { expect, test } from 'vitest';
import {
  createCharacterDraft,
  remainingPoints,
  allocatePoint,
  finishCharacter,
  type CharacterDraft,
} from '../src/game/creation';
import { Character, isValidCharacter, isStarterCharacter, type CharacterData } from '../src/game/character';
import { getCombatPools } from '../src/game/combat-actions';

const scholar: CharacterData = {
  classId: 'warrior',
  name: 'Moss',
  attributes: { prowess: 1, cunning: 5, resistance: 2 },
  skills: sampleSkills(0, 5, 0),
};
const warrior: CharacterData = {
  classId: 'warrior',
  name: 'Fern',
  attributes: { prowess: 5, cunning: 1, resistance: 2 },
  skills: sampleSkills(5, 0, 0),
};
test('base draft has independent Attribute and Skill budgets', () => {
  const draft = createCharacterDraft();
  expect(draft).toEqual({
    name: '',
    classId: null,
    attributes: { prowess: 1, cunning: 1, resistance: 1 },
    skills: emptySkills(),
  });
  expect(remainingPoints(draft, 'attributes')).toBe(5);
  expect(remainingPoints(draft, 'skills')).toBe(12);
  expect(finishCharacter(draft)).toBeNull();
});
test('allocation reclaims points and rejects base, maximum and budget violations immutably', () => {
  const original = createCharacterDraft();
  expect(allocatePoint(original, { group: 'attributes', key: 'prowess', delta: -1 })).toBe(original);
  expect(allocatePoint(original, { group: 'skills', key: 'melee', delta: -1 })).toBe(original);
  let draft = original;
  for (let i = 0; i < 4; i++) draft = allocatePoint(draft, { group: 'attributes', key: 'prowess', delta: 1 });
  expect(allocatePoint(draft, { group: 'attributes', key: 'prowess', delta: 1 })).toBe(draft);
  draft = allocatePoint(draft, { group: 'attributes', key: 'resistance', delta: 1 });
  expect(remainingPoints(draft, 'attributes')).toBe(0);
  expect(allocatePoint(draft, { group: 'attributes', key: 'cunning', delta: 1 })).toBe(draft);
  draft = allocatePoint(draft, { group: 'attributes', key: 'prowess', delta: -1 });
  expect(remainingPoints(draft, 'attributes')).toBe(1);
  expect(original.attributes.prowess).toBe(1);
  for (let i = 0; i < 5; i++) draft = allocatePoint(draft, { group: 'skills', key: 'arcana', delta: 1 });
  for (const key of ['melee', 'melee', 'melee', 'melee', 'melee', 'defense', 'defense'] as const)
    draft = allocatePoint(draft, { group: 'skills', key, delta: 1 });
  expect(allocatePoint(draft, { group: 'skills', key: 'defense', delta: 1 })).toBe(draft);
  expect(allocatePoint(draft, { group: 'skills', key: 'arcana', delta: 1 })).toBe(draft);
});
test('different valid builds derive actual Health and melee pools, including Combat zero', () => {
  expect(isValidCharacter(scholar)).toBe(true);
  expect(isValidCharacter(warrior)).toBe(true);
  expect(new Character(scholar).stats).toEqual({ maxHp: 3, initiative: 6, resourceCapacity: 7 });
  expect(getCombatPools(scholar, 'melee')).toEqual({ attack: 1, defense: 2 });
  expect(new Character(warrior).stats.maxHp).toBe(7);
  expect(getCombatPools(warrior, 'melee')).toEqual({ attack: 10, defense: 7 });
  expect(isStarterCharacter(scholar)).toBe(false);
});
test('both independent budgets can allocate the starter ratings', () => {
  let draft: CharacterDraft = { ...createCharacterDraft(), name: 'Rowan', classId: 'warrior' };
  for (const key of ['prowess', 'prowess', 'cunning', 'cunning', 'resistance'] as const)
    draft = allocatePoint(draft, { group: 'attributes', key, delta: 1 });
  for (const key of SKILL_KEYS)
    for (let i = 0; i < sampleSkills()[key]; i++)
      draft = allocatePoint(draft, { group: 'skills', key, delta: 1 });
  expect(finishCharacter(draft)).toEqual({
    name: 'Rowan',
    classId: 'warrior',
    attributes: { prowess: 3, cunning: 3, resistance: 2 },
    skills: sampleSkills(),
  });
});
test('finishing trims names and copies all nested ratings', () => {
  const draft = { ...scholar, name: '  Moss & <b>葉</b>  ' };
  const result = finishCharacter(draft)!;
  expect(result.name).toBe('Moss & <b>葉</b>');
  result.attributes.prowess = 5;
  result.skills.melee = 5;
  expect(draft.attributes.prowess).toBe(1);
  expect(draft.skills.melee).toBe(0);
});
test('canonical name boundaries and historical unnamed guard remain distinct', () => {
  expect(isValidCharacter({ ...scholar, name: 'x'.repeat(24) })).toBe(true);
  for (const name of ['', '  ', ' Moss ', 'x'.repeat(25), null, 1])
    expect(isValidCharacter({ ...scholar, name })).toBe(false);
  for (const name of ['', '   ', 'x'.repeat(25)]) expect(finishCharacter({ ...scholar, name })).toBeNull();
  expect(
    isStarterCharacter({ attributes: { prowess: 3, cunning: 3, resistance: 2 }, skills: sampleSkills() }),
  ).toBe(true);
});
test('incomplete, malformed and out-of-range ratings cannot finish', () => {
  for (const value of [
    null,
    {},
    { ...scholar, attributes: null },
    { ...scholar, skills: undefined },
    ...[0, 6, 1.5, '1', NaN, Infinity, undefined].map((prowess) => ({
      ...scholar,
      attributes: { ...scholar.attributes, prowess },
    })),
    ...[-1, 6, 0.5, '0', NaN, Infinity, undefined].map((combat) => ({
      ...scholar,
      skills: { ...scholar.skills, combat },
    })),
    { ...scholar, attributes: { ...scholar.attributes, cunning: 4 } },
    { ...scholar, skills: { ...scholar.skills, arcana: 1 } },
  ])
    expect(isValidCharacter(value)).toBe(false);
});
