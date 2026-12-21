import { expect, test } from 'vitest';
import { advanceEncounterLog } from '../src/application/encounter-log';
import { transition } from '../src/game/session';
import { createBattle } from '../src/game/battle';
import { emptyConsumableState } from '../src/game/consumable-effects';
import type { GameState } from '../src/game/types';
import { makeCheckpoint } from './fixtures';
import { scriptedFaces } from './rolls';

const miss = () => 0;
const move = { type: 'move', direction: 'right' } as const;

test('keeps Opening Prepare separate from rounds and clears history after fleeing', () => {
  const base = makeCheckpoint();
  const map: GameState = {
    kind: 'exploring',
    checkpoint: {
      ...base,
      position: { x: 14, y: 15 },
      currentResources: 2,
      character: { ...base.character, classId: 'rogue' },
    },
  };
  const entered = transition(map, move, miss);
  const prepare = { type: 'openingPrepare' } as const;
  const opening = transition(entered, prepare, miss);
  const prelude = advanceEncounterLog([], entered, opening, prepare);
  expect(prelude).toMatchObject([
    { kind: 'prelude', round: null, pending: false, rolls: [{ kind: 'openingPrepare' }] },
  ]);
  const melee = { type: 'melee' } as const;
  const round = transition(opening, melee, miss);
  const history = advanceEncounterLog(prelude, opening, round, melee);
  expect(history.map((entry) => entry.round)).toEqual([null, 1]);
  expect(advanceEncounterLog(history, round, round, melee)).toBe(history);
  const run = { type: 'run' } as const;
  const escaped = transition(round, run, miss);
  expect(escaped.kind).toBe('exploring');
  expect(advanceEncounterLog(history, round, escaped, run)).toEqual([]);
  expect(advanceEncounterLog(history, escaped, transition(escaped, move, miss), move)).toEqual([]);
});

test('replaces a partial round with the completed engine batch and retains the final round on victory', () => {
  const checkpoint = makeCheckpoint();
  const item = 'resource-potion:epic:3';
  const items = { ...emptyConsumableState(), consumables: { [item]: 1 } };
  const enemy = {
    species: 'slime' as const,
    stats: { maxHp: 4, attack: 3, defense: 4, initiative: 8, xp: 1 },
  };
  const battle = createBattle({
    heroHp: 5,
    baseCharacter: checkpoint.character,
    enemy,
    rng: miss,
    gearActions: {},
    items,
  });
  const entered: GameState = {
    kind: 'battle',
    checkpoint,
    returnPosition: checkpoint.position,
    encounterId: 'slime-1',
    battle: { ...battle, classAction: { ...battle.classAction, currentResources: 4 } },
  };
  const use = { type: 'useItem', item } as const;
  const partial = transition(entered, use, scriptedFaces(8, 1, 1, 1, 1, 1, 1));
  expect(partial).toMatchObject({ battle: { heroPending: true } });
  const pending = advanceEncounterLog([], entered, partial, use);
  expect(pending).toMatchObject([{ kind: 'round', round: 1, pending: true }]);
  const melee = { type: 'melee' } as const;
  const won = transition(partial, melee, scriptedFaces(8, 8, 8, 8, 8, 1, 1, 1, 1), miss);
  if (won.kind !== 'victory') throw Error('Expected victory');
  const history = advanceEncounterLog(pending, partial, won, melee);
  expect(history).toEqual([{ kind: 'round', round: 1, pending: false, rolls: won.lastTurn }]);
  const acknowledge = { type: 'acknowledgeVictory' } as const;
  expect(advanceEncounterLog(history, won, transition(won, acknowledge), acknowledge)).toEqual([]);
});
