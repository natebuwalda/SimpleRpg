import { localRoster } from './local-roster';
import { Progression } from '../src/game/progression';
import { currentRosterFixture } from './fixtures';
import { projectAdventure } from '../src/game/roster';
import { expect, test } from 'vitest';
import { BIOME_IDS } from '../src/game/biomes';
import { BossRoomAccess } from '../src/game/boss-room';
import { World, createCheckpoint, generateWorld, restartCheckpoint } from '../src/game/world';
import { parseCheckpoint } from '../src/game/save';
import { loadRoster } from '../src/infrastructure/roster-storage';
import { applyVictoryLoot, rollBossVictoryLoot } from '../src/game/loot';
import { makeCheckpoint } from './fixtures';
import { monsterThreat } from '../src/game/monster-rarity';
import type { Checkpoint } from '../src/game/types';

const rosterKey = 'game.save.v29';
const id = '00000000-0000-4000-8000-000000000001';
const order = [...BIOME_IDS.filter((biome) => biome !== 'forest'), 'forest' as const];
function capstone() {
  const base = makeCheckpoint();
  return new World({
    ...base,
    wave: 6,
    biomeRotation: { order, index: 7, blockStartWave: 5 },
    completedEncounterIds: base.world.encounters.map((entry) => entry.id),
  }).findMoreMonsters({ random: () => 0 });
}
function historic(checkpoint: Checkpoint) {
  const { bossRoom, ...world } = checkpoint.world;
  return {
    ...checkpoint,
    version: 23,
    world: { ...world, version: 5 },
    initialWorld: { ...checkpoint.initialWorld, version: 5 },
  };
}
function storeWith(checkpoint: Checkpoint, allowEarlyBiome = false) {
  let raw = JSON.stringify(
    currentRosterFixture({ version: 26, slots: [{ id, revision: 1, status: 'active', checkpoint }] }),
  );
  let failing = false;
  let queue = Promise.resolve();
  const store = localRoster({
    storage: {
      getItem: () => raw,
      setItem(_key, value) {
        if (failing) throw Error('quota');
        raw = value;
      },
    },
    locks: {
      request<T>(_key: string, run: () => T | Promise<T>) {
        const next = queue.then(run);
        queue = next.then(() => undefined);
        return next;
      },
    },
    key: rosterKey,
    allowEarlyBiome,
    newWaveRandom: () => 0,
  });
  return {
    store,
    snapshot: () => raw,
    block: (value: boolean) => {
      failing = value;
    },
  };
}

test('the original tutorial saves Slymok, unlocks it durably, and pays once on victory', async () => {
  const initial = createCheckpoint(generateWorld(() => 0.2));
  expect(initial.world.bossRoom?.bossId).toBe('slymok');
  expect(initial.world.encounters.map((entry) => entry.species)).toEqual(['slime', 'slime', 'slime']);
  const parse = (checkpoint: Checkpoint) => parseCheckpoint(JSON.stringify(checkpoint));
  expect(parse(initial)).toEqual(initial);
  expect(parse({ ...initial, initialWorld: { ...initial.initialWorld, bossRoom: undefined } })).toBeNull();
  expect(parse({ ...initial, position: initial.world.bossRoom!.entrance })).toBeNull();
  const ids = initial.world.encounters.map((entry) => entry.id);
  const before = {
    ...initial,
    completedEncounterIds: ids.slice(0, 2),
    progression: new Progression(initial.progression).awardXp(2),
  };
  const { store, snapshot, block } = storeWith(before);
  const slimeLoot = { gold: 1, gear: null };
  const cleared = {
    ...applyVictoryLoot(before, slimeLoot),
    completedEncounterIds: ids,
    progression: new Progression(before.progression).awardXp(1),
  };
  const clear = {
    type: 'update',
    id,
    expectedRevision: 1,
    status: 'active',
    checkpoint: cleared,
    awards: [{ encounterId: ids[2], loot: slimeLoot }],
  } as const;
  const old = snapshot();
  block(true);
  expect((await store.transact(clear)).kind).toBe('write-failed');
  expect(snapshot()).toBe(old);
  expect(new BossRoomAccess(projectAdventure(store.read().roster!.slots[0])!).status).toBe('sealed');
  block(false);
  expect((await store.transact(clear)).kind).toBe('saved');
  expect(new BossRoomAccess(projectAdventure(store.read().roster!.slots[0])!).status).toBe('open');
  expect(new World(cleared).canFindMoreMonsters).toBe(true);
  const skipped = new World(cleared).findMoreMonsters({ random: () => 0.2 });
  expect(skipped).toMatchObject({ wave: 2, progression: { xp: 3 }, initialWorld: initial.world });
  expect(parse(skipped)).toEqual(skipped);
  expect(parse({ ...skipped, world: { ...skipped.world, bossRoom: initial.world.bossRoom } })).toBeNull();
  expect(restartCheckpoint(skipped).world).toEqual(initial.world);
  expect(restartCheckpoint(makeCheckpoint()).world.bossRoom).toBeUndefined();

  const loot = rollBossVictoryLoot(1, 1, () => 0.999, 'slymok');
  expect(loot).toEqual({ gold: 3, gear: expect.stringMatching(/:1:rare:[^,]+$/) });
  const victory = {
    ...applyVictoryLoot(cleared, loot),
    completedEncounterIds: [...ids, 'boss' as const],
    progression: new Progression(cleared.progression).awardXp(1),
  };
  const finish = {
    ...clear,
    expectedRevision: 2,
    checkpoint: victory,
    awards: [{ encounterId: 'boss', loot }],
  } as const;
  expect(
    (await store.transact({ ...finish, awards: [{ encounterId: 'boss', loot: { ...loot, gold: 4 } }] })).kind,
  ).toBe('invalid');
  block(true);
  const open = snapshot();
  expect((await store.transact(finish)).kind).toBe('write-failed');
  expect(snapshot()).toBe(open);
  block(false);
  expect((await store.transact(finish)).kind).toBe('saved');
  expect((await store.transact(finish)).kind).toBe('stale');
  expect(projectAdventure(store.read().roster!.slots[0])!).toMatchObject({
    completedEncounterIds: [...ids, 'boss'],
    progression: { level: 1, xp: 4 },
    inventory: { [loot.gear]: 1 },
  });
});

