import { Battle } from '../src/game/battle';
import { expect, test, vi } from 'vitest';
import { transition } from '../src/game/session';
import type { BattleState } from '../src/game/types';
import { createSlimeBattle as createBattle, makeCheckpoint } from './fixtures';
import { scriptedFaces } from './rolls';

const miss = () => 0;
const starter = makeCheckpoint().character;
const wizard = { ...starter, classId: 'wizard' as const };
const slimeFirst = () => scriptedFaces(1, 1, 1, 1, 1, 1, 8, 1, 1);
const moveRight = { type: 'move', direction: 'right' } as const;

test('a Momentum stack boosts only defense rolls that happen after it is gained', () => {
  const first = new Battle(createBattle(5, starter, 1, miss)).resolveTurn('momentum', {
    rng: scriptedFaces(...Array(7).fill(1), 8, 1, 1, 1, 1, 1, 1, 8),
  });
  expect(first).toMatchObject({
    heroHp: 5,
    enemyHp: 3,
    classAction: { kind: 'momentum', stacks: 1n },
    lastTurn: [
      { kind: 'attack', attacker: 'hero', resourceGain: 0, roll: { attack: { original: [1, 1, 1, 1] } } },
      { kind: 'momentum', stacks: 1n },
      { kind: 'attack', attacker: 'enemy', roll: { damage: 0, defense: { original: [1, 1, 1, 1, 8] } } },
    ],
  });
  const later = new Battle(createBattle(5, starter, 1, slimeFirst())).resolveTurn('momentum', {
    rng: scriptedFaces(8, 1, 1, 1, 1, 1, 1, ...Array(7).fill(1)),
  });
  expect(later).toMatchObject({
    heroHp: 4,
    classAction: { stacks: 1n },
    lastTurn: [
      { kind: 'attack', attacker: 'enemy', roll: { damage: 1, defense: { original: [1, 1, 1, 1] } } },
      { kind: 'attack', attacker: 'hero', resourceGain: 0 },
      { kind: 'momentum', stacks: 1n },
    ],
  });
});

test('Momentum accumulates and remains after using boosted Melee and Defense', () => {
  const battle = createBattle(5, starter, 1, miss);
  const stack = (state: BattleState) => new Battle(state).resolveTurn('momentum', { rng: miss });
  const earned = new Battle(stack(battle)).resolveTurn('melee', { rng: miss });
  const two = stack(earned);
  const round = new Battle(two).resolveTurn('melee', {
    rng: scriptedFaces(8, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1),
  });
  expect(round).toMatchObject({
    enemyHp: 2,
    classAction: { stacks: 2n },
    lastTurn: [
      { kind: 'attack', attacker: 'hero', roll: { attack: { original: [8, 1, 1, 1, 1, 1, 1] } } },
      { kind: 'attack', attacker: 'enemy', roll: { defense: { original: Array(6).fill(1) } } },
    ],
  });
  expect(round.heroPools).toEqual({ attack: 5, defense: 4 });
});

test('large Momentum counts remain exact, cap the dice, and cannot be paid with fewer Resources', () => {
  const battle = createBattle(5, starter, 1, miss);
  expect(
    new Battle({
      ...battle,
      classAction: { kind: 'momentum', stacks: 1019n, currentResources: 0, maxResources: 5 },
    }).pools,
  ).toEqual({ attack: 1024, defense: 1023 });
  const stacks = 9_007_199_254_740_993n;
  const rng = vi.fn(miss);
  const stacked: BattleState = {
    ...battle,
    classAction: { kind: 'momentum', stacks, currentResources: 5, maxResources: 5 },
  };
  expect(new Battle(stacked).resolveTurn('momentum', { rng })).toBe(stacked);
  expect(stacked.classAction).toMatchObject({ kind: 'momentum', stacks });
  expect(new Battle(stacked).pools).toEqual({ attack: 1024, defense: 1024 });
  expect(rng).not.toHaveBeenCalled();
});

test('Momentum clears after escape and defeat and a new encounter starts empty', () => {
  const checkpoint = {
    ...makeCheckpoint(),
    equipment: { weapon: 'weapon:melee:cunning:1' as const, armor: null },
    hp: 1,
    position: { x: 14, y: 15 },
  };
  const initial = transition({ kind: 'exploring', checkpoint }, moveRight, miss);
  const stacked = transition(initial, { type: 'momentum' }, miss);
  expect(stacked).toMatchObject({ battle: { classAction: { stacks: 1n } } });
  const escaped = transition(stacked, { type: 'run' }, miss);
  expect(transition(escaped, moveRight, miss)).toMatchObject({ battle: { classAction: { stacks: 0n } } });
  const defeated = transition(
    stacked,
    { type: 'melee' },
    scriptedFaces(1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 8, 1, 1, 1, 1, 1, 1, 1),
  );
  expect(defeated.kind).toBe('defeat');
  const restarted = transition(defeated, { type: 'restart' });
  if (restarted.kind !== 'exploring') throw Error('Expected exploration');
  expect(
    transition(
      { ...restarted, checkpoint: { ...restarted.checkpoint, position: checkpoint.position } },
      moveRight,
      miss,
    ),
  ).toMatchObject({ battle: { classAction: { stacks: 0n } } });
});

