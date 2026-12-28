import { expect, test } from 'vitest';
import { emptySkills, isStartingAllocation, SKILL_KEYS } from '../src/game/skills';
import { Progression, createProgression } from '../src/game/progression';

test('starting skills require all thirteen keys, exactly twelve points, and a five-point cap', () => {
  const valid = { ...emptySkills(), melee: 5, defense: 4, detection: 3 };
  expect(SKILL_KEYS).toHaveLength(13);
  expect(isStartingAllocation(valid)).toBe(true);
  expect(isStartingAllocation({ ...valid, melee: 6, defense: 3 })).toBe(false);
  expect(isStartingAllocation({ ...valid, extra: 0 })).toBe(false);
  expect(isStartingAllocation({ ...valid, stealth: undefined })).toBe(false);
});

test('Diplomacy remains readable but cannot receive new points', () => {
  expect(isStartingAllocation({ ...emptySkills(), melee: 5, defense: 4, diplomacy: 3 })).toBe(true);
  const second = new Progression(createProgression()).awardXp(5);
  expect(new Progression(second).spendPoint({ group: 'skills', key: 'diplomacy' })).toBe(second);
});

test('level gains yield two points and preserve exact legacy budgets', () => {
  const third = new Progression(createProgression()).awardXp(15);
  expect(new Progression(third).availablePoints).toBe(4n);
  expect(
    new Progression(new Progression(third).spendPoint({ group: 'skills', key: 'speed' })).availablePoints,
  ).toBe(3n);
  const longRun = { ...createProgression('flat-v1'), level: Number.MAX_SAFE_INTEGER - 10 };
  expect(new Progression(longRun).availablePoints).toBe(2n * BigInt(longRun.level - 1));
});
