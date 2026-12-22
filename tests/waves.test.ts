import { expect, test } from 'vitest';
import { BESTIARY } from '../src/game/monsters';
import { Progression, createProgression } from '../src/game/progression';
import { Wave, isWave } from '../src/game/waves';

test('wave budgets cover all gates and overflow, with the familiar fixed start', () => {
  expect(Array.from({ length: 15 }, (_, index) => new Wave(index + 1).budget)).toEqual([
    3, 3, 3, 4, 4, 5, 5, 6, 6, 7, 8, 9, 10, 11, 12,
  ]);
  expect(new Wave(1022).budget).toBe(1019);
  expect([0, 1, 4.5, 1022, 1023, '2'].map(isWave)).toEqual([false, true, false, true, false, false]);
  expect(
    new Wave(1).selectBestiaryMonsters(() => {
      throw Error('No composition roll on wave 1');
    }),
  ).toEqual(['slime', 'slime', 'slime']);
});

test('each later wave draws distinct, eligible species with the exact composition budget', () => {
  for (const wave of [...Array.from({ length: 14 }, (_, index) => index + 2), 1022]) {
    for (const face of [0, 0.1, 0.49, 0.5, 0.98, 0.9999]) {
      const roster = new Wave(wave).selectBestiaryMonsters(() => face);
      expect(new Set(roster).size).toBe(3);
      const threats = roster.map((id) => BESTIARY[id].threat);
      expect(threats.reduce((a, b) => a + b, 0)).toBe(Math.min(new Wave(wave).budget, 9));
      if (wave < 4) expect(threats).toEqual([1, 1, 1]);
      if (wave < 7) expect(threats).not.toContain(3);
      if (wave >= 12) expect(threats).toEqual([3, 3, 3]);
      expect(new Wave(wave).isValidSpeciesRoster(roster, 'bestiary')).toBe(true);
    }
  }
});

test.each([
  [7, ['1,1,3', '1,2,2']],
  [8, ['1,2,3', '2,2,2']],
  [10, ['1,3,3', '2,2,3']],
] as const)('wave %i can select both approved mixes', (wave, expected) => {
  const mixes = [0, 0.9999]
    .map((face) =>
      new Wave(wave)
        .selectBestiaryMonsters(() => face)
        .map((id) => BESTIARY[id].threat)
        .sort()
        .join(','),
    )
    .sort();
  expect(mixes).toEqual(expected);
});

test('wave validation distinguishes original, migrated, and budget-valid rosters', () => {
  expect(new Wave(1).isValidSpeciesRoster(['slime', 'slime', 'slime'], 'bestiary')).toBe(true);
  expect(new Wave(8).isValidSpeciesRoster(['slime', 'slime', 'slime'], 'legacy-slime')).toBe(true);
  expect(new Wave(2).isValidSpeciesRoster(['slime', 'slime', 'slime'], 'bestiary')).toBe(false);
  expect(new Wave(6).isValidSpeciesRoster(['slime', 'thug', 'pudding'], 'bestiary')).toBe(false);
  expect(new Wave(7).isValidSpeciesRoster(['slime', 'thug', 'pudding'], 'bestiary')).toBe(true);
  expect(new Wave(7).isValidSpeciesRoster(['slime', 'thug', 'pudding'], 'legacy-slime')).toBe(false);
  expect(new Wave(8).isValidSpeciesRoster(['slime', 'thug', 'warg'], 'bestiary')).toBe(false);
});

test('fourteen clears award 81 XP and reach level six on the current curve', () => {
  let progression = createProgression();
  for (let wave = 1; wave <= 14; wave++) {
    for (const species of new Wave(wave).selectBestiaryMonsters(() => 0.5)) {
      progression = new Progression(progression).awardXp(new Wave(wave).monsterStats(species, 'bestiary').xp);
    }
  }
  expect(progression.level).toBe(6);
  expect(new Progression(progression).summary).toContain('81 / 105 total XP');
});