test('the Acceptance shortcut opens a durable boss-only map and resumes the rotation', async () => {
  const cap = capstone();
  const cleared = {
    ...cap,
    completedEncounterIds: [...cap.world.encounters.map((entry) => entry.id), 'boss' as const],
  };
  const command = { type: 'findAndSpawnBoss', id, expectedRevision: 1 } as const;
  expect(new World(cap).findAndSpawnBoss(() => 0)).toBe(cap);
  expect((await storeWith(cleared).store.transact(command)).kind).toBe('invalid');
  const { store, snapshot, block } = storeWith(cleared, true);
  expect((await store.transact(command)).kind).toBe('saved');
  expect((await store.transact(command)).kind).toBe('stale');
  const open = projectAdventure(store.read().roster!.slots[0])!;
  expect(open).toMatchObject({
    wave: 8,
    bossShortcutFromWave: 7,
    world: { tileset: 'forest', encounters: [] },
    gold: cleared.gold,
    progression: cleared.progression,
  });
  expect(open.position).toEqual(open.world.spawn);
  expect(new BossRoomAccess(open).status).toBe('open');
  const parse = (value: Checkpoint) => parseCheckpoint(JSON.stringify(value));
  expect(parse(open)).toEqual(open);
  expect(parse({ ...open, bossShortcutFromWave: 8 })).toBeNull();
  expect(parse({ ...open, world: { ...open.world, bossRoom: undefined } })).toBeNull();
  expect(parse({ ...open, world: { ...open.world, encounters: cap.world.encounters } })).toBeNull();
  expect(restartCheckpoint(open).bossShortcutFromWave).toBeUndefined();

  const loot = rollBossVictoryLoot(8, 13, () => 0.999);
  const victory: Checkpoint = {
    ...applyVictoryLoot(open, loot),
    progression: new Progression(open.progression).awardXp(13),
    completedEncounterIds: ['boss'],
  };
  const finish = {
    type: 'update',
    id,
    expectedRevision: 2,
    status: 'active',
    checkpoint: victory,
    awards: [{ encounterId: 'boss', loot }],
  } as const;
  const before = snapshot();
  block(true);
  expect((await store.transact(finish)).kind).toBe('write-failed');
  expect(snapshot()).toBe(before);
  block(false);
  expect((await store.transact(finish)).kind).toBe('saved');
  expect((await store.transact(finish)).kind).toBe('stale');
  const defeated = projectAdventure(store.read().roster!.slots[0])!;
  expect(defeated.inventory[loot.gear!]).toBe(1);
  const repeated = new World(defeated).findAndSpawnBoss(() => 0);
  expect(parse(repeated)).toEqual(repeated);
  const regular = new World({ ...repeated, completedEncounterIds: ['boss'] }).findMoreMonsters({
    random: () => 0,
  });
  expect(regular).toMatchObject({
    wave: 10,
    world: { tileset: order[0] },
    biomeRotation: { index: 0, blockStartWave: 10 },
  });
  expect(regular.bossShortcutFromWave).toBeUndefined();
  expect(parse(regular)).toEqual(regular);
});

