import { expect, it } from 'vitest';
import { createSession, transition as reduce } from '../src/game/session';
import type { GameState } from '../src/game/types';
import { createCheckpoint } from '../src/game/world';
import { makeCheckpoint, makeWorld } from './fixtures';
import { scriptedFaces, bestiaryLosingFaces } from './rolls';
const transition: typeof reduce = (state, action, rng = () => 0.7) => reduce(state, action, rng);
const world = makeWorld();

it('new game starts exploration', () => {
  expect(
    transition(createSession(), { type: 'newGame', world, character: makeCheckpoint().character }, () => 0),
  ).toEqual({
    kind: 'exploring',
    checkpoint: createCheckpoint(world, undefined, () => 0),
  });
});

function encounter(hp = 5): GameState {
  return transition(
    { kind: 'exploring', checkpoint: { ...makeCheckpoint(world), position: { x: 14, y: 15 }, hp } },
    { type: 'move', direction: 'right' },
  );
}
it('entering an encounter blocks movement until battle ends', () => {
  const battle = encounter();
  expect(battle.kind).toBe('battle');
  expect(transition(battle, { type: 'move', direction: 'right' })).toEqual(battle);
});
it('victory retains damage and clears the encounter once', () => {
  const first = transition(
    encounter(2),
    { type: 'melee' },
    scriptedFaces(8, 8, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1),
  );
  const victory = transition(first, { type: 'melee' }, scriptedFaces(8, 8, 1, 1, 1, 1, 1, 1, 1));
  expect(victory).toMatchObject({
    kind: 'victory',
    checkpoint: { hp: 2, position: { x: 14, y: 15 }, completedEncounterIds: ['slime-1'] },
  });
  expect(victory).toMatchObject({ lastTurn: [{ attacker: 'hero', roll: { damage: 2 } }] });
  if (victory.kind !== 'victory') throw Error('Expected victory');
  expect(victory.checkpoint).not.toHaveProperty('lastTurn');
  const exploring = transition(victory, { type: 'acknowledgeVictory' });
  expect(transition(exploring, { type: 'move', direction: 'right' })).toMatchObject({
    kind: 'exploring',
    checkpoint: { position: { x: 15, y: 15 } },
  });
});
it('escape keeps the encounter available', () => {
  const escaped = transition(encounter(), { type: 'run' });
  expect(escaped).toMatchObject({
    kind: 'exploring',
    checkpoint: { position: { x: 14, y: 15 }, completedEncounterIds: [], gold: '0', inventory: {} },
  });
  expect(transition(escaped, { type: 'move', direction: 'right' }).kind).toBe('battle');
});
it('defeat preserves checkpoint and restart creates a fresh game', () => {
  const defeat = transition(encounter(2), { type: 'melee' }, scriptedFaces(...bestiaryLosingFaces));
  expect(defeat).toMatchObject({ kind: 'defeat', checkpoint: { hp: 2, gold: '0', inventory: {} } });
  expect(transition(defeat, { type: 'restart' }, () => 0)).toEqual({
    kind: 'exploring',
    checkpoint: { ...makeCheckpoint(world), waveRules: 'rarity' },
  });
});
it('exploration updates position without mutating the old checkpoint', () => {
  const initial = transition(createSession(), {
    type: 'newGame',
    world,
    character: makeCheckpoint().character,
  });
  expect(transition(initial, { type: 'move', direction: 'right' })).toMatchObject({
    checkpoint: { position: { x: 4, y: 3 } },
  });
  expect(initial).toMatchObject({ checkpoint: { position: { x: 3, y: 3 } } });
});

it('restart preserves a rectangular world definition', () => {
  const checkpoint = { ...makeCheckpoint(makeWorld(40, 30)), position: { x: 35, y: 24 }, hp: 2 };
  const defeat: GameState = { kind: 'defeat', checkpoint };
  expect(transition(defeat, { type: 'restart' }, () => 0)).toEqual({
    kind: 'exploring',
    checkpoint: { ...checkpoint, position: { x: 3, y: 3 }, hp: 5, waveRules: 'rarity' },
  });
});
it('roster return and persisted defeat preserve checkpoints without a battle exit', () => {
  const title = createSession(),
    cp = makeCheckpoint();
  expect(transition(title, { type: 'resumeDefeat', checkpoint: cp })).toEqual({
    kind: 'defeat',
    checkpoint: cp,
  });
  for (const kind of ['exploring', 'victory', 'defeat'] as const)
    expect(transition({ kind, checkpoint: cp, xpAwarded: 1 }, { type: 'returnToRoster' })).toEqual(title);
  const battle = encounter();
  expect(transition(battle, { type: 'returnToRoster' })).toEqual(battle);
});

it('ignored commands preserve the session and consume no randomness', () => {
  const checkpoint = makeCheckpoint();
  const blocked: GameState[] = [
    createSession(),
    { kind: 'exploring', checkpoint },
    encounter(),
    { kind: 'defeat', checkpoint },
  ];
  const unexpected = (): never => {
    throw new Error('Unexpected random draw');
  };
  for (const state of blocked)
    expect(reduce(state, { type: 'acknowledgeVictory' }, unexpected, unexpected)).toBe(state);
});
