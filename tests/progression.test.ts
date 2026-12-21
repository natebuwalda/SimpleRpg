import { sampleSkills } from './skill-fixtures';
import { expect, test } from 'vitest';
import {
  availablePoints,
  awardXp,
  createProgression,
  creditXp,
  effectiveCharacter,
  progressionSummary,
  refundAttributePoints,
  spendPoint,
  xpForLevel,
} from '../src/game/progression';
import { createCheckpoint, findMoreMonsters, generateWorld, restartCheckpoint } from '../src/game/world';
import { transition } from '../src/game/session';
import { makeCheckpoint } from './fixtures';

test('linear milestones bank two points per level and report lifetime XP', () => {
  const start = createProgression();
  expect(awardXp(start, 4)).toMatchObject({ level: 1, xp: 4 });
  expect(availablePoints(awardXp(start, 5))).toBe(2n);
  expect(awardXp(start, 14)).toMatchObject({ level: 2, xp: 9 });
  expect(awardXp(start, 15)).toMatchObject({ level: 3, xp: 0 });
  const advanced = awardXp(start, 18);
  expect(advanced).toMatchObject({ level: 3, xp: 3 });
  expect(progressionSummary(advanced)).toBe('Level 3 · 18 / 30 total XP · 4 points available');
  expect([1, 2, 3, 4, 5, 6].map((level) => xpForLevel(level, 'linear-v1'))).toEqual([
    0n,
    5n,
    15n,
    30n,
    50n,
    75n,
  ]);
});

test('ten waves spread new and legacy levels without changing the total XP earned', () => {
  const wins = Array.from({ length: 30 }, (_, index) => Math.floor(index / 3) + 1);
  const linear = wins.reduce((progress, reward) => awardXp(progress, reward), createProgression());
  const flat = wins.reduce((progress, reward) => awardXp(progress, reward), createProgression('flat-v1'));
  expect(linear).toMatchObject({ level: 8, xp: 25 });
  expect(progressionSummary(linear)).toBe('Level 8 · 165 / 180 total XP · 14 points available');
  expect(flat).toMatchObject({ level: 34, xp: 0 });
  expect(progressionSummary(flat)).toBe('Level 34 · 165 / 170 total XP · 66 points available');
});

test('large XP awards and a capped legacy character use exact milestones', () => {
  const flat = createProgression('flat-v1');
  const advanced = awardXp(flat, Number.MAX_SAFE_INTEGER);
  expect(advanced).toMatchObject({ level: 1_801_439_850_948_199, xp: 1 });
  expect(progressionSummary(advanced)).toContain('9007199254740991 / 9007199254740995 total XP');
  const capped = { ...flat, level: Number.MAX_SAFE_INTEGER - 10, xp: 4 };
  expect(creditXp(capped, 1)).toEqual({ progression: capped, creditedXp: 0 });
});

test('exact linear awards can cross a milestone when the temporary XP sum is unsafe as a number', () => {
  const level = 1_801_439_850_948_197;
  const almost = { ...createProgression(), level, xp: 5 * level - 1 };
  const amount = 12;
  const result = creditXp(almost, amount);
  expect(result).toMatchObject({ progression: { level: level + 1, xp: 11 }, creditedXp: amount });
  expect(result.progression).toEqual(awardXp(awardXp(almost, 6), 6));
});

test('can raise a starting Skill of five, rejects Attributes, and refunds old investments', () => {
  const base = { ...makeCheckpoint().character, skills: sampleSkills(5, 0, 0) };
  const earned = awardXp(createProgression(), 15);
  const combat = { group: 'skills', key: 'melee' } as const;
  const skilled = spendPoint(earned, combat);
  expect(spendPoint(skilled, { group: 'attributes', key: 'prowess' })).toBe(skilled);
  const legacy = {
    ...skilled,
    investments: { ...skilled.investments, attributes: { prowess: 1, cunning: 0, resistance: 0 } },
  };
  const refunded = refundAttributePoints(legacy);
  expect(refunded).toEqual(skilled);
  expect(availablePoints(refunded)).toBe(availablePoints(legacy) + 1n);
  expect(effectiveCharacter(base, refunded)).toMatchObject({
    skills: { melee: 6 },
    attributes: { prowess: 3 },
  });
  const spent = Array.from({ length: 3 }).reduce<typeof refunded>(
    (progress) => spendPoint(progress, combat),
    refunded,
  );
  expect(spendPoint(spent, combat)).toBe(spent);
  expect(base.skills.melee).toBe(5);
});

test('winning grants one XP once, and entering battle uses the effective build', () => {
  const checkpoint = makeCheckpoint();
  checkpoint.position = { x: 14, y: 15 };
  checkpoint.progression = spendPoint(awardXp(createProgression(), 5), { group: 'skills', key: 'melee' });
  const battle = transition({ kind: 'exploring', checkpoint }, { type: 'move', direction: 'right' }, () => 0);
  expect(battle).toMatchObject({ kind: 'battle', battle: { heroPools: { attack: 6 } } });
  expect(transition(battle, { type: 'run' })).toMatchObject({
    checkpoint: { progression: checkpoint.progression },
  });
  let roll = 0;
  const won = transition(battle, { type: 'melee' }, () => (roll++ < 6 ? 0.8 : 0));
  expect(won).toMatchObject({
    kind: 'victory',
    checkpoint: { progression: { level: 2, xp: 1 }, completedEncounterIds: ['slime-1'] },
  });
  expect(transition(won, { type: 'melee' })).toBe(won);
  expect(transition(won, { type: 'acknowledgeVictory' })).toMatchObject({
    checkpoint: { progression: { xp: 1 } },
  });
});

test('finds a wave only after clearing and restarts with original placements and advancement', () => {
  const checkpoint = createCheckpoint(generateWorld(() => 0));
  expect(findMoreMonsters(checkpoint)).toBe(checkpoint);
  const cleared = {
    ...checkpoint,
    position: { x: 4, y: 3 },
    completedEncounterIds: checkpoint.world.encounters.map((slime) => slime.id),
    progression: awardXp(createProgression(), 10),
  };
  const wave = findMoreMonsters(cleared, () => 0);
  expect(wave.completedEncounterIds).toEqual([]);
  expect(wave.world.tiles).not.toEqual(cleared.world.tiles);
  expect(wave.position).toEqual(wave.world.spawn);
  expect(restartCheckpoint(wave)).toMatchObject({
    world: checkpoint.world,
    progression: cleared.progression,
    hp: 9,
    position: checkpoint.world.spawn,
  });
});