test("a lethal Nuke with no defense successes rolls only the target's defense dice", () => {
  const rng = vi.fn(scriptedFaces(1, 1, 1));
  const prepared = new Battle(createBattle(5, wizard, 1, miss)).resolveTurn('study', {
    slot: 'nuke',
    amount: 1,
    rng: miss,
  });
  const casting = new Battle(prepared).resolveTurn('nuke', { rng: miss });
  expect(casting).toMatchObject({ enemyHp: 3, classAction: { casting: 'nuke', currentResources: 3 } });
  const result = new Battle(casting).resolveTurn('magic', { rng });
  expect(result).toMatchObject({
    result: 'victory',
    enemyHp: 0,
    lastTurn: [{ kind: 'nuke', baseDamage: 4, defense: { successes: 0 }, damage: 4, currentResources: 3 }],
  });
  expect(rng).toHaveBeenCalledTimes(3);
});

test('defense successes reduce Nuke damage, including a full block that still costs a Resource', () => {
  const battle = new Battle(createBattle(5, wizard, 1, miss)).resolveTurn('study', {
    slot: 'nuke',
    amount: 1,
    rng: miss,
  });
  const partial = new Battle(new Battle(battle).resolveTurn('nuke', { rng: miss })).resolveTurn('nuke', {
    rng: scriptedFaces(10, 1, 1, 8, 1, 1, 1, 1, 1, 1, 1),
  });
  expect(partial).toMatchObject({
    result: 'active',
    enemyHp: 1,
    lastTurn: [
      {
        kind: 'nuke',
        defense: { original: [10, 1, 1], bonus: [8], successes: 2 },
        damage: 2,
        currentResources: 3,
      },
      { kind: 'casting', spell: 'nuke' },
      { kind: 'attack', attacker: 'enemy' },
    ],
  });
  const blocked = new Battle(new Battle(battle).resolveTurn('nuke', { rng: miss })).resolveTurn('nuke', {
    rng: scriptedFaces(10, 10, 8, 8, 8, 1, 1, 1, 1, 1, 1, 1),
  });
  expect(blocked).toMatchObject({
    result: 'active',
    enemyHp: 3,
    lastTurn: [
      { kind: 'nuke', defense: { successes: 5 }, damage: 0, currentResources: 3 },
      { kind: 'casting', spell: 'nuke' },
      { kind: 'attack', attacker: 'enemy' },
    ],
  });
});

test('a surviving slime attacks once and an earlier defeat cancels Nuke', () => {
  const rng = vi.fn(scriptedFaces(1, 1, 1, 1, 1, 8, 1, 1, 1, 1, 1, 1, 1, 1));
  const result = new Battle(
    new Battle(createBattle(5, wizard, 3, miss)).resolveTurn('nuke', { rng: miss }),
  ).resolveTurn('nuke', { rng });
  expect(result).toMatchObject({
    result: 'active',
    enemyHp: 3,
    heroHp: 4,
    lastTurn: [
      { kind: 'nuke', damage: 2 },
      { kind: 'casting', spell: 'nuke' },
      { kind: 'attack', attacker: 'enemy' },
    ],
  });
  expect(rng).toHaveBeenCalledTimes(14);
  expect(
    new Battle(createBattle(1, wizard, 1, slimeFirst())).resolveTurn('nuke', {
      rng: scriptedFaces(8, 1, 1, 1, 1, 1, 1),
    }),
  ).toMatchObject({ result: 'defeat', enemyHp: 3, lastTurn: [{ kind: 'attack', attacker: 'enemy' }] });
  expect(
    new Battle(createBattle(5, wizard, 1, slimeFirst())).resolveTurn('nuke', {
      rng: scriptedFaces(8, 1, 1, 1, 1, 1, 1, 1, 1, 1),
    }),
  ).toMatchObject({
    result: 'active',
    lastTurn: [
      { kind: 'attack', attacker: 'enemy' },
      { kind: 'casting', spell: 'nuke' },
    ],
  });
});

test('advanced Cunning and Lore raise Nuke damage and victory credits XP and carries damage', () => {
  const checkpoint = {
    ...makeCheckpoint(),
    character: wizard,
    hp: 2,
    wave: 4,
    waveRules: 'legacy-slime' as const,
    position: { x: 14, y: 15 },
  };
  checkpoint.progression.level = 4;
  checkpoint.progression.investments.attributes.cunning = 1;
  checkpoint.progression.investments.skills.arcana = 2;
  const battle = transition({ kind: 'exploring', checkpoint }, moveRight, miss);
  const prepared = transition(battle, { type: 'study', slot: 'nuke', amount: 1 }, miss);
  expect(
    transition(
      transition(prepared, { type: 'nuke' }, miss),
      { type: 'run' },
      scriptedFaces(1, 1, 1, 1, 1, 1),
    ),
  ).toMatchObject({
    kind: 'victory',
    xpAwarded: 4,
    lastTurn: [{ kind: 'nuke', damage: 7 }],
    checkpoint: { hp: 2, completedEncounterIds: ['slime-1'], progression: { xp: 4 } },
  });
});

test('wrong-class and concluded combat commands return the same state without rolls', () => {
  const rogue = { ...starter, classId: 'rogue' as const };
  const rng = vi.fn(miss);
  for (const [character, command] of [
    [starter, 'nuke'],
    [wizard, 'momentum'],
    [rogue, 'nuke'],
    [rogue, 'momentum'],
  ] as const) {
    const state = createBattle(5, character, 1, miss);
    expect(new Battle(state).canUse(command)).toBe(false);
    expect(new Battle(state).resolveTurn(command, { rng })).toBe(state);
  }
  const concluded = { ...createBattle(5, wizard, 1, miss), result: 'escaped' as const };
  expect(new Battle(concluded).resolveTurn('nuke', { rng })).toBe(concluded);
  expect(rng).not.toHaveBeenCalled();
});
