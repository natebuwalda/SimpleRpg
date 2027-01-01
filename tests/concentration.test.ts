import { expect, test } from 'vitest';
import { Battle } from '../src/game/battle';
import { createSlimeBattle, makeCheckpoint } from './fixtures';
import { scriptedFaces } from './rolls';

const miss = () => 0;
const wizard = { ...makeCheckpoint().character, classId: 'wizard' as const };
const encounter = (hp: number) => createSlimeBattle(hp, wizard, 1, miss);

test('Nuke accepts exactly one reserved point and rejects excess before spending a turn', () => {
  const state = encounter(5);
  const battle = new Battle(state);
  expect(battle.canUse('study', 1, 'nuke')).toBe(true);
  expect(battle.canUse('study', 2, 'nuke')).toBe(false);
  expect(battle.resolveTurn('study', { slot: 'nuke', amount: 2, rng: miss })).toBe(state);
  expect(battle.canUse('study', 2, 'rest')).toBe(true);
});

test('Study reserves four independent slots and releases only the selected one', () => {
  let state = encounter(5);
  for (const slot of ['shield', 'nuke', 'missile', 'rest'] as const) {
    state = new Battle(state).resolveTurn('study', { slot, amount: 1, rng: miss });
  }
  expect(state.classAction).toMatchObject({
    currentResources: 1,
    slots: { shield: 1, nuke: 1, missile: 1, rest: 1 },
  });
  const released = new Battle(state).resolveTurn('study', { slot: 'shield', rng: miss });
  expect(released.classAction).toMatchObject({
    currentResources: 2,
    slots: { shield: 0, nuke: 1, missile: 1, rest: 1 },
  });
  expect(
    new Battle(new Battle(released).resolveTurn('nuke', { rng: miss })).resolveTurn('magic', { rng: miss })
      .lastTurn?.[0],
  ).toMatchObject({ damage: 4 });
  const unprepared = new Battle(released).resolveTurn('study', { slot: 'nuke', rng: miss });
  expect(
    new Battle(new Battle(unprepared).resolveTurn('nuke', { rng: miss })).resolveTurn('magic', { rng: miss })
      .lastTurn?.[0],
  ).toMatchObject({
    damage: 2,
  });
});

test('Rest recovers ten percentage points per reserved point on subsequent turns', () => {
  const studied = new Battle(encounter(5)).resolveTurn('study', {
    slot: 'rest',
    amount: 2,
    rng: scriptedFaces(8, 8, 1, 1, 1, 1, 1),
  });
  expect(studied.classAction).toMatchObject({ concentration: 0.6 });
  expect(new Battle(studied).heroStart.concentration).toBeCloseTo(0.8);
  const next = new Battle(studied).resolveTurn('magic', { rng: miss });
  expect(next.classAction).toMatchObject({ concentration: 0.8 });
  expect(new Battle(next).heroStart.concentration).toBe(1);
});

test('Missile requires a basic Magic success and rolls before Defense, even at reduced Concentration', () => {
  const ready = new Battle(encounter(5)).resolveTurn('study', {
    slot: 'missile',
    amount: 2,
    rng: scriptedFaces(8, 8, 1, 1, 1, 1, 1),
  });
  const magic = new Battle(ready);
  const blanks = Array(ready.heroPools.attack - 1).fill(1);
  const counter = Array(7).fill(1);
  const missed = magic.resolveTurn('magic', { rng: scriptedFaces(1, ...blanks, 1, 1, 1, ...counter) });
  expect(missed.enemyHp).toBe(3);
  const hit = magic.resolveTurn('magic', { rng: scriptedFaces(8, ...blanks, 10, 1, 9, 8, 8, 1, ...counter) });
  expect(hit.enemyHp).toBe(2);
  expect(hit.lastTurn?.[0]).toMatchObject({
    roll: {
      attack: { successes: 1 },
      extraAttack: { original: [10, 1], bonus: [9], successes: 2 },
      defense: { successes: 2 },
      damage: 1,
    },
  });
  const blocked = magic.resolveTurn('magic', { rng: scriptedFaces(8, ...blanks, 1, 1, 8, 1, 1, ...counter) });
  expect(blocked.enemyHp).toBe(3);
  for (const offense of ['melee', 'ranged'] as const) {
    const other = new Battle({ ...ready, offense }).resolveTurn(offense, {
      rng: scriptedFaces(8, ...blanks, 1, 1, 1, ...counter),
    });
    expect(other.enemyHp).toBe(2);
  }
});

