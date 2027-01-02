import { localRoster } from './local-roster';
import { Progression } from '../src/game/progression';
import { assert, it, expect, vi } from 'vitest';
import type { SaveLocks } from '../src/infrastructure/save-coordinator';
import { characterId, currentRosterFixture, makeCheckpoint, makeWorld } from './fixtures';
import { playtestGearOptions } from '../src/game/playtest-gear';
import { projectAdventure } from '../src/game/roster';
import { parseRoster } from '../src/game/save';
import { emptyRoster } from '../src/game/vault';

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
    read: () => parseRoster(raw)!,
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
it('path testing requires an enabled build and a Warrior at level 10 or above', async () => {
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
it('Wizard paths require level 10, match their parent class and survive switching', async () => {
  const checkpoint = makeCheckpoint();
  const wizardAt = (xp: number) =>
    setup(1, {
      ...checkpoint,
      character: { ...checkpoint.character, classId: 'wizard' },
      progression: new Progression(checkpoint.progression).awardXp(xp),
    });
  const command = { type: 'choosePath', id: characterId(0), expectedRevision: 1, path: 'archmage' } as const;
  expect((await wizardAt(224).store(true).transact(command)).kind).toBe('invalid');
  const f = wizardAt(225);
  expect((await f.store().transact(command)).kind).toBe('invalid');
  expect((await f.store(true).transact(command)).kind).toBe('saved');
  expect((await f.store(true).transact({ ...command, expectedRevision: 2, path: 'champion' })).kind).toBe(
    'invalid',
  );
  expect((await f.store(true).transact({ ...command, expectedRevision: 2, path: 'abjurer' })).kind).toBe(
    'saved',
  );
  expect(projectAdventure(f.store(true).read().roster!.slots[0]!)?.character.specialization).toBe('abjurer');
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
  expect(f.read().slots[1]).toEqual({
    ...before.slots[1],
    revision: 2,
    shared: { ...before.slots[1]!.shared, gold: '1' },
  });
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
  expect(f.read()).toEqual(emptyRoster());
  expect((await s.transact({ type: 'reset', expectedRaw: s.read().raw! })).kind).toBe('invalid');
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

const testCommand = {
  type: 'createTestCharacter',
  id: characterId(0),
  expectedRevision: 1,
  level: 10,
  wave: 16,
} as const;

it.each([1, 2, 10, 16, 20, 1022])(
  'creates a persistent level 10 test copy at Wave %i without touching the source',
  async (wave) => {
    const checkpoint = makeCheckpoint();
    checkpoint.progression = new Progression(new Progression(checkpoint.progression).awardXp(400)).spendPoint(
      { group: 'skills', key: 'defense' },
    );
    checkpoint.character = { ...checkpoint.character, specialization: 'champion' };
    const f = setup(1, checkpoint);
    const store = f.store(true);
    const original = store.read().roster!.slots[0];
    expect((await store.transact({ ...testCommand, wave })).kind).toBe('saved');
    const saved = store.read().roster!;
    expect(saved.slots[0]).toEqual(original);
    const copy = saved.slots[1]!;
    expect(copy.id).toBe(characterId(1));
    expect(copy.expedition).toBeNull();
    expect(copy.shared.character.specialization).toBeUndefined();
    expect(copy.shared.equipment).toEqual(original!.shared.equipment);
    expect(copy.shared.progression).toMatchObject({ level: 10, xp: 0 });
    expect(new Progression(copy.shared.progression).availablePoints).toBe(18n);
    const map = projectAdventure(copy)!;
    expect(map.wave).toBe(wave);
    expect(map.position).toEqual(map.world.spawn);
    expect(map.completedEncounterIds).toEqual([]);
    if (wave === 16) expect(map.world.bossRoom).toBeDefined();
  },
);

it('scales the copy to wave tier, retaining affixes, higher gear and the original inventory', async () => {
  const checkpoint = makeCheckpoint();
  const weapon = 'weapon:magic:cunning:1:epic:aid,harm';
  const armor = 'armor:resistance:6:rare:bind';
  checkpoint.equipment = { weapon, armor };
  checkpoint.inventory = { [weapon]: 2, 'weapon:magic:cunning:4:epic:aid,harm': 1 };
  const store = setup(1, checkpoint).store(true);
  const original = store.read().roster!.slots[0]!;
  const equipment = {
    weapon: playtestGearOptions(original.shared, 'weapon', 16).scaled,
    armor: playtestGearOptions(original.shared, 'armor', 16).scaled,
  };
  expect(equipment).toEqual({ weapon: 'weapon:magic:cunning:4:epic:aid,harm', armor });
  expect((await store.transact({ ...testCommand, equipment })).kind).toBe('saved');
  const [source, copy] = store.read().roster!.slots;
  assert.isDefined(copy);
  expect(source).toEqual(original);
  expect(copy.shared.equipment).toEqual(equipment);
  expect(copy.shared.inventory).toEqual({ ...checkpoint.inventory, [weapon]: 3 });
  expect(projectAdventure(copy)!.hp).toBe(17);
});

it('fills empty Wizard slots at wave tier and allows a different test build', async () => {
  const checkpoint = makeCheckpoint();
  checkpoint.character.classId = 'wizard';
  const store = setup(1, checkpoint).store(true);
  const source = store.read().roster!.slots[0]!;
  expect(playtestGearOptions(source.shared, 'weapon', 16).scaled).toBe('weapon:magic:prowess-resistance:4');
  expect(playtestGearOptions(source.shared, 'armor', 16).scaled).toBe('armor:prowess-resistance:4');
  const equipment = { weapon: 'weapon:ranged:cunning:4', armor: 'armor:resistance:4' } as const;
  expect((await store.transact({ ...testCommand, equipment })).kind).toBe('saved');
  const copy = store.read().roster!.slots[1]!;
  expect(copy.shared.equipment).toEqual(equipment);
  expect(projectAdventure(copy)!.hp).toBe(13);
});

it.each(['common', 'rare', 'epic'] as const)(
  'adds %s wave supplies to the copy and merges existing stacks',
  async (supplies) => {
    const checkpoint = makeCheckpoint();
    const potion = `health-potion:${supplies}:4` as const;
    checkpoint.consumables = { [potion]: 2, 'health-potion:common:1': 1 };
    const store = setup(1, checkpoint).store(true);
    const before = store.read().roster!.slots[0];
    expect((await store.transact({ ...testCommand, supplies })).kind).toBe('saved');
    const [source, copy] = store.read().roster!.slots;
    assert.isDefined(copy);
    expect(source).toEqual(before);
    const stocked = {
      [potion]: 7,
      'health-potion:common:1': 1,
      [`resource-potion:${supplies}:4`]: 3,
      [`prowess-elixir:${supplies}:4`]: 1,
      [`cunning-elixir:${supplies}:4`]: 1,
      [`resistance-elixir:${supplies}:4`]: 1,
    };
    expect(copy.shared.consumables).toEqual(stocked);
    expect(projectAdventure(copy)!.consumables).toEqual(stocked);
  },
);

it('keeps the original bag on request and rejects overflowing item counts', async () => {
  const checkpoint = makeCheckpoint();
  checkpoint.consumables = { 'health-potion:rare:4': Number.MAX_SAFE_INTEGER };
  const f = setup(1, checkpoint);
  const store = f.store(true);
  expect((await store.transact({ ...testCommand, supplies: 'rare' })).kind).toBe('invalid');
  expect(f.storage.setItem).not.toHaveBeenCalled();
  expect((await store.transact({ ...testCommand, supplies: 'keep' })).kind).toBe('saved');
  expect(store.read().roster!.slots[1]!.shared.consumables).toEqual(checkpoint.consumables);
});

it('rejects gear outside the console choices without changing the roster', async () => {
  const f = setup(1);
  const store = f.store(true);
  for (const weapon of [
    'weapon:magic:cunning:5',
    'weapon:melee:cunning:4:rare:harm',
    'armor:resistance:4',
  ] as const) {
    expect((await store.transact({ ...testCommand, equipment: { weapon, armor: null } })).kind).toBe(
      'invalid',
    );
  }
  expect(f.storage.setItem).not.toHaveBeenCalled();
});

it('rejects disabled, stale, invalid and over-capacity playtest requests without writing', async () => {
  const f = setup(1);
  expect((await f.store().transact(testCommand)).kind).toBe('invalid');
  expect((await f.store(true).transact({ ...testCommand, expectedRevision: 2 })).kind).toBe('stale');
  for (const invalid of [
    { wave: 0 },
    { wave: 1023 },
    { wave: 1.5 },
    { level: 0 },
    { level: 1.2 },
    { level: Infinity },
  ]) {
    expect((await f.store(true).transact({ ...testCommand, ...invalid })).kind).toBe('invalid');
  }
  expect(f.storage.setItem).not.toHaveBeenCalled();
  expect((await setup(10).store(true).transact(testCommand)).kind).toBe('full');
});
