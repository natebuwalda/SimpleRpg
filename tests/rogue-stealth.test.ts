import { Equipment } from '../src/game/gear';
import { expect, test, vi } from 'vitest';
import { canUseCombatCommand, resolveTurn } from '../src/game/battle';
import { MAX_COMBAT_POOL } from '../src/game/dice';
import { transition } from '../src/game/session';
import { createSlimeBattle as createBattle, makeCheckpoint } from './fixtures';
import { scriptedFaces } from './rolls';

const starter = makeCheckpoint().character;
const rogue = { ...starter, classId: 'rogue' as const };
const miss = () => 0;
const misses = (length: number): number[] => Array(length).fill(1);
const losesByTwo = () => scriptedFaces(8, ...misses(5), 8, 8, 8);
const losesByOne = () => scriptedFaces(8, ...misses(5), 8, 8, 1);
const undetected = [8, 1, 1, 1, 1, 1];
const hit = [8, 1, 1, 1, 1, 1, 1];

test('Opening Prepare updates the first-round order once without rolling or taking a round', () => {
  const rng = vi.fn(miss);
  const battle = createBattle(5, rogue, 1, losesByTwo(), 0);
  expect(canUseCombatCommand(battle, 'openingPrepare')).toBe(true);
  const opening = resolveTurn(battle, 'openingPrepare', rng);
  expect(opening).toMatchObject({
    heroHp: 5,
    enemyHp: 3,
    turnOrder: [
      { combatant: 'enemy', successes: 3 },
      { combatant: 'hero', successes: 2 },
    ],
    classAction: { openingPrepareAvailable: false, currentResources: 0, stealthed: true, stacks: 0n },
    lastTurn: [{ kind: 'openingPrepare', successes: 2, currentResources: 0 }],
  });
  expect(resolveTurn(opening, 'openingPrepare', rng)).toBe(opening);
  expect(canUseCombatCommand(opening, 'prepare')).toBe(false);
  expect(rng).not.toHaveBeenCalled();
  expect(
    resolveTurn(createBattle(5, rogue, 1, losesByOne()), 'openingPrepare', rng).turnOrder[0],
  ).toMatchObject({ combatant: 'hero', successes: 2 });
});

test('a blocked command preserves the window, and a valid command or another class cannot use it later', () => {
  const battle = createBattle(5, rogue, 1, miss);
  expect(resolveTurn(battle, 'exploit', miss)).toBe(battle);
  expect(canUseCombatCommand(battle, 'openingPrepare')).toBe(true);
  const melee = resolveTurn(battle, 'melee', miss);
  expect(melee.classAction).toMatchObject({
    openingPrepareAvailable: false,
    stealthed: false,
    currentResources: 1,
    stacks: 1n,
  });
  expect(resolveTurn(melee, 'openingPrepare', miss)).toBe(melee);
  const warrior = createBattle(5, starter, 1, miss);
  expect(resolveTurn(warrior, 'openingPrepare', miss)).toBe(warrior);
});

test('a Stealth win skips enemy attack dice and a missed Melee breaks Stealth', () => {
  const opening = resolveTurn(createBattle(5, rogue, 1, losesByTwo()), 'openingPrepare', miss);
  const rng = vi.fn(scriptedFaces(...undetected, ...misses(8)));
  const round = resolveTurn(opening, 'melee', rng);
  expect(round).toMatchObject({
    heroHp: 5,
    enemyHp: 3,
    classAction: { stealthed: false, stacks: 1n },
    lastTurn: [
      { kind: 'stealth', detected: false, cunning: { successes: 1 }, detection: { successes: 0 } },
      { kind: 'attack', attacker: 'hero', roll: { damage: 0 } },
    ],
  });
  expect(rng).toHaveBeenCalledTimes(14);
});

test.each([
  [0, misses(6)],
  [1, [1, 1, 1, 8, 1, 1]],
] as const)(
  'enemy detection at %i successes allows damage and keeps Stealth for later checks',
  (successes, checks) => {
    const battle = createBattle(5, rogue, 1, losesByTwo(), 2);
    const opening = resolveTurn(battle, 'openingPrepare', miss);
    const round = resolveTurn(opening, 'prepare', scriptedFaces(...checks, ...hit));
    expect(round).toMatchObject({
      heroHp: 4,
      classAction: { stealthed: true, currentResources: 0 },
      lastTurn: [
        { kind: 'stealth', detected: true, detection: { successes } },
        { kind: 'attack', attacker: 'enemy' },
        { kind: 'prepare', successes: 3 },
      ],
    });
    expect(round.turnOrder[0].combatant).toBe('hero');
  },
);

