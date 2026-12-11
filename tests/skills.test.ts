import { expect, test } from 'vitest';
import { emptySkills, isStartingAllocation, SKILL_KEYS } from '../src/game/skills';
import { availablePoints, spendPoint, awardXp, createProgression } from '../src/game/progression';

test('starting skills require all thirteen keys, exactly twelve points, and a five-point cap', () => {
  const valid = { ...emptySkills(), melee: 5, defense: 4, detection: 3 };
  expect(SKILL_KEYS).toHaveLength(13);
  expect(isStartingAllocation(valid)).toBe(true);
  expect(isStartingAllocation({ ...valid, melee: 6, defense: 3 })).toBe(false);
  expect(isStartingAllocation({ ...valid, extra: 0 })).toBe(false);
  expect(isStartingAllocation({ ...valid, stealth: undefined })).toBe(false);
});

test('level gains yield two points and preserve exact legacy budgets', () => {
  const third = awardXp(createProgression(), 15);
  expect(availablePoints(third)).toBe(4n);
  expect(availablePoints(spendPoint(third, { group: 'skills', key: 'speed' }))).toBe(3n);
  const longRun = { ...createProgression('flat-v1'), level: Number.MAX_SAFE_INTEGER - 10 };
  expect(availablePoints(longRun)).toBe(2n * BigInt(longRun.level - 1));
});
