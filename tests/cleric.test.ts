import { Battle } from '../src/game/battle';
import { Progression } from '../src/game/progression';
import { describe, expect, test, vi } from 'vitest';
import { getClericPool } from '../src/game/combat-actions';
import { createSlimeBattle as createBattle, makeCheckpoint } from './fixtures';
import { scriptedFaces } from './rolls';

const starter = makeCheckpoint().character;
const cleric = { ...starter, classId: 'cleric' as const };
const miss = () => 0;
const attackMisses = [1, 1, 1, 1, 1, 1, 1];
const fourSuccesses = [10, 8, 8, 10];
const open = (hp = 1, current = 3) => createBattle(hp, cleric, 1, miss, current);

test('Heal uses the pre-spend cap, bonus dice and missing HP', () => {
  const capped = new Battle(open()).resolveTurn('heal', {
    rng: scriptedFaces(...fourSuccesses, ...attackMisses),
  });
  expect(capped).toMatchObject({
    heroHp: 4,
    classAction: { currentResources: 2, maxResources: 5 },
    lastTurn: [
      { kind: 'heal', amount: 3, currentResources: 2, roll: { successes: 4, bonus: [10] } },
      { kind: 'attack', attacker: 'enemy' },
    ],
  });
  expect(
    new Battle(open(4)).resolveTurn('heal', { rng: scriptedFaces(...fourSuccesses, ...attackMisses) }),
  ).toMatchObject({
    heroHp: 5,
    classAction: { currentResources: 2 },
    lastTurn: [{ kind: 'heal', amount: 1 }, { kind: 'attack' }],
  });
  expect(new Battle(open(5)).resolveTurn('heal', { rng: miss })).toMatchObject({
    heroHp: 5,
    classAction: { currentResources: 2 },
    lastTurn: [{ kind: 'heal', amount: 0 }, { kind: 'attack' }],
  });
  expect(new Battle(open()).resolveTurn('heal', { rng: miss })).toMatchObject({
    heroHp: 1,
    classAction: { currentResources: 2 },
  });
});

test('Smite uses the pre-gain empty portion, skips defense and still gains on zero successes', () => {
  const round = new Battle(open()).resolveTurn('smite', {
    rng: scriptedFaces(...fourSuccesses, ...attackMisses),
  });
  expect(round).toMatchObject({
    enemyHp: 1,
    classAction: { currentResources: 4 },
    lastTurn: [
      { kind: 'smite', amount: 2, roll: { successes: 4 } },
      { kind: 'attack', attacker: 'enemy' },
    ],
  });
  expect(new Battle(open()).resolveTurn('smite', { rng: miss })).toMatchObject({
    enemyHp: 3,
    classAction: { currentResources: 4 },
    lastTurn: [{ kind: 'smite', amount: 0 }, { kind: 'attack' }],
  });
  const lethal = new Battle(open(5, 0)).resolveTurn('smite', { rng: scriptedFaces(...fourSuccesses) });
  expect(lethal).toMatchObject({
    result: 'victory',
    enemyHp: 0,
    classAction: { currentResources: 1 },
    lastTurn: [{ kind: 'smite', amount: 4, currentResources: 1 }],
  });
});

test('resource bounds and class restrictions reject without taking a turn', () => {
  const rng = vi.fn(miss);
  const cases = [
    [open(5, 0), 'heal'],
    [open(5, 5), 'smite'],
    [createBattle(5, starter, 1, miss), 'heal'],
    [createBattle(5, starter, 1, miss), 'smite'],
    [open(5), 'nuke'],
  ] as const;
  for (const [battle, command] of cases) {
    expect(new Battle(battle).canUse(command)).toBe(false);
    expect(new Battle(battle).resolveTurn(command, { rng })).toBe(battle);
  }
  expect(rng).not.toHaveBeenCalled();
});

