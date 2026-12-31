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

test('Bloodlust requires a Berserker with a melee weapon, Momentum and a Resource', () => {
  const state = warrior('berserker');
  expect(new Battle(warrior('champion')).canUse('bloodlust')).toBe(false);
  expect(new Battle(warrior('berserker', 0n)).canUse('bloodlust')).toBe(false);
  expect(new Battle({ ...state, meleeWeapon: false }).canUse('bloodlust')).toBe(false);
  state.classAction.currentResources = 0;
  expect(new Battle(state).canUse('bloodlust')).toBe(false);
  state.classAction.currentResources = 1;
  expect(new Battle(state).canUse('bloodlust')).toBe(true);
});

test('Bloodlust spends all Resources on a miss without losing or gaining Momentum', () => {
  const hero = new Battle(warrior('berserker'));
  const next = hero.resolveTurn('bloodlust', { rng: () => 0 });
  expect(next.classAction).toMatchObject({ stacks: 3n, currentResources: 0 });
  expect(next.effects.harm).toBeUndefined();
  expect(next.lastTurn).toContainEqual({ kind: 'bloodlust', tier: 0, cost: 4 });
});

test('one blocked Bloodlust success refreshes Harm at the original tier for two enemy turns', () => {
  const state = warrior('berserker', 5n);
  state.enemyHp = 15;
  state.effects.harm = { tier: 1, remaining: 1 };
  const hero = new Battle(state);
  const rng = scriptedFaces(8, ...Array(hero.pools.attack - 1).fill(1), 8, ...Array(40).fill(1));
  const next = hero.resolveTurn('bloodlust', { rng });
  expect(next.lastTurn?.[0]).toMatchObject({
    kind: 'attack',
    roll: { damage: 0, attack: { successes: 1 }, defense: { successes: 1 } },
  });
  expect(next.lastTurn).toContainEqual({ kind: 'bloodlust', tier: 5, cost: 4 });
  expect(next.classAction).toMatchObject({ stacks: 6n, currentResources: 0 });
  expect(next.enemyHp).toBe(10);
  expect(next.effects.harm).toEqual({ tier: 5, remaining: 1 });
  const end = new Battle(next).resolveTurn('melee', { rng: () => 0 });
  expect(end.enemyHp).toBe(5);
  expect(end.effects.harm).toBeUndefined();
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

test('Spellsword Momentum fuels enchantments without passive dice or Execute', () => {
  const fresh = new Battle(warrior('spellsword', 0n));
  const charged = new Battle(warrior('spellsword', 20n));
  expect(charged.pools).toEqual(fresh.state.heroPools);
  expect(charged.canUse('execute')).toBe(false);
  expect(charged.canUse('bloodlust')).toBe(false);
  expect(charged.canUse('rally')).toBe(false);
  expect(fresh.resolveTurn('momentum', { rng: () => 0 }).classAction).toMatchObject({ stacks: 1n });
});
