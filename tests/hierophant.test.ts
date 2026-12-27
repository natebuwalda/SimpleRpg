import { expect, test } from 'vitest';
import { Battle, createBattle } from '../src/game/battle';
import { createStarterCharacter } from '../src/game/character';
import { classActions } from '../src/game/combat-actions';
import { canChoosePath, isPathFor } from '../src/game/specialization';

const miss = () => 0;
const cleric = { ...createStarterCharacter(), classId: 'cleric' as const };
const hero = {
  ...cleric,
  specialization: 'hierophant' as const,
  attributes: { prowess: 3, cunning: 4, resistance: 4 },
  skills: { ...cleric.skills, medicine: 4, arcana: 8, defense: 4 },
};
function start(currentResources: number, baseCharacter: typeof cleric = hero, initiative = 1) {
  return createBattle({
    heroHp: 2,
    baseCharacter,
    currentResources,
    rng: miss,
    enemy: { species: 'slime', stats: { attack: 1, defense: 1, maxHp: 30, initiative, xp: 1 } },
  });
}

test('only an advanced Cleric has Balance', () => {
  expect(canChoosePath('cleric', 9)).toBe(false);
  expect(canChoosePath('cleric', 10)).toBe(true);
  expect(isPathFor('wizard', 'hierophant')).toBe(false);
  expect(classActions(hero)).toEqual(['heal', 'smite', 'balance']);
  const base = start(1, cleric);
  expect(new Battle(base).resolveTurn('balance')).toBe(base);
  expect(new Battle(start(4)).canUse('balance')).toBe(false);
});

test.each([0, 8])('Balance from %i consumes a turn and changes the following Defense roll', (d) => {
  const result = new Battle(start(d)).resolveTurn('balance', { rng: miss });
  expect(result.heroHp).toBe(2);
  expect(result.enemyHp).toBe(30);
  expect(result.lastTurn).toMatchObject([
    { kind: 'balance', currentResources: 4 },
    { kind: 'attack', roll: { defense: { original: Array(10).fill(1) } } },
  ]);
  const slow = new Battle(start(d, hero, 99)).resolveTurn('balance', { rng: miss });
  expect(slow.lastTurn?.[0]).toMatchObject({
    kind: 'attack',
    roll: { defense: { original: Array(8).fill(1) } },
  });
});
test.each([
  [0, 8],
  [1, 8],
  [2, 9],
  [3, 9],
  [4, 10],
  [5, 9],
  [6, 9],
  [7, 8],
  [8, 8],
])('Defense at %i Devotion uses the graduated curve', (d, total) => {
  const pools = new Battle(start(d)).pools;
  expect(pools.defense).toBe(total);
  expect(pools.attack).toBe(start(d).heroPools.attack);
});
test('both odd midpoints peak and Balance rounds up', () => {
  const odd = { ...hero, attributes: { ...hero.attributes, cunning: 5 } };
  for (const d of [4, 5]) expect(new Battle(start(d, odd)).pools.defense).toBe(10);
  expect(new Battle(start(4, odd)).resolveTurn('balance', { rng: miss }).classAction.currentResources).toBe(
    5,
  );
});
test.each([
  ['heal', 10, 3],
  ['smite', 15, 5],
] as const)('%s rolls at pre-action Devotion, then Defense uses the new value', (command, dice, next) => {
  const result = new Battle(start(4)).resolveTurn(command, { rng: miss });
  expect(result.classAction.currentResources).toBe(next);
  expect(result.lastTurn).toMatchObject([
    { kind: command, roll: { original: Array(dice).fill(1) } },
    { kind: 'attack', roll: { defense: { original: Array(9).fill(1) } } },
  ]);
});
test('Growth changes the balance check before the action', () => {
  const grown = { ...start(3), effects: { growth: { tier: 1, remaining: 1 } } };
  expect(new Battle(grown).canUse('balance')).toBe(false);
  expect(new Battle(grown).resolveTurn('smite', { rng: miss }).lastTurn).toContainEqual(
    expect.objectContaining({
      kind: 'smite',
      roll: expect.objectContaining({ original: Array(15).fill(1) }),
    }),
  );
});
test('Equilibrium respects the 1024 dice cap and existing damage limit', () => {
  const high = { ...hero, skills: { ...hero.skills, arcana: 1000, defense: 1020 } };
  const battle = new Battle(start(4, high));
  expect(battle.pools.defense).toBe(1024);
  const result = battle.resolveTurn('smite', { rng: () => 0.8 });
  expect(result.enemyHp).toBe(26);
  expect(result.lastTurn?.[0]).toMatchObject({ kind: 'smite', roll: { successes: 1024 } });
});

test('fractional Equilibrium does not lose a die at an exact integer boundary', () => {
  const veteran = {
    ...hero,
    attributes: { ...hero.attributes, cunning: 18 },
    skills: { ...hero.skills, defense: 106 },
  };
  expect(new Battle(start(6, veteran)).pools.defense).toBe(125);
});

test('Equilibrium enhances the spell pool without multiplying Diplomacy dice', () => {
  const favored = { ...hero, skills: { ...hero.skills, diplomacy: 4 } };
  const s = new Battle(start(4, favored)).resolveTurn('smite', { rng: () => 0.75 });
  expect(s.lastTurn?.[0]).toMatchObject({
    kind: 'smite',
    amount: 8,
    roll: { successes: 15 },
    favor: { successes: 4 },
    currentResources: 5,
  });
});