test('both actions follow initiative, and a lethal earlier attack prevents their resource changes', () => {
  for (const command of ['heal', 'smite'] as const) {
    const battle = createBattle(1, cleric, 1, scriptedFaces(1, 1, 1, 1, 1, 1, 8, 1, 1), 3);
    expect(
      new Battle(battle).resolveTurn(command, { rng: scriptedFaces(8, 1, 1, 1, 1, 1, 1) }),
    ).toMatchObject({
      result: 'defeat',
      classAction: { currentResources: 3 },
      lastTurn: [{ kind: 'attack', attacker: 'enemy' }],
    });
  }
  const battle = createBattle(2, cleric, 1, scriptedFaces(1, 1, 1, 1, 1, 1, 8, 1, 1), 3);
  expect(
    new Battle(battle).resolveTurn('heal', { rng: scriptedFaces(8, 1, 1, 1, 1, 1, 1, ...fourSuccesses) }),
  ).toMatchObject({
    heroHp: 4,
    lastTurn: [
      { kind: 'attack', attacker: 'enemy' },
      { kind: 'heal', amount: 3 },
    ],
  });
});

test('Melee and Run use the normal pools without changing Resources', () => {
  const battle = open(5);
  expect(battle.heroPools).toEqual({ attack: 5, defense: 4 });
  expect(
    new Battle(battle).resolveTurn('melee', { rng: scriptedFaces(8, 1, 1, 1, 1, 1, 1, 1, ...attackMisses) }),
  ).toMatchObject({
    enemyHp: 2,
    classAction: { currentResources: 3 },
  });
  expect(
    new Battle(battle).resolveTurn('run', {
      rng: () => {
        throw Error('Unexpected roll');
      },
    }),
  ).toMatchObject({ result: 'escaped', classAction: { currentResources: 3 } });
});

test('earned Resistance, Medicine, and Arcana contribute, and both actions cap their dice', () => {
  const progress = makeCheckpoint().progression;
  progress.level = 3;
  progress.investments.attributes.resistance = 1;
  progress.investments.skills.arcana = 1;
  progress.investments.skills.medicine = 1;
  expect(getClericPool(new Progression(progress).applyTo(cleric))).toBe(5);
  const large = { ...cleric, skills: { ...cleric.skills, medicine: 2_000, arcana: 2_000 } };
  for (const command of ['heal', 'smite'] as const) {
    const rng = vi.fn(miss);
    const round = new Battle(createBattle(1, large, 1, miss, 3)).resolveTurn(command, { rng });
    expect(round.classAction).toMatchObject({ pool: 1024 });
    expect(rng).toHaveBeenCalledTimes(1031);
  }
});

describe('Divine Favor', () => {
  function favored(current: number, hp = 1) {
    const hero = { ...cleric, skills: { ...cleric.skills, diplomacy: 2 } };
    return new Battle(createBattle(hp, hero, 1, miss, current));
  }
  test.each([
    ['heal', 1, 0],
    ['smite', 4, 5],
  ] as const)('%s raises only the pre-action limit', (cmd, start, end) => {
    const s = favored(start).resolveTurn(cmd, { rng: scriptedFaces(8, 8, 8, 8, 8, ...attackMisses) });
    expect(s.lastTurn?.[0]).toMatchObject({
      kind: cmd,
      amount: 3,
      currentResources: end,
      roll: { original: [8, 8, 8] },
      favor: { original: [8, 8], successes: 2 },
    });
  });
  test('a successful petition cannot turn a failed Medicine roll into healing', () => {
    const s = favored(1).resolveTurn('heal', { rng: scriptedFaces(1, 1, 1, 10, 8, 8, ...attackMisses) });
    expect(s.heroHp).toBe(1);
    expect(s.lastTurn?.[0]).toMatchObject({
      kind: 'heal',
      amount: 0,
      currentResources: 0,
      favor: { successes: 3 },
    });
  });
  test('failed petitions preserve the original limit, successful ones still respect missing Health', () => {
    expect(
      favored(1).resolveTurn('heal', { rng: scriptedFaces(8, 8, 8, 1, 1, ...attackMisses) }).heroHp,
    ).toBe(2);
    expect(
      favored(1, 4).resolveTurn('heal', { rng: scriptedFaces(8, 8, 8, 8, 8, ...attackMisses) }).heroHp,
    ).toBe(5);
    expect(favored(0).canUse('heal')).toBe(false);
    expect(favored(5).canUse('smite')).toBe(false);
  });
});