test('a v25 Forest capstone keeps its existing map and pending respec flag', () => {
  const checkpoint = historic(capstone());
  const raw = JSON.stringify({
    version: 25,
    slots: [
      { id, revision: 1, status: 'active', checkpoint },
      { id: id.replace(/1$/, '2'), revision: 3, status: 'defeated', needsSkillRespec: true, checkpoint },
    ],
  });
  const storage = { getItem: (name: string) => (name === 'game.save.v25' ? raw : null) };
  const loaded = loadRoster(storage, rosterKey);
  expect(loaded).toMatchObject({ status: 'ready', source: 25 });
  const [active, pending] = loaded.roster!.slots;
  expect(active.needsSkillRespec).toBeUndefined();
  expect(pending.needsSkillRespec).toBe(true);
  expect(projectAdventure(active!)!.world.bossRoom).toBeUndefined();
  expect(projectAdventure(active!)!.world.encounters).toEqual(checkpoint.world.encounters);
  expect(storage.getItem('game.save.v25')).toBe(raw);
});

test('boss room progress forbids early entry or a forged boss and survives parsing', () => {
  const checkpoint = capstone();
  const room = checkpoint.world.bossRoom!;
  expect(parseCheckpoint(JSON.stringify(checkpoint))).toEqual(checkpoint);
  for (const invalid of [
    { ...checkpoint, completedEncounterIds: ['boss'] },
    { ...checkpoint, position: room.entrance },
    { ...checkpoint, position: room.bossPosition },
    { ...checkpoint, world: { ...checkpoint.world, bossRoom: { ...room, bossId: 'cave-bear' } } },
    {
      ...checkpoint,
      world: { ...checkpoint.world, bossRoom: { ...room, entrance: checkpoint.world.spawn } },
    },
    {
      ...checkpoint,
      world: { ...checkpoint.world, bossRoom: { ...room, footprint: room.footprint.slice(1) } },
    },
  ])
    expect(parseCheckpoint(JSON.stringify(invalid))).toBeNull();
  const open = { ...checkpoint, completedEncounterIds: checkpoint.world.encounters.map((entry) => entry.id) };
  expect(parseCheckpoint(JSON.stringify({ ...open, position: room.entrance }))).not.toBeNull();
  expect(parseCheckpoint(JSON.stringify({ ...open, position: room.bossPosition }))).toBeNull();
  expect(restartCheckpoint(open).world.bossRoom).toBeUndefined();
});

test('last ordinary victory and its unlock survive a retry, then an Epic boss award commits once', async () => {
  const checkpoint = capstone();
  const missing =
    checkpoint.world.encounters.find((entry) => entry.rarity === 'common') ?? checkpoint.world.encounters[0];
  const before = {
    ...checkpoint,
    completedEncounterIds: checkpoint.world.encounters
      .filter((entry) => entry.id !== missing.id)
      .map((entry) => entry.id),
  };
  const { store, snapshot, block } = storeWith(before);
  const plain = { gold: 1, gear: 'weapon:melee:prowess:2:rare:aid' } as const;
  const xp = monsterThreat(missing);
  const ordinary: Checkpoint = {
    ...applyVictoryLoot(before, plain),
    progression: new Progression(before.progression).awardXp(xp),
    completedEncounterIds: [...before.completedEncounterIds, missing.id],
  };
  const update = {
    type: 'update',
    id,
    expectedRevision: 1,
    status: 'active',
    checkpoint: ordinary,
    awards: [{ encounterId: missing.id, loot: plain }],
  } as const;
  const initial = snapshot();
  block(true);
  expect((await store.transact(update)).kind).toBe('write-failed');
  expect(snapshot()).toBe(initial);
  expect(new BossRoomAccess(projectAdventure(store.read().roster!.slots[0])!).status).toBe('sealed');
  block(false);
  expect((await store.transact(update)).kind).toBe('saved');
  expect(new BossRoomAccess(projectAdventure(store.read().roster!.slots[0])!).status).toBe('open');

  const loot = rollBossVictoryLoot(7, 11, () => 0.999);
  expect(loot).toEqual({ gold: 77, gear: expect.stringContaining(':epic:') });
  const after: Checkpoint = {
    ...applyVictoryLoot(ordinary, loot),
    progression: new Progression(ordinary.progression).awardXp(11),
    completedEncounterIds: [...ordinary.completedEncounterIds, 'boss'],
  };
  const boss = {
    ...update,
    expectedRevision: 2,
    checkpoint: after,
    awards: [{ encounterId: 'boss', loot }],
  } as const;
  expect(
    (
      await store.transact({
        ...boss,
        awards: [{ encounterId: 'boss', loot: { ...loot, gear: plain.gear } }],
      })
    ).kind,
  ).toBe('invalid');
  const open = snapshot();
  block(true);
  expect((await store.transact(boss)).kind).toBe('write-failed');
  expect(snapshot()).toBe(open);
  block(false);
  expect(
    (await Promise.all([store.transact(boss), store.transact(boss)])).map((entry) => entry.kind),
  ).toEqual(['saved', 'stale']);
  expect(new BossRoomAccess(projectAdventure(store.read().roster!.slots[0])!).status).toBe('defeated');
  expect(projectAdventure(store.read().roster!.slots[0])!.inventory[loot.gear!]).toBe(1);
});