test('even an injured Wizard enters each fight at full Concentration', () => {
  const result = new Battle(new Battle(encounter(1)).resolveTurn('nuke', { rng: miss })).resolveTurn(
    'magic',
    { rng: miss },
  );
  expect(result.classAction).toMatchObject({ concentration: 1 });
  expect(result.lastTurn?.[0]).toMatchObject({ kind: 'nuke', damage: 2 });
});

test('only HP lost through Shield reduces Concentration, and healing does not restore it', () => {
  const ready = new Battle(encounter(5)).resolveTurn('study', { slot: 'nuke', amount: 1, rng: miss });
  const shield = new Battle(ready).resolveTurn('study', {
    amount: 1,
    rng: scriptedFaces(8, 8, 8, 1, 1, 1, 1),
  });
  expect(shield).toMatchObject({ heroHp: 3, classAction: { concentration: 0.6 } });
  const healed = new Battle({ ...shield, effects: { aid: { tier: 1, remaining: 2 } } }).resolveTurn('nuke', {
    rng: scriptedFaces(8, 1, 1, 1, 1, 1, 1, 1, 1, 1),
  });
  expect(healed).toMatchObject({ heroHp: 4, classAction: { concentration: 0.6 } });
  expect(
    new Battle(healed).resolveTurn('magic', { rng: scriptedFaces(8, ...Array(50).fill(1)) }).lastTurn,
  ).toContainEqual(expect.objectContaining({ kind: 'nuke', baseDamage: 2, damage: 1 }));
});

test('venom reduces the spell before casting and leaves ordinary Magic intact', () => {
  const battle = encounter(5);
  const poisoned = { ...battle, bossEffects: { ...battle.bossEffects, venom: { stacks: 1, remaining: 1 } } };
  const cast = new Battle(poisoned).resolveTurn('nuke', { rng: miss });
  expect(new Battle(cast).resolveTurn('magic', { rng: miss }).lastTurn).toContainEqual(
    expect.objectContaining({ kind: 'nuke', damage: 1 }),
  );
  const attack = new Battle(poisoned).resolveTurn('magic', { rng: () => 0.75 });
  expect(attack.lastTurn).toContainEqual(
    expect.objectContaining({
      kind: 'attack',
      attacker: 'hero',
      roll: expect.objectContaining({
        attack: expect.objectContaining({ successes: battle.heroPools.attack }),
      }),
    }),
  );
});

test('Rest forecasts only available headroom and does not tick again on a pending turn', () => {
  const state = encounter(5);
  if (state.classAction.kind !== 'nuke') throw new Error('Expected Wizard');
  const classAction = {
    ...state.classAction,
    currentResources: 3,
    concentration: 0.86,
    slots: { ...state.classAction.slots, rest: 2 },
  };
  expect(new Battle({ ...state, classAction }).heroStart.concentration).toBe(1);
  expect(new Battle({ ...state, classAction, heroPending: true }).heroStart.concentration).toBe(0.86);
  const bossEffects = { ...state.bossEffects, venom: { stacks: 1, remaining: 1 } };
  expect(new Battle({ ...state, classAction, bossEffects }).heroStart.concentration).toBeCloseTo(0.86);
});

test('a hit while casting weakens Nuke and a lethal counter prevents resolution', () => {
  const start = encounter(5);
  const cast = new Battle(start).resolveTurn('nuke', { rng: scriptedFaces(8, 8, 1, 1, 1, 1, 1) });
  expect(cast.classAction).toMatchObject({ casting: 'nuke', concentration: 0.6, currentResources: 4 });
  const next = new Battle(cast).resolveTurn('magic', { rng: miss });
  expect(next.lastTurn).toMatchObject([
    { kind: 'nuke', damage: 1 },
    { kind: 'attack', attacker: 'hero' },
    { kind: 'attack', attacker: 'enemy' },
  ]);
  expect(next.classAction).toMatchObject({ currentResources: 4, casting: undefined });
  const lethal = new Battle({
    ...cast,
    heroHp: 1,
    turnOrder: [cast.initiative.enemy, cast.initiative.hero],
  }).resolveTurn('magic', { rng: scriptedFaces(8, 1, 1, 1, 1, 1, 1) });
  expect(lethal).toMatchObject({
    result: 'defeat',
    enemyHp: cast.enemyHp,
    lastTurn: [{ kind: 'attack', attacker: 'enemy' }],
  });
});
