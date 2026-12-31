import { test, expect } from 'vitest';
import { Battle, createBattle } from '../src/game/battle';
import { transition } from '../src/game/session';
import { makeCheckpoint } from './fixtures';

const miss = () => 0;
const hit = () => 0.8;
const potion = 'health-potion:common:1';
const character = { ...makeCheckpoint().character, specialization: 'berserker' as const };
function fight() {
  return createBattle({
    baseCharacter: character,
    heroHp: 3,
    weapon: { offense: 'melee', meleeWeapon: true, tier: 2 },
    gearActions: { aid: 1 },
    enemy: { species: 'slime', stats: { maxHp: 30, attack: 4, defense: 1, initiative: 1, xp: 1 } },
    rng: miss,
  });
}
function rage(debt = 0) {
  const s = new Battle(fight()).resolveTurn('rage');
  if (s.classAction.kind !== 'momentum') throw Error();
  return {
    ...s,
    heroPools: { attack: 5, defense: 3 },
    classAction: { ...s.classAction, debt, stacks: 1n, currentResources: 1 },
  };
}
test('free melee-only Rage changes commands without spending a turn', () => {
  const s = fight();
  expect(new Battle({ ...s, meleeWeapon: false }).canUse('rage')).toBe(false);
  const next = new Battle(s).resolveTurn('rage');
  expect(next.lastTurn).toBe(s.lastTurn);
  expect(next.classAction).toEqual({ ...s.classAction, debt: 0 });
  const b = new Battle(next);
  for (const c of ['run', 'melee', 'rage', 'secondWind', 'momentum', 'rampage', 'recklessBlow'] as const)
    expect(b.canUse(c)).toBe(false);
  expect(b.canUse('frenzy')).toBe(true);
  expect(b.itemUnavailableReason(potion)).toBeTruthy();
});
test('Frenzy makes two independently defended attacks at 75%, one stack and one Stamina per action', () => {
  const s = rage();
  const next = new Battle(s).resolveTurn('frenzy', { rng: hit });
  expect(next.enemyHp).toBe(20);
  expect(next.heroHp).toBe(3);
  expect(next.classAction).toMatchObject({ stacks: 2n, debt: 1, currentResources: 3 });
  expect(s.classAction.debt).toBe(0);
  expect(new Battle(s).resolveTurn('frenzy', { rng: miss }).classAction).toMatchObject({
    stacks: 1n,
    currentResources: 2,
  });
  const blocked = new Battle({
    ...s,
    heroPools: { attack: 2, defense: 3 },
    classAction: { ...s.classAction, stacks: 0n },
  }).resolveTurn('frenzy', { rng: hit });
  expect(blocked.classAction).toMatchObject({ stacks: 0n });
});
test('Reckless Blow drops Defense for the whole round, including faster enemies', () => {
  const s = rage();
  for (const turnOrder of [s.turnOrder, [s.initiative.enemy, s.initiative.hero] as const]) {
    const next = new Battle({ ...s, turnOrder }).resolveTurn('recklessBlow', { rng: hit });
    expect(next.enemyHp).toBe(20);
    expect(next.classAction).toMatchObject({ debt: 4, currentResources: 2, stacks: 2n });
    expect(next.heroHp).toBe(3);
  }
});
test('Bloodlust leaves Harm to eat, even with no Stamina, and Feast never halves stacks', () => {
  const s = rage(2);
  let rolls = 1;
  const next = new Battle(s).resolveTurn('bloodlust', { rng: () => (rolls-- > 0 ? hit() : miss()) });
  expect(next.classAction).toMatchObject({ currentResources: 0, stacks: 2n });
  const fed = new Battle(next).resolveTurn('bloodFeast', { rng: miss });
  expect(fed.classAction).toMatchObject({ debt: 1, stacks: 2n });
  expect(fed.effects.harm).toBeUndefined();
});
test('Rampage settles immediately on a miss or mutual kill without a grace turn', () => {
  const s = rage(2);
  const next = new Battle(s).resolveTurn('rampage', { rng: miss });
  expect(next.heroHp).toBe(1);
  expect(next.classAction).not.toHaveProperty('debt');
  expect(new Battle(next).canUse('run')).toBe(true);
  const dead = new Battle({ ...rage(3), enemyHp: 10 }).resolveTurn('rampage', { rng: hit });
  expect(dead).toMatchObject({ result: 'defeat', heroHp: 0, enemyHp: 0 });
  expect(dead.lastTurn).toContainEqual({ kind: 'rageEnd', deathByVictory: true, debt: 3 });
});
test('a faster enemy dying to Harm gives one Aid tick and one final choice', () => {
  const s = rage(5);
  const next = new Battle({
    ...s,
    enemyHp: 1,
    turnOrder: [s.initiative.enemy, s.initiative.hero],
    effects: { aid: { tier: 1, remaining: 2 }, harm: { tier: 2, remaining: 2 } },
  }).resolveTurn('frenzy', { rng: hit });
  expect(next).toMatchObject({ result: 'active', enemyHp: 0, classAction: { debt: 4 } });
  const b = new Battle(next);
  expect(b.canUse('aid')).toBe(false);
  expect(b.canUse('frenzy')).toBe(false);
  expect(b.resolveTurn('bloodFeast')).toMatchObject({ result: 'victory', heroHp: 1 });
  expect(b.resolveTurn('acceptPain').result).toBe('defeat');
});
test('Health potion pays debt even at full Health and is consumed once', () => {
  const s = rage();
  const b = new Battle({
    ...s,
    heroHp: s.maxHeroHp,
    enemyHp: 0,
    classAction: { ...s.classAction, debt: s.maxHeroHp },
    items: { ...s.items, consumables: { [potion]: 1 } },
  });
  expect(b.itemUnavailableReason(potion)).toBeNull();
  const next = b.resolveTurn({ type: 'useItem', item: potion });
  expect(next).toMatchObject({ heroHp: 2, result: 'victory', consumed: [potion] });
  expect(new Battle(next).canUse('acceptPain')).toBe(false);
});
test('rewards wait for recovery and Second Wind keeps the full 10% per stack', () => {
  const checkpoint = { ...makeCheckpoint(), character };
  const s = rage(3);
  const pending = transition(
    {
      kind: 'battle',
      battle: { ...s, enemyHp: 1 },
      checkpoint,
      returnPosition: checkpoint.position,
      encounterId: 'monster-1',
    },
    { type: 'frenzy' },
    hit,
  );
  if (pending.kind !== 'battle') throw Error('Premature settlement');
  expect(pending.checkpoint).toEqual(checkpoint);
  const lost = transition(pending, { type: 'acceptPain' }, miss);
  expect(lost).toMatchObject({
    kind: 'defeat',
    checkpoint: { gold: checkpoint.gold, progression: checkpoint.progression },
  });
  const won = transition(pending, { type: 'secondWind' }, miss);
  expect(won).toMatchObject({ kind: 'victory', checkpoint: { hp: Math.ceil(s.maxHeroHp * 0.2) } });
});
