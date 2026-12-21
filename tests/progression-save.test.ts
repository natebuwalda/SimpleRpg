import { RosterStore } from '../src/game/roster-store';
import { currentRosterFixture } from './fixtures';
import { projectAdventure } from '../src/game/roster';
import { expect, test } from 'vitest';
import { parseCheckpoint } from '../src/game/save';
import { Progression, createProgression } from '../src/game/progression';
import { makeCheckpoint } from './fixtures';

const id = '00000000-0000-4000-8000-000000000001';
const key = 'game.save.v29';

test('only modern checkpoints read curve identifiers and each curve bounds its XP remainder', () => {
  const checkpoint = makeCheckpoint();
  const { investments } = checkpoint.progression;
  for (const [curve, xp] of [
    [undefined, 0],
    ['unknown', 0],
    ['flat-v1', 5],
    ['linear-v1', 10],
  ]) {
    expect(
      parseCheckpoint(JSON.stringify({ ...checkpoint, progression: { level: 2, xp, investments, curve } })),
    ).toBeNull();
  }
  expect(
    parseCheckpoint(
      JSON.stringify({ ...checkpoint, progression: { level: 2, xp: 9, investments, curve: 'linear-v1' } }),
    ),
  ).toMatchObject({ progression: { curve: 'linear-v1', level: 2, xp: 9 } });
});
test('autosave accepts accumulated victories once and guards transactional spends and waves', async () => {
  const checkpoint = makeCheckpoint();
  checkpoint.progression = new Progression(createProgression()).awardXp(4);
  let raw = JSON.stringify(
    currentRosterFixture({ version: 26, slots: [{ id, revision: 1, status: 'active', checkpoint }] }),
  );
  const store = new RosterStore({
    storage: {
      getItem: () => raw,
      setItem: (_key, next) => {
        raw = next;
      },
    },
    locks: { request: async (_name, fn) => fn() },
    key,
    newWaveRandom: () => 0,
  });
  const cleared = { ...checkpoint, completedEncounterIds: checkpoint.world.encounters.map((s) => s.id) };
  const awards = cleared.completedEncounterIds.map((encounterId) => ({
    encounterId,
    loot: { gold: 1, gear: null },
  }));
  const update = {
    type: 'update',
    awards,
    id,
    expectedRevision: 1,
    checkpoint: cleared,
    status: 'active',
  } as const;
  expect((await store.transact(update)).kind).toBe('invalid');
  expect(
    (
      await store.transact({
        ...update,
        checkpoint: {
          ...cleared,
          gold: '3',
          progression: new Progression(checkpoint.progression).awardXp(3),
        },
      })
    ).kind,
  ).toBe('saved');
  expect((await store.transact(update)).kind).toBe('stale');
  const spend = {
    type: 'spendPoint',
    id,
    expectedRevision: 2,
    rating: { group: 'skills', key: 'melee' },
  } as const;
  expect((await store.transact(spend)).kind).toBe('saved');
  expect((await store.transact(spend)).kind).toBe('stale');
  const find = { type: 'findMoreMonsters', id, expectedRevision: 3 } as const;
  expect((await store.transact(find)).kind).toBe('saved');
  expect((await store.transact(find)).kind).toBe('stale');
  expect(projectAdventure(store.read().roster!.slots[0])!.progression).toMatchObject({
    level: 2,
    xp: 2,
    investments: { skills: { melee: 1 } },
  });
});

test('rejects impossible investments and malformed baseline placements', () => {
  const checkpoint = makeCheckpoint();
  expect(
    parseCheckpoint(
      JSON.stringify({ ...checkpoint, initialWorld: { ...checkpoint.initialWorld, encounters: [] } }),
    ),
  ).toBeNull();
  checkpoint.progression.investments.skills.melee = 1;
  expect(parseCheckpoint(JSON.stringify(checkpoint))).toBeNull();
});

test('rejects saved builds whose dice pools would exceed supported roll size', () => {
  const checkpoint = makeCheckpoint();
  checkpoint.progression.level = 4_294_967_297;
  checkpoint.progression.investments.skills.melee = 4_294_967_296;
  expect(parseCheckpoint(JSON.stringify(checkpoint))).toBeNull();
});

test('a spend at the dice pool limit does not consume the point', async () => {
  const checkpoint = makeCheckpoint();
  checkpoint.progression.level = 1021;
  checkpoint.progression.investments.skills.melee = 1019;
  const raw = JSON.stringify(
    currentRosterFixture({ version: 26, slots: [{ id, revision: 1, status: 'active', checkpoint }] }),
  );
  const store = new RosterStore({
    storage: {
      getItem: () => raw,
      setItem: () => {
        throw Error('Unexpected write');
      },
    },
    locks: { request: async (_name, fn) => fn() },
    key,
  });
  expect(store.read().roster?.slots).toHaveLength(1);
  expect(
    (
      await store.transact({
        type: 'spendPoint',
        id,
        expectedRevision: 1,
        rating: { group: 'skills', key: 'melee' },
      })
    ).kind,
  ).toBe('invalid');
});
