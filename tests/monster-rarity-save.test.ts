import { localRoster } from './local-roster';
import { Progression } from '../src/game/progression';
import { currentRosterFixture } from './fixtures';
import { projectAdventure } from '../src/game/roster';
import { expect, test } from 'vitest';
import { applyVictoryLoot } from '../src/game/loot';
import { RARITY_ENCOUNTER_IDS, type Checkpoint } from '../src/game/types';
import { parseCheckpoint } from '../src/game/save';
import { loadRoster } from '../src/infrastructure/roster-storage';
import { makeCheckpoint, worldWithSpecies } from './fixtures';
import { Wave } from '../src/game/waves';
import { World, restartCheckpoint } from '../src/game/world';

const id = '00000000-0000-4000-8000-000000000001';
function legacyWorld(world: ReturnType<typeof makeCheckpoint>['world']) {
  return {
    ...world,
    version: 4,
    encounters: world.encounters.map(({ id, species, position }) => ({ id, species, position })),
  };
}

test('v24 keeps a late wave and only its previously pending Skill respecs', () => {
  const base = makeCheckpoint();
  const old = {
    ...base,
    version: 22,
    waveRules: 'bestiary',
    wave: 15,
    world: legacyWorld(worldWithSpecies(base.world, ['mantis', 'pudding', 'wyrm'])),
    initialWorld: legacyWorld(base.initialWorld),
    completedEncounterIds: ['slime-1'],
    equipment: { weapon: 'weapon:ranged:prowess:1', armor: null },
  };
  const bytes = JSON.stringify({
    version: 24,
    slots: [
      { id, revision: 5, status: 'active', checkpoint: old },
      { id: id.replace(/1$/, '2'), revision: 3, status: 'defeated', needsSkillRespec: true, checkpoint: old },
    ],
  });
  const storage = { getItem: (key: string) => (key === 'test.save.v24' ? bytes : null) };
  const loaded = loadRoster(storage, 'test.save.v29');
  expect(loaded).toMatchObject({ status: 'ready', source: 24, roster: { version: 29 } });
  const [active, defeated] = loaded.roster!.slots;
  expect(active.needsSkillRespec).toBeUndefined();
  expect(defeated.needsSkillRespec).toBe(true);
  expect(projectAdventure(active!)!).toMatchObject({
    waveRules: 'bestiary',
    completedEncounterIds: ['slime-1'],
    equipment: old.equipment,
  });
  expect(
    projectAdventure(active!)!.world.encounters.map(({ id, species, position }) => ({
      id,
      species,
      position,
    })),
  ).toEqual(old.world.encounters);
  expect(
    projectAdventure(active!)!.world.encounters.every(
      (entry) => entry.rarity === 'common' && !entry.affixes.length,
    ),
  ).toBe(true);
  expect(
    new Wave(15).monsterStats(
      projectAdventure(active!)!.world.encounters[0],
      projectAdventure(active!)!.waveRules,
    ),
  ).toEqual(new Wave(15).monsterStats('mantis', 'bestiary'));
  const parsed = parseCheckpoint(JSON.stringify(projectAdventure(active!)!));
  expect(parsed).toEqual(projectAdventure(active!)!);
  const advanced = new World({
    ...projectAdventure(active!)!,
    completedEncounterIds: projectAdventure(active!)!.world.encounters.map((entry) => entry.id),
  }).findMoreMonsters({ random: () => 0 });
  expect(advanced).toMatchObject({ waveRules: 'rarity', wave: 16 });
  expect(advanced.world.encounters.every((entry) => entry.rarity === 'epic')).toBe(true);
  expect(restartCheckpoint(projectAdventure(active!)!).world).toEqual(
    projectAdventure(active!)!.initialWorld,
  );
  expect(storage.getItem('test.save.v24')).toBe(bytes);
});

test('current saves reject invalid composition, traits, placement, or completion IDs', () => {
  const base = makeCheckpoint();
  const monsters = new Wave(13).selectMonsters(() => 0);
  const encounters = monsters.map((monster, index) => ({
    ...monster,
    id: 'monster-' + (index + 1),
    position: { x: 4 + index, y: 3 },
  }));
  const checkpoint = { ...base, wave: 13, waveRules: 'rarity', world: { ...base.world, encounters } };
  expect(parseCheckpoint(JSON.stringify(checkpoint))).toMatchObject({ wave: 13, world: { encounters } });
  for (const bad of [
    { ...checkpoint, completedEncounterIds: ['monster-5'] },
    { ...checkpoint, world: { ...checkpoint.world, encounters: encounters.slice(1) } },
    ...[
      { affixes: ['swift', 'swift'] },
      { affixes: ['unknown', 'swift'] },
      { affixes: ['swift'] },
      { rarity: 'legendary' },
      { rarity: 'rare', affixes: ['swift'] },
      { position: encounters[1].position },
      { id: encounters[1].id },
      { position: base.world.spawn },
    ].map((fields) => ({
      ...checkpoint,
      world: { ...checkpoint.world, encounters: [{ ...encounters[0], ...fields }, ...encounters.slice(1)] },
    })),
  ])
    expect(parseCheckpoint(JSON.stringify(bad))).toBeNull();
});

test('an Epic award saves exactly once and rejects missing, downgraded or oversized rewards', async () => {
  const base = makeCheckpoint();
  const monsters = new Wave(13).selectMonsters(() => 0);
  const checkpoint = {
    ...base,
    wave: 13,
    waveRules: 'rarity' as const,
    world: {
      ...base.world,
      encounters: monsters.map((monster, index) => ({
        ...monster,
        id: RARITY_ENCOUNTER_IDS[index],
        position: { x: 4 + index, y: 3 },
      })),
    },
  };
  const key = 'test.save.v29';
  const original = JSON.stringify(
    currentRosterFixture({ version: 26, slots: [{ id, revision: 1, status: 'active', checkpoint }] }),
  );
  let raw = original;
  let quota = true;
  let queue = Promise.resolve();
  const store = localRoster({
    storage: {
      getItem: () => raw,
      setItem(_key, value) {
        if (quota) throw Error('quota');
        raw = value;
      },
    },
    locks: {
      request<T>(_key: string, run: () => T | Promise<T>) {
        const job = queue.then(run);
        queue = job.then(() => undefined);
        return job;
      },
    },
    key,
  });
  const loot = { gold: 65, gear: 'weapon:melee:prowess:4:rare:aid' } as const;
  const encounterId = 'monster-1';
  const after: Checkpoint = {
    ...applyVictoryLoot(checkpoint, loot),
    progression: new Progression(checkpoint.progression).awardXp(5),
    completedEncounterIds: [encounterId],
  };
  const update = {
    type: 'update',
    id,
    expectedRevision: 1,
    status: 'active',
    checkpoint: after,
    awards: [{ encounterId, loot }],
  } as const;
  for (const bad of [
    { ...loot, gear: null },
    { ...loot, gear: 'weapon:melee:prowess:4' as const },
    { ...loot, gold: 66 },
  ]) {
    expect((await store.transact({ ...update, awards: [{ encounterId, loot: bad }] })).kind).toBe('invalid');
  }
  expect((await store.transact(update)).kind).toBe('write-failed');
  expect(raw).toBe(original);
  quota = false;
  expect(
    (await Promise.all([store.transact(update), store.transact(update)])).map((entry) => entry.kind),
  ).toEqual(['saved', 'stale']);
  expect(projectAdventure(store.read().roster!.slots[0])!).toMatchObject({
    gold: '65',
    inventory: { [loot.gear]: 1 },
    progression: { level: 2, xp: 0 },
    completedEncounterIds: [encounterId],
  });
});
