import { Progression } from '../src/game/progression';
import { currentRosterFixture } from './fixtures';
import { projectAdventure } from '../src/game/roster';
import { expect, test } from 'vitest';
import { createRosterStore } from '../src/game/roster-store';
import type { SaveLocks } from '../src/game/save-coordinator';
import { MAX_WAVE } from '../src/game/waves';
import { makeCheckpoint, worldWithSpecies } from './fixtures';
import type { Checkpoint } from '../src/game/types';

const id = '00000000-0000-4000-8000-000000000001';
const key = 'game.save.v29';
const locks: SaveLocks = { request: async (_name, run) => run() };

function fixture(checkpoint: Checkpoint) {
  const data = new Map([
    [
      key,
      JSON.stringify(
        currentRosterFixture({ version: 26, slots: [{ id, revision: 1, status: 'active', checkpoint }] }),
      ),
    ],
  ]);
  let blocked = false;
  const storage = {
    getItem: (name: string) => data.get(name) ?? null,
    setItem(name: string, value: string) {
      if (blocked) throw Error('quota');
      data.set(name, value);
    },
  };
  return {
    data,
    storage,
    block: (value: boolean) => {
      blocked = value;
    },
    store: createRosterStore(storage, locks, key, { newWaveRandom: () => 0 }),
  };
}

test('Find persists level and placements together and stops at the dice limit', async () => {
  const checkpoint = makeCheckpoint();
  checkpoint.completedEncounterIds = checkpoint.world.encounters.map((slime) => slime.id);
  const { data, store, block } = fixture(checkpoint);
  const before = data.get(key);
  const find = { type: 'findMoreMonsters', id, expectedRevision: 1 } as const;
  block(true);
  expect((await store.transact(find)).kind).toBe('write-failed');
  expect(data.get(key)).toBe(before);
  block(false);
  expect((await store.transact(find)).kind).toBe('saved');
  expect((await store.transact(find)).kind).toBe('stale');
  expect(projectAdventure(store.read().roster!.slots[0])!).toMatchObject({
    wave: 2,
    waveRules: 'rarity',
    completedEncounterIds: [],
  });
  expect(
    (
      await fixture({
        ...checkpoint,
        wave: MAX_WAVE,
        world: worldWithSpecies(checkpoint.world, ['pudding', 'mantis', 'ghast']),
      }).store.transact(find)
    ).kind,
  ).toBe('invalid');
});

test('a grouped retry matches sequential wins at the player numeric ceiling', async () => {
  const checkpoint = { ...makeCheckpoint(), wave: 9 };
  checkpoint.world = worldWithSpecies(checkpoint.world, ['pudding', 'ooze', 'slime']);
  checkpoint.progression.curve = 'flat-v1';
  checkpoint.progression.level = Number.MAX_SAFE_INTEGER - 11;
  checkpoint.progression.xp = 3;
  const { store } = fixture(checkpoint);
  let progression = checkpoint.progression;
  for (const xp of [3, 2, 1]) progression = new Progression(progression).awardXp(xp);
  const next = {
    ...checkpoint,
    progression,
    gold: '3',
    completedEncounterIds: checkpoint.world.encounters.map((slime) => slime.id),
  };
  expect(
    (
      await store.transact({
        type: 'update',
        awards: next.completedEncounterIds.map((encounterId) => ({
          encounterId,
          loot: { gold: 1, gear: null },
        })),
        id,
        expectedRevision: 1,
        status: 'active',
        checkpoint: next,
      })
    ).kind,
  ).toBe('saved');
  expect(projectAdventure(store.read().roster!.slots[0])!.progression).toMatchObject({
    level: Number.MAX_SAFE_INTEGER - 10,
    xp: 4,
  });
});
