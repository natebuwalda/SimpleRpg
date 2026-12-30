import { Battle } from '../src/game/battle';
import { expect, test, vi } from 'vitest';
import { createSlimeBattle as createBattle, makeCheckpoint } from './fixtures';
import { scriptedFaces } from './rolls';

const starter = makeCheckpoint().character;
const rogue = { ...starter, classId: 'rogue' as const };
const wizard = { ...starter, classId: 'wizard' as const };
const miss = () => 0;
const slimeFirst = () => scriptedFaces(1, 1, 1, 1, 1, 1, 8, 1, 1);

test('Warrior gains for Melee misses and damaging hits and respects capacity', () => {
  const battle = createBattle(5, starter, 1, miss);
  expect(battle.classAction).toMatchObject({ kind: 'momentum', currentResources: 0, maxResources: 5 });
  const melee = new Battle(battle).resolveTurn('melee', {
    rng: scriptedFaces(1, 1, 1, 1, 1, 1, 1, 1, 8, 1, 1, 1, 1, 1, 1),
  });
  expect(melee).toMatchObject({
    heroHp: 4,
    classAction: { currentResources: 2 },
    lastTurn: [
      { attacker: 'hero', resourceGain: 1 },
      { attacker: 'enemy', resourceGain: 1 },
    ],
  });
  const noDamage = new Battle(melee).resolveTurn('melee', { rng: miss });
  expect(noDamage.classAction).toMatchObject({ currentResources: 3 });
  expect(
    new Battle(
      new Battle(new Battle(noDamage).resolveTurn('melee', { rng: miss })).resolveTurn('melee', {
        rng: miss,
      }),
    ).resolveTurn('melee', { rng: miss }).classAction,
  ).toMatchObject({ currentResources: 5 });
});

test('Momentum charges existing stacks; Execute is strict and clears encounter state', () => {
  const battle = createBattle(5, starter, 1, miss);
  const first = new Battle(battle).resolveTurn('momentum', { rng: miss });
  expect(first.classAction).toMatchObject({ stacks: 1n, currentResources: 0 });
  expect(new Battle(first).resolveTurn('momentum', { rng: miss })).toBe(first);
  const earned = new Battle(first).resolveTurn('melee', { rng: miss });
  const second = new Battle(earned).resolveTurn('momentum', { rng: miss });
  expect(second.classAction).toMatchObject({ stacks: 2n, currentResources: 0 });
  const equal = {
    ...second,
    classAction: { kind: 'momentum' as const, stacks: 2n, currentResources: 3, maxResources: 5 },
  };
  const rng = vi.fn(miss);
  expect(new Battle(equal).canUse('execute')).toBe(false);
  expect(new Battle(equal).resolveTurn('execute', { rng })).toBe(equal);
  const executable = { ...equal, enemyHp: 2 };
  expect(new Battle(executable).resolveTurn('execute', { rng })).toMatchObject({
    result: 'victory',
    enemyHp: 0,
    classAction: { stacks: 0n, currentResources: 0 },
    lastTurn: [{ kind: 'execute' }],
  });
  expect(rng).not.toHaveBeenCalled();
  expect(new Battle(executable).resolveTurn('run', { rng }).classAction).toMatchObject({
    stacks: 0n,
    currentResources: 0,
  });
  const doomed = { ...createBattle(1, starter, 1, slimeFirst()), enemyHp: 2, classAction: equal.classAction };
  expect(
    new Battle(doomed).resolveTurn('execute', { rng: scriptedFaces(8, 1, 1, 1, 1, 1, 1, 1, 1) }),
  ).toMatchObject({
    result: 'defeat',
    enemyHp: 2,
    classAction: { stacks: 0n, currentResources: 0 },
    lastTurn: [{ attacker: 'enemy' }],
  });
});

test('Rogue Melee builds stacks on misses and Exploit converts them before dealing direct damage', () => {
  let battle = createBattle(5, rogue, 1, miss, 3);
  const rng = vi.fn(miss);
  expect(new Battle(battle).resolveTurn('exploit', { rng })).toBe(battle);
  expect(rng).not.toHaveBeenCalled();
  for (let i = 0; i < 3; i++) battle = new Battle(battle).resolveTurn('melee', { rng: miss });
  expect(battle).toMatchObject({ enemyHp: 3, classAction: { currentResources: 3, stacks: 3n } });
  const hit = new Battle(battle).resolveTurn('melee', {
    rng: scriptedFaces(8, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1),
  });
  expect(hit).toMatchObject({ enemyHp: 2, classAction: { stacks: 4n, currentResources: 3 } });
  expect(new Battle(battle).resolveTurn('exploit', { rng })).toMatchObject({
    result: 'victory',
    classAction: { currentResources: 5, stacks: 0n },
    lastTurn: [{ kind: 'exploit', damage: 5, stacks: 3n, resourceGain: 2, currentResources: 5 }],
  });
  expect(rng).not.toHaveBeenCalled();
});

