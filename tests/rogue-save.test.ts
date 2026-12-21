import { RosterStore } from '../src/game/roster-store';
import { projectAdventure } from '../src/game/roster';
import { expect, test } from 'vitest';
import { makeCheckpoint, makeWorld } from './fixtures';

const current = 'game.save.v29';
const firstId = '00000000-0000-4000-8000-000000000001';
const locks = { request: async <T>(_name: string, run: () => Promise<T> | T) => run() };

function storageWith(data: Map<string, string>) {
  return {
    getItem: (key: string) => data.get(key) ?? null,
    setItem: (key: string, value: string) => {
      data.set(key, value);
    },
  };
}

test('Rogue saves preserve class through reload and Restart and reject class edits', async () => {
  const data = new Map<string, string>();
  const storage = storageWith(data);
  const store = new RosterStore({ storage, locks, key: current, newId: () => firstId, newWorld: makeWorld });
  const character = { ...makeCheckpoint().character, classId: 'rogue' as const };
  const created = await store.transact({ type: 'create', character });
  if (created.kind !== 'saved' || !created.slot) throw Error('Expected saved Rogue');
  const checkpoint = projectAdventure(created.slot)!;
  const reloaded = new RosterStore({ storage, locks, key: current });
  expect(projectAdventure(reloaded.read().roster!.slots[0])!.character).toEqual(character);
  expect(
    await reloaded.transact({
      type: 'update',
      awards: [],
      id: firstId,
      expectedRevision: 1,
      status: 'active',
      checkpoint: { ...checkpoint, character: { ...character, classId: 'warrior' } },
    }),
  ).toMatchObject({ kind: 'invalid' });
  expect(
    await reloaded.transact({
      type: 'update',
      awards: [],
      id: firstId,
      expectedRevision: 1,
      status: 'defeated',
      checkpoint,
    }),
  ).toMatchObject({ kind: 'saved' });
  expect(await reloaded.transact({ type: 'restart', id: firstId, expectedRevision: 2 })).toMatchObject({
    kind: 'saved',
    slot: {
      shared: { character },
      adventure: { status: 'active', checkpoint: { version: 24, currentResources: 0 } },
    },
  });
});
