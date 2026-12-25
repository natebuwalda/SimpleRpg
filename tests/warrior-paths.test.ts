import { expect, test } from 'vitest';
import { Battle } from '../src/game/battle';
import { MAX_COMBAT_POOL, rollChampionPool } from '../src/game/dice';
import { createSlimeBattle, makeCheckpoint } from './fixtures';
import { scriptedFaces } from './rolls';
import type { WarriorPath } from '../src/game/specialization';

function warrior(specialization: WarriorPath, stacks = 3n) {
  const state = createSlimeBattle(3, { ...makeCheckpoint().character, specialization }, 1, () => 0);
  if (state.classAction.kind !== 'momentum') throw new Error('Expected Momentum');
  return { ...state, classAction: { ...state.classAction, stacks, currentResources: 4 } };
}

test('Champion rolls two dice per ten including bonus tens and terminates at the pool limit', () => {
  expect(rollChampionPool(1, scriptedFaces(10, 10, 1, 8, 9))).toEqual({
    original: [10],
    bonus: [10, 1, 8, 9],
    successes: 4,
  });
  expect(rollChampionPool(1, () => 0.99).successes).toBe(MAX_COMBAT_POOL);
});

test('Rally sacrifices all stacks for missing Health and leaves Resources for Execute', () => {
  const state = warrior('champion');
  const hero = new Battle(state);
  expect(hero.canUse('execute')).toBe(true);
  const next = hero.resolveTurn('rally', { rng: () => 0 });
  expect(next.heroHp).toBe(3 + Math.ceil(state.maxHeroHp * 0.15));
  expect(next.classAction).toMatchObject({ stacks: 0n, currentResources: 4 });
  expect(new Battle(next).canUse('rally')).toBe(false);
  expect(hero.canUse('secondWind')).toBe(false);
});

test.each(['champion', 'berserker'] as const)(
  '%s builds stacks manually and gains a Resource on a missed Strike',
  (path) => {
    const hero = new Battle(warrior(path));
    expect(hero.resolveTurn('momentum', { rng: () => 0 }).classAction).toMatchObject({
      stacks: 4n,
      currentResources: 1,
    });
    expect(hero.resolveTurn('melee', { rng: () => 0 }).classAction).toMatchObject({
      stacks: 3n,
      currentResources: 5,
    });
  },
);

test.each(['ranged', 'magic'] as const)('Berserker Momentum does not boost %s attacks', (offense) => {
  const state = { ...warrior('berserker'), offense, meleeWeapon: false };
  const hero = new Battle(state);
  expect(hero.pools).toEqual(state.heroPools);
  const turn = hero.resolveTurn(offense, { rng: () => 0 });
  expect(turn.lastTurn?.[0]).toMatchObject({
    roll: { attack: { original: Array(state.heroPools.attack).fill(1) } },
  });
});

test('Berserker gains two Strike dice per stack and spends all stacks on Second Wind', () => {
  const state = warrior('berserker');
  const hero = new Battle(state);
  expect(hero.canUse('execute')).toBe(false);
  expect(hero.canUse('rally')).toBe(false);
  expect(hero.pools).toEqual({ attack: state.heroPools.attack + 6, defense: state.heroPools.defense });
  const next = hero.resolveTurn('secondWind', { rng: () => 0 });
  expect(next.heroHp).toBe(Math.min(3 + Math.ceil(state.maxHeroHp * 0.3), state.maxHeroHp));
  expect(next.classAction).toMatchObject({ stacks: 0n, currentResources: 4 });
});

test('only the Champion side of opposed rolls gets recursive dice', () => {
  const state = warrior('champion', 0n);
  const hero = new Battle(state);
  const faces = (size: number, extras: number) => [10, ...Array(size - 1 + extras).fill(1)];
  const rng = scriptedFaces(
    ...faces(hero.pools.attack, 2),
    ...faces(state.enemy.stats.defense, 1),
    ...faces(state.enemy.stats.attack, 1),
    ...faces(hero.pools.defense, 2),
  );
  expect(hero.resolveTurn('melee', { rng }).lastTurn).toMatchObject([
    { attacker: 'hero', roll: { attack: { bonus: [1, 1] }, defense: { bonus: [1] } } },
    { attacker: 'enemy', roll: { attack: { bonus: [1] }, defense: { bonus: [1, 1] } } },
  ]);
});

test.each([
  ['champion', 'rally', 15],
  ['berserker', 'secondWind', 29],
] as const)('%s recovery spends Momentum alone and rounds the total once', (path, command, amount) => {
  const state = warrior(path);
  const ready = {
    ...state,
    maxHeroHp: 95,
    heroHp: 34,
    classAction: { ...state.classAction, currentResources: 0 },
  };
  expect(new Battle(warrior(path, 0n)).canUse(command)).toBe(false);
  expect(new Battle({ ...ready, heroHp: 95 }).canUse(command)).toBe(false);
  const next = new Battle(ready).resolveTurn(command, { rng: () => 0 });
  expect(next.heroHp).toBe(34 + amount);
  expect(next.classAction).toMatchObject({ stacks: 0n, currentResources: 0 });
  const capped = new Battle({ ...ready, heroHp: 94 }).resolveTurn(command, { rng: () => 0 });
  expect(capped.heroHp).toBe(95);
  expect(capped.lastTurn).toContainEqual({ kind: command, amount: 1 });
});

test.each(['champion', 'berserker'] as const)(
  '%s Momentum attacks with existing stacks and pays even on a hit',
  (path) => {
    const hero = new Battle(warrior(path, 2n));
    const dice = hero.pools.attack - 1;
    let rolled = 0;
    const next = hero.resolveTurn('momentum', { rng: () => (rolled++ === 0 ? 0.75 : 0) });
    expect(next.enemyHp).toBe(hero.state.enemyHp - 1);
    expect(next.classAction).toMatchObject({ stacks: 3n, currentResources: 2 });
    expect(next.lastTurn?.[0]).toMatchObject({
      kind: 'attack',
      resourceGain: 0,
      roll: { attack: { original: [8, ...Array(dice - 1).fill(1)] } },
    });
  },
);

test('a lethal Momentum attack skips retaliation and ends the encounter', () => {
  const hero = new Battle({ ...warrior('champion', 0n), enemyHp: 1 });
  const next = hero.resolveTurn('momentum', { rng: scriptedFaces(10, 10, 1, 1, 1, 1, 1, 1, 1, 1, 1) });
  expect(next.result).toBe('victory');
  expect(next.lastTurn).toMatchObject([
    { attacker: 'hero', roll: { attack: { bonus: [1, 1, 1, 1] } } },
    { kind: 'momentum' },
  ]);
  expect(next.classAction).toMatchObject({ stacks: 0n });
});