test('a Rogue entering at zero can Prepare and win the next round’s initiative tie-break', () => {
  const opening = createBattle(5, rogue, 1, slimeFirst(), 0);
  expect(opening.classAction.currentResources).toBe(1);
  expect(new Battle(opening).canUse('prepare')).toBe(true);
  const stacked = new Battle(opening).resolveTurn('melee', { rng: miss });
  expect(new Battle(stacked).canUse('exploit')).toBe(false);
  const prepared = new Battle(stacked).resolveTurn('prepare', { rng: scriptedFaces(8, 1, 1, 1, 1, 1, 1) });
  expect(prepared).toMatchObject({
    heroHp: 4,
    classAction: { currentResources: 0, stacks: 1n },
    turnOrder: [
      { combatant: 'hero', successes: 1 },
      { combatant: 'enemy', successes: 1 },
    ],
    lastTurn: [{ attacker: 'enemy' }, { kind: 'prepare', successes: 1 }],
  });
  expect(new Battle(prepared).canUse('prepare')).toBe(false);
  expect(new Battle(prepared).canUse('exploit')).toBe(true);
});

test('Study reserves a chosen amount, shields every hit, and releases at zero available', () => {
  const battle = createBattle(5, wizard, 9, scriptedFaces(8, 1, 1, 1, 1, 1, ...Array(11).fill(1)));
  expect(battle.classAction).toMatchObject({ currentResources: 5, maxResources: 5, slots: { shield: 0 } });
  const rng = vi.fn(miss);
  for (const invalid of [undefined, 0, -1, 1.5, 6, Infinity]) {
    expect(new Battle(battle).resolveTurn('study', { rng, amount: invalid })).toBe(battle);
  }
  expect(rng).not.toHaveBeenCalled();
  const incoming = [8, 8, 8, ...Array(8).fill(1), 1, 1, 1, 1];
  const shield = new Battle(battle).resolveTurn('study', { rng: scriptedFaces(...incoming), amount: 3 });
  expect(shield).toMatchObject({
    heroHp: 5,
    classAction: { currentResources: 2, slots: { shield: 3 } },
    lastTurn: [
      { kind: 'study', reservedResources: 3 },
      { attacker: 'enemy', absorbed: 3 },
    ],
  });
  const nukeRound = [...Array(11).fill(1), ...incoming];
  const once = new Battle(shield).resolveTurn('nuke', { rng: scriptedFaces(...incoming) });
  const twice = new Battle(once).resolveTurn('nuke', { rng: scriptedFaces(...nukeRound) });
  expect(twice).toMatchObject({
    heroHp: 5,
    enemyHp: 9,
    classAction: { currentResources: 0, slots: { shield: 3 } },
    lastTurn: [
      { kind: 'nuke', damage: 2, currentResources: 1 },
      { kind: 'casting', currentResources: 0 },
      { attacker: 'enemy', absorbed: 3 },
    ],
  });
  expect(new Battle(twice).resolveTurn('nuke', { rng })).toBe(twice);
  const released = new Battle(twice).resolveTurn('study', { rng: scriptedFaces(...nukeRound) });
  expect(released).toMatchObject({
    heroHp: 2,
    classAction: { currentResources: 3, slots: { shield: 0 } },
    lastTurn: [{ kind: 'nuke', damage: 2 }, { kind: 'study', reservedResources: 0 }, { attacker: 'enemy' }],
  });
});

test('a later Study cannot change an earlier hit and an earlier defeat prevents it', () => {
  const opening = createBattle(5, wizard, 1, slimeFirst());
  const hit = [8, 8, 1, 1, 1, 1, 1];
  const reserved = new Battle(opening).resolveTurn('study', { rng: scriptedFaces(...hit), amount: 2 });
  expect(reserved).toMatchObject({
    heroHp: 3,
    lastTurn: [{ attacker: 'enemy' }, { kind: 'study', reservedResources: 2 }],
  });
  expect(new Battle(reserved).resolveTurn('study', { rng: scriptedFaces(...hit) })).toMatchObject({
    heroHp: 3,
    lastTurn: [
      { attacker: 'enemy', absorbed: 2 },
      { kind: 'study', reservedResources: 0 },
    ],
  });
  expect(
    new Battle({ ...opening, heroHp: 1 }).resolveTurn('study', { rng: scriptedFaces(...hit), amount: 2 }),
  ).toMatchObject({
    result: 'defeat',
    lastTurn: [{ attacker: 'enemy' }],
    classAction: { slots: { shield: 0 } },
  });
});
