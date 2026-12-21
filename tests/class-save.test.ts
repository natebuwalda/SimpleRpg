import { RosterStore } from '../src/game/roster-store';
import { currentRosterFixture } from './fixtures';
import { expect, test } from 'vitest';
import { createProgression } from '../src/game/progression';
import { parseCheckpoint } from '../src/game/save';
import { MAX_COMBAT_POOL } from '../src/game/dice';
import { restartCheckpoint } from '../src/game/world';
import { makeCheckpoint, worldWithSpecies } from './fixtures';

const key = 'game.save.v29';
const id = '00000000-0000-4000-8000-000000000001';

test('current saves require a known class and Restart preserves it', () => {
  const checkpoint = makeCheckpoint();
  for (const value of [undefined, 'bard', null]) {
    expect(
      parseCheckpoint(
        JSON.stringify({ ...checkpoint, character: { ...checkpoint.character, classId: value } }),
      ),
    ).toBeNull();
  }
  checkpoint.character.classId = 'wizard';
  checkpoint.wave = 4;
  checkpoint.world = worldWithSpecies(checkpoint.world, ['ooze', 'thug', 'warg']);
  expect(parseCheckpoint(JSON.stringify(checkpoint))).toEqual(checkpoint);
  expect(restartCheckpoint(checkpoint)).toMatchObject({ wave: 1, character: { classId: 'wizard' } });
});

test('weapon Skill investments are capped even when the weapon is unequipped', async () => {
  const checkpoint = makeCheckpoint();
  checkpoint.progression = createProgression();
  checkpoint.progression.level = MAX_COMBAT_POOL;
  checkpoint.progression.investments.skills.magic = MAX_COMBAT_POOL - 4;
  for (const [classId, expected] of [
    ['warrior', 'invalid'],
    ['wizard', 'invalid'],
  ] as const) {
    checkpoint.character.classId = classId;
    const before = JSON.stringify(
      currentRosterFixture({ version: 26, slots: [{ id, revision: 1, status: 'active', checkpoint }] }),
    );
    let raw = before;
    const store = new RosterStore({
      storage: {
        getItem: () => raw,
        setItem: (_key, value) => {
          raw = value;
        },
      },
      locks: { request: async (_key, run) => run() },
      key,
    });
    const result = await store.transact({
      type: 'spendPoint',
      id,
      expectedRevision: 1,
      rating: { group: 'skills', key: 'magic' },
    });
    expect(result.kind).toBe(expected);
    expect(raw === before).toBe(true);
  }
});

test('both current and stale autosaves cannot switch the class', async () => {
  const checkpoint = makeCheckpoint();
  const before = JSON.stringify(
    currentRosterFixture({ version: 26, slots: [{ id, revision: 2, status: 'active', checkpoint }] }),
  );
  let raw = before;
  const store = new RosterStore({
    storage: {
      getItem: () => raw,
      setItem: (_key, value) => {
        raw = value;
      },
    },
    locks: { request: async (_key, run) => run() },
    key,
  });
  const switched = { ...checkpoint, character: { ...checkpoint.character, classId: 'wizard' as const } };
  for (const [expectedRevision, kind] of [
    [1, 'stale'],
    [2, 'invalid'],
  ] as const) {
    expect(
      (
        await store.transact({
          type: 'update',
          awards: [],
          id,
          expectedRevision,
          checkpoint: switched,
          status: 'active',
        })
      ).kind,
    ).toBe(kind);
  }
  expect(raw).toBe(before);
});
