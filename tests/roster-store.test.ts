import { localRoster } from './local-roster';
import { Progression } from '../src/game/progression';
import { it, expect, vi } from 'vitest';
import type { SaveLocks } from '../src/infrastructure/save-coordinator';
import { characterId, currentRosterFixture, makeCheckpoint, makeWorld } from './fixtures';
import { projectAdventure, type RosterSave } from '../src/game/roster';

function setup(count = 0, checkpoint = makeCheckpoint()) {
  let raw = JSON.stringify(
    currentRosterFixture({
      slots: Array.from({ length: count }, (_, i) => ({
        id: characterId(i),
        revision: 1,
        status: 'active',
        checkpoint,
      })),
    }),
  );
  const storage = {
    getItem: vi.fn(() => raw),
    setItem: vi.fn((_key: string, value: string) => {
      raw = value;
    }),
  } as unknown as Storage;
  let queue = Promise.resolve();
  const locks: SaveLocks = {
    request: (_name, fn) => {
      const result = queue.then(fn);
      queue = result.then(
        () => undefined,
        () => undefined,
      );
      return result;
    },
  };
  const newId = vi.fn(() => characterId(count)),
    newWorld = vi.fn(() => makeWorld());
  return {
    storage,
    locks,
    newId,
    newWorld,
    read: () => JSON.parse(raw) as RosterSave,
    store: (allowPathTesting = false) =>
      localRoster({
        storage,
        locks,
        key: 'test',
        newId,
        newWorld,
        newAdventureRandom: () => 0,
        allowPathTesting,
      }),
  };
}
it('only Acceptance Warriors at level 10 or above may choose and switch paths', async () => {
  const checkpoint = makeCheckpoint();
  const command = { type: 'choosePath', id: characterId(0), expectedRevision: 1, path: 'champion' } as const;
  const atXp = (xp: number) => ({
    ...checkpoint,
    progression: new Progression(checkpoint.progression).awardXp(xp),
  });
  expect((await setup(1, atXp(224)).store(true).transact(command)).kind).toBe('invalid');
  const wizard = setup(1, { ...atXp(225), character: { ...checkpoint.character, classId: 'wizard' } });
  expect((await wizard.store(true).transact(command)).kind).toBe('invalid');
  const f = setup(1, atXp(225));
  expect((await f.store().transact(command)).kind).toBe('invalid');
  expect((await f.store(true).transact(command)).kind).toBe('saved');
  expect((await f.store(true).transact(command)).kind).toBe('stale');
  const slot = f.store(true).read().roster!.slots[0]!;
  expect(projectAdventure(slot)?.character.specialization).toBe('champion');
  expect((await f.store(true).transact({ ...command, expectedRevision: 2, path: 'berserker' })).kind).toBe(
    'saved',
  );
  expect(f.store(true).read().roster!.slots[0]!.shared.character.specialization).toBe('berserker');
  expect((await setup(1, atXp(500)).store(true).transact(command)).kind).toBe('saved');
});
it('creates one independent slot durably at full Health', async () => {
  const f = setup();
  const result = await f.store().transact({ type: 'create', character: makeCheckpoint().character });
  expect(result.kind).toBe('saved');
  expect(f.read().slots[0]).toMatchObject({
    id: characterId(0),
    revision: 1,
    adventure: { status: 'active', checkpoint: { hp: 9 } },
  });
  expect(f.newWorld).toHaveBeenCalledTimes(1);
  expect(f.storage.setItem).toHaveBeenCalledTimes(1);
});
it('two tabs competing for slot ten cannot create eleven', async () => {
  const f = setup(9);
  const stores = [f.store(), f.store()];
  const results = await Promise.all(
    stores.map((s) => s.transact({ type: 'create', character: makeCheckpoint().character })),
  );
  expect(results.map((r) => r.kind)).toEqual(['saved', 'full']);
  expect(f.read().slots).toHaveLength(10);
  expect(f.newWorld).toHaveBeenCalledTimes(1);
});
it('merges different-slot progress but refuses same-slot stale updates', async () => {
  const f = setup(2),
    a = f.store(),
    b = f.store();
  const cp = makeCheckpoint();
  cp.position.x = 4;
  const update = (n: number) => ({
    type: 'update' as const,
    awards: [],
    id: characterId(n),
    expectedRevision: 1,
    checkpoint: cp,
    status: 'active' as const,
  });
  expect((await Promise.all([a.transact(update(0)), b.transact(update(1))])).map((r) => r.kind)).toEqual([
    'saved',
    'saved',
  ]);
  expect(f.read().slots.map((s) => s.revision)).toEqual([2, 2]);
  expect((await a.transact(update(0))).kind).toBe('stale');
});
it('deletion cannot be undone by a stale player; restart invalidates identical snapshots', async () => {
  const f = setup(2),
    s = f.store();
  expect((await s.transact({ type: 'restart', id: characterId(0), expectedRevision: 1 })).kind).toBe('saved');
  expect(f.read().slots[0].revision).toBe(2);
  expect((await s.transact({ type: 'delete', id: characterId(0), expectedRevision: 1 })).kind).toBe('stale');
  expect((await s.transact({ type: 'delete', id: characterId(0), expectedRevision: 2 })).kind).toBe('saved');
  expect(
    (
      await s.transact({
        type: 'update',
        awards: [],
        id: characterId(0),
        expectedRevision: 2,
        checkpoint: makeCheckpoint(),
        status: 'active',
      })
    ).kind,
  ).toBe('missing');
  expect(f.read().slots.map((s) => s.id)).toEqual([characterId(1)]);
});
it('restart preserves identity/order/world/build and XP and resets only target', async () => {
  const f = setup(2),
    s = f.store(),
    before = f.read();
  const cp = makeCheckpoint();
  cp.hp = 2;
  cp.completedEncounterIds = ['slime-2'];
  cp.progression = new Progression(cp.progression).awardXp(1);
  cp.gold = '1';
  expect(
    (
      await s.transact({
        type: 'update',
        awards: [{ encounterId: 'slime-2', loot: { gold: 1, gear: null } }],
        id: characterId(0),
        expectedRevision: 1,
        checkpoint: cp,
        status: 'defeated',
      })
    ).kind,
  ).toBe('saved');
  expect((await s.transact({ type: 'restart', id: characterId(0), expectedRevision: 2 })).kind).toBe('saved');
  expect(f.read().slots[0].revision).toBe(3);
  expect(projectAdventure(f.read().slots[0])).toEqual({
    ...projectAdventure(before.slots[0]),
    progression: cp.progression,
    gold: '1',
    waveRules: 'rarity',
  });
  expect(f.read().slots[1]).toEqual(before.slots[1]);
});
it('does not accept editing character or map through autosave', async () => {
  const f = setup(1),
    cp = makeCheckpoint();
  cp.character.name = 'Edit';
  expect(
    (
      await f.store().transact({
        type: 'update',
        awards: [],
        id: characterId(0),
        expectedRevision: 1,
        checkpoint: cp,
        status: 'active',
      })
    ).kind,
  ).toBe('invalid');
  expect(f.storage.setItem).not.toHaveBeenCalled();
});
it('reports failed durable changes and keeps previous bytes', async () => {
  const f = setup(1),
    before = f.read();
  vi.mocked(f.storage.setItem).mockImplementation(() => {
    throw Error('quota');
  });
  for (const command of [
    { type: 'delete', id: characterId(0), expectedRevision: 1 },
    { type: 'restart', id: characterId(0), expectedRevision: 1 },
    { type: 'create', character: makeCheckpoint().character },
  ] as const)
    expect((await f.store().transact(command)).kind).toBe('write-failed');
  expect(f.read()).toEqual(before);
});
it('read or lock failure forbids mutations', async () => {
  const f = setup();
  for (const locks of [undefined, { request: () => Promise.reject(Error()) } as SaveLocks]) {
    expect(
      (
        await localRoster({ storage: f.storage, locks, key: 'test' }).transact({
          type: 'create',
          character: makeCheckpoint().character,
        })
      ).kind,
    ).toBe('unavailable');
  }
  expect(f.newWorld).not.toHaveBeenCalled();
  vi.mocked(f.storage.getItem).mockImplementation(() => {
    throw Error();
  });
  expect((await f.store().transact({ type: 'create', character: makeCheckpoint().character })).kind).toBe(
    'unavailable',
  );
});
it('reset only replaces confirmed invalid raw and handles failure or change', async () => {
  const f = setup(),
    s = f.store();
  f.storage.setItem('test', 'bad');
  expect((await s.transact({ type: 'reset', expectedRaw: 'older' })).kind).toBe('stale');
  vi.mocked(f.storage.setItem).mockImplementationOnce(() => {
    throw Error();
  });
  expect((await s.transact({ type: 'reset', expectedRaw: 'bad' })).kind).toBe('write-failed');
  expect((await s.transact({ type: 'reset', expectedRaw: 'bad' })).kind).toBe('saved');
  expect(f.read()).toEqual({ version: 29, slots: [] });
  expect((await s.transact({ type: 'reset', expectedRaw: JSON.stringify(f.read()) })).kind).toBe('invalid');
});
it('rejects revisions that cannot increment', async () => {
  const f = setup(1),
    r = f.read();
  r.slots[0].revision = Number.MAX_SAFE_INTEGER;
  f.storage.setItem('test', JSON.stringify(r));
  expect(
    (
      await f
        .store()
        .transact({ type: 'restart', id: characterId(0), expectedRevision: Number.MAX_SAFE_INTEGER })
    ).kind,
  ).toBe('invalid');
});