test('normal Prepare protects later in its round and each later enemy action gets a new check', () => {
  const battle = createBattle(5, rogue, 1, miss, 3);
  const first = resolveTurn(battle, 'prepare', scriptedFaces(...misses(6), ...hit));
  expect(first).toMatchObject({
    heroHp: 4,
    classAction: { openingPrepareAvailable: false, stealthed: true, currentResources: 2 },
    lastTurn: [
      { kind: 'prepare', successes: 1 },
      { kind: 'stealth', detected: true },
      { kind: 'attack', attacker: 'enemy' },
    ],
  });
  const second = resolveTurn(first, 'prepare', scriptedFaces(...undetected));
  expect(second).toMatchObject({
    heroHp: 4,
    classAction: { stealthed: true, currentResources: 1 },
    lastTurn: [
      { kind: 'prepare', successes: 2 },
      { kind: 'stealth', detected: false },
    ],
  });
  const melee = resolveTurn(second, 'melee', scriptedFaces(...misses(15)));
  expect(melee).toMatchObject({
    classAction: { stealthed: false },
    lastTurn: [
      { kind: 'attack', attacker: 'hero' },
      { kind: 'attack', attacker: 'enemy' },
    ],
  });
});

test('an earlier lethal attack cancels normal Prepare, and Exploit breaks existing Stealth', () => {
  const doomed = createBattle(1, rogue, 1, losesByTwo());
  expect(resolveTurn(doomed, 'prepare', scriptedFaces(...hit))).toMatchObject({
    result: 'defeat',
    classAction: { openingPrepareAvailable: false, currentResources: 1, stealthed: false },
    lastTurn: [{ kind: 'attack', attacker: 'enemy' }],
  });
  const opening = createBattle(5, rogue, 1, miss, 2);
  const stacked = resolveTurn(opening, 'melee', miss);
  const prepared = resolveTurn(stacked, 'prepare', scriptedFaces(...undetected));
  expect(resolveTurn(prepared, 'exploit', scriptedFaces(...misses(7)))).toMatchObject({
    enemyHp: 1,
    classAction: { stealthed: false, stacks: 0n },
    lastTurn: [{ kind: 'exploit' }, { kind: 'attack', attacker: 'enemy' }],
  });
});

test('detection uses effective Cunning including gear and respects the dice limit', () => {
  const veteran = { ...rogue, attributes: { ...rogue.attributes, cunning: 2049 } };
  const loadout = { weapon: 'weapon:melee:cunning:2', armor: 'armor:prowess:3' } as const;
  const battle = createBattle(5, new Equipment(loadout).applyTo(veteran), 1022, miss, 3);
  const rng = vi.fn(miss);
  const round = resolveTurn(battle, 'prepare', rng);
  expect(round.lastTurn?.[1]).toMatchObject({
    kind: 'stealth',
    cunning: { successes: 0 },
    detection: { successes: 0 },
  });
  const stealth = round.lastTurn?.[1];
  if (stealth?.kind !== 'stealth') throw Error('Expected detection');
  expect(stealth.cunning.original).toHaveLength(MAX_COMBAT_POOL);
  expect(stealth.detection.original).toHaveLength(MAX_COMBAT_POOL);
  const ordinary = resolveTurn(
    createBattle(5, new Equipment(loadout).applyTo(rogue), 1, miss, 3),
    'prepare',
    scriptedFaces(8, 1, 1, 1, 1, 1, 1, 1, 1, 1),
  );
  expect(ordinary.lastTurn?.[1]).toMatchObject({
    kind: 'stealth',
    cunning: { original: [8, 1, 1, 1, 1, 1, 1] },
  });
});

test('Opening Prepare spends carryover Resources while Stealth and the window stay in the encounter', () => {
  const checkpoint = {
    ...makeCheckpoint(),
    character: rogue,
    currentResources: 2,
    position: { x: 14, y: 15 },
  };
  const enter = { type: 'move', direction: 'right' } as const;
  const slippedIn = transition({ kind: 'exploring', checkpoint }, enter, losesByTwo());
  const hidden = transition(slippedIn, { type: 'openingPrepare' }, miss);
  expect(hidden).toMatchObject({ checkpoint, battle: { classAction: { stealthed: true } } });
  const fled = transition(hidden, { type: 'run' }, scriptedFaces(...undetected));
  expect(fled).toMatchObject({ kind: 'exploring', checkpoint: { ...checkpoint, currentResources: 1 } });
  const won = transition(hidden, { type: 'melee' }, scriptedFaces(...undetected, 8, 8, 8, 8, 1, 1, 1, 1, 1));
  expect(won).toMatchObject({ kind: 'victory', checkpoint: { currentResources: 1, progression: { xp: 1 } } });
  if (won.kind !== 'victory' || fled.kind !== 'exploring') throw Error('Expected both exits');
  for (const saved of [won.checkpoint, fled.checkpoint]) {
    expect(saved).not.toHaveProperty('stealthed');
    expect(saved).not.toHaveProperty('openingPrepareAvailable');
  }
});
