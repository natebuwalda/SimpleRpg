import { sampleSkills } from './skill-fixtures';
import { expect, test } from 'vitest';
import { Progression, createProgression, xpForLevel } from '../src/game/progression';
import { World, createCheckpoint, generateWorld, restartCheckpoint } from '../src/game/world';
import { transition } from '../src/game/session';
import { makeCheckpoint } from './fixtures';

test('linear milestones bank two points per level and report lifetime XP', () => {
  const start = createProgression();
  expect(new Progression(start).awardXp(4)).toMatchObject({ level: 1, xp: 4 });
  expect(new Progression(new Progression(start).awardXp(5)).availablePoints).toBe(2n);
  expect(new Progression(start).awardXp(14)).toMatchObject({ level: 2, xp: 9 });
  expect(new Progression(start).awardXp(15)).toMatchObject({ level: 3, xp: 0 });
  const advanced = new Progression(start).awardXp(18);
  expect(advanced).toMatchObject({ level: 3, xp: 3 });
  expect(new Progression(advanced).summary).toBe('Level 3 · 18 / 30 total XP · 4 points available');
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
  const linear = wins.reduce(
    (progress, reward) => new Progression(progress).awardXp(reward),
    createProgression(),
  );
  const flat = wins.reduce(
    (progress, reward) => new Progression(progress).awardXp(reward),
    createProgression('flat-v1'),
  );
  expect(linear).toMatchObject({ level: 8, xp: 25 });
  expect(new Progression(linear).summary).toBe('Level 8 · 165 / 180 total XP · 14 points available');
  expect(flat).toMatchObject({ level: 34, xp: 0 });
  expect(new Progression(flat).summary).toBe('Level 34 · 165 / 170 total XP · 66 points available');
});

test('large XP awards and a capped legacy character use exact milestones', () => {
  const flat = createProgression('flat-v1');
  const advanced = new Progression(flat).awardXp(Number.MAX_SAFE_INTEGER);
  expect(advanced).toMatchObject({ level: 1_801_439_850_948_199, xp: 1 });
  expect(new Progression(advanced).summary).toContain('9007199254740991 / 9007199254740995 total XP');
  const capped = { ...flat, level: Number.MAX_SAFE_INTEGER - 10, xp: 4 };
  expect(new Progression(capped).creditXp(1)).toEqual({ progression: capped, creditedXp: 0 });
});

test('exact linear awards can cross a milestone when the temporary XP sum is unsafe as a number', () => {
  const level = 1_801_439_850_948_197;
  const almost = { ...createProgression(), level, xp: 5 * level - 1 };
  const amount = 12;
  const result = new Progression(almost).creditXp(amount);
  expect(result).toMatchObject({ progression: { level: level + 1, xp: 11 }, creditedXp: amount });
  expect(result.progression).toEqual(new Progression(new Progression(almost).awardXp(6)).awardXp(6));
});

test('can raise a starting Skill of five, rejects Attributes, and refunds old investments', () => {
  const base = { ...makeCheckpoint().character, skills: sampleSkills(5, 0, 0) };
  const earned = new Progression(createProgression()).awardXp(15);
  const combat = { group: 'skills', key: 'melee' } as const;
  const skilled = new Progression(earned).spendPoint(combat);
  expect(new Progression(skilled).spendPoint({ group: 'attributes', key: 'prowess' })).toBe(skilled);
  const legacy = {
    ...skilled,
    investments: { ...skilled.investments, attributes: { prowess: 1, cunning: 0, resistance: 0 } },
  };
  const refunded = new Progression(legacy).refundAttributePoints();
  expect(refunded).toEqual(skilled);
  expect(new Progression(refunded).availablePoints).toBe(new Progression(legacy).availablePoints + 1n);
  expect(new Progression(refunded).applyTo(base)).toMatchObject({
    skills: { melee: 6 },
    attributes: { prowess: 3 },
  });
  const spent = Array.from({ length: 3 }).reduce<typeof refunded>(
    (progress) => new Progression(progress).spendPoint(combat),
    refunded,
  );
  expect(new Progression(spent).spendPoint(combat)).toBe(spent);
  expect(base.skills.melee).toBe(5);
});

test('winning grants one XP once, and entering battle uses the effective build', () => {
  const checkpoint = makeCheckpoint();
  checkpoint.position = { x: 14, y: 15 };
  checkpoint.progression = new Progression(new Progression(createProgression()).awardXp(5)).spendPoint({
    group: 'skills',
    key: 'melee',
  });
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
  expect(new World(checkpoint).findMoreMonsters()).toBe(checkpoint);
  const cleared = {
    ...checkpoint,
    position: { x: 4, y: 3 },
    completedEncounterIds: checkpoint.world.encounters.map((slime) => slime.id),
    progression: new Progression(createProgression()).awardXp(10),
  };
  const wave = new World(cleared).findMoreMonsters({ random: () => 0 });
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
