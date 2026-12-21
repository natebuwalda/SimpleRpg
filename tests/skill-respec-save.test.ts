import { Progression } from '../src/game/progression';
import { adventureSnapshot } from './fixtures';
import { projectAdventure } from '../src/game/roster';
import { expect, test } from 'vitest';
import { createRosterStore } from '../src/game/roster-store';
import { createCheckpoint, findMoreMonsters, generateWorld, placeMonsters } from '../src/game/world';
import { legacyWorld, sampleSkills } from './skill-fixtures';

const oldKey = 'test.save.v23';
const key = 'test.save.v29';
const id = '00000000-0000-4000-8000-000000000001';
const wizardId = '00000000-0000-4000-8000-000000000002';
const hiddenId = '00000000-0000-4000-8000-000000000003';
const skills = sampleSkills(2, 3, 1);
const locks = { request: async <T>(_key: string, run: () => T | Promise<T>) => run() };

test('respec converts saved gear and preserves each adventure across retries and unrelated writes', async () => {
  const first = createCheckpoint(
    generateWorld(() => 0),
    undefined,
    () => 0,
  );
  const wave = findMoreMonsters(
    {
      ...first,
      initialChestOpened: true,
      completedEncounterIds: first.world.encounters.map((entry) => entry.id),
    },
    () => 0,
  );
  const reserved = [wave.world.features!.chest.position, ...wave.shops.map((shop) => shop.position)];
  const trap = wave.world.features!.trap;
  if (trap?.kind === 'floor') reserved.push(trap.position);
  const oldWorld = legacyWorld({
    ...wave.world,
    encounters: placeMonsters(wave.world, ['slime', 'thug', 'warg'], [], reserved, () => 0),
  });
  const oldWeapon = 'weapon:prowess-resistance:1';
  const legacy = {
    ...wave,
    world: oldWorld,
    initialWorld: legacyWorld(wave.initialWorld),
    waveRules: 'bestiary',
    version: 21,
    equipment: { ...wave.equipment, weapon: oldWeapon },
    inventory: { 'weapon:cunning:2:rare:aid': 2 },
    gold: '30',
    hp: 3,
    character: { ...wave.character, skills: { combat: 2, subterfuge: 2, lore: 1 } },
    progression: {
      ...wave.progression,
      level: 5,
      xp: 1,
      investments: {
        ...wave.progression.investments,
        skills: { combat: 1, subterfuge: 0, lore: 1 },
      },
    },
    shops: wave.shops.map((shop) => ({
      ...shop,
      offers: shop.offers.map((offer) => ({
        ...offer,
        item: offer.item.replace(/^weapon:(?:melee|magic|ranged):/, 'weapon:'),
      })),
    })),
    mapFeatures: { ...wave.mapFeatures, trapDetected: true, checkedPairs: [{ cunning: 3, subterfuge: 2 }] },
  };
  const bytes = JSON.stringify({
    version: 23,
    slots: [
      { id, revision: 1, status: 'active', checkpoint: legacy },
      {
        id: wizardId,
        revision: 1,
        status: 'defeated',
        checkpoint: { ...legacy, character: { ...legacy.character, classId: 'wizard' } },
      },
      {
        id: hiddenId,
        revision: 1,
        status: 'active',
        checkpoint: { ...legacy, mapFeatures: { ...legacy.mapFeatures, trapDetected: false } },
      },
    ],
  });
  const values = new Map([[oldKey, bytes]]);
  let failing = true;
  const store = createRosterStore(
    {
      getItem: (name) => values.get(name) ?? null,
      setItem(name, value) {
        if (failing) throw Error('quota');
        values.set(name, value);
      },
    },
    locks,
    key,
  );
  expect(adventureSnapshot(store.read())).toMatchObject({
    status: 'ready',
    source: 23,
    roster: {
      slots: [
        {
          needsSkillRespec: true,
          checkpoint: { equipment: { weapon: 'weapon:melee:prowess-resistance:1' } },
        },
        {
          needsSkillRespec: true,
          checkpoint: { equipment: { weapon: 'weapon:magic:prowess-resistance:1' } },
        },
        { needsSkillRespec: true, checkpoint: { mapFeatures: { trapDetected: false } } },
      ],
    },
  });
  const action = { type: 'respecSkills', id, expectedRevision: 1, skills } as const;
  expect((await store.transact(action)).kind).toBe('write-failed');
  expect(values.get(oldKey)).toBe(bytes);
  expect(values.has(key)).toBe(false);
  failing = false;
  const results = await Promise.all([store.transact(action), store.transact(action)]);
  expect(results.map((result) => result.kind)).toEqual(['saved', 'stale']);
  const [active, defeated] = store.read().roster!.slots;
  expect(active.needsSkillRespec).toBeUndefined();
  expect(new Progression(projectAdventure(active!)!.progression).availablePoints).toBe(8n);
  expect(projectAdventure(active!)!).toMatchObject({
    hp: 3,
    gold: '30',
    position: wave.position,
    initialChestOpened: true,
    character: { skills },
    inventory: { 'weapon:melee:cunning:2:rare:aid': 2 },
    mapFeatures: { trapDetected: true, checkedPairs: [{ cunning: 3, detection: 2 }] },
  });
  expect(adventureSnapshot(defeated)).toMatchObject({
    needsSkillRespec: true,
    status: 'defeated',
    checkpoint: {
      shops: [
        {
          offers: expect.arrayContaining([
            expect.objectContaining({ item: expect.stringMatching(/^weapon:magic:/) }),
          ]),
        },
        ...projectAdventure(defeated!)!.shops.slice(1),
      ],
    },
  });
  expect((await store.transact({ type: 'restart', id: wizardId, expectedRevision: 1 })).kind).toBe('invalid');
  expect(adventureSnapshot(await store.transact({ ...action, id: wizardId }))).toMatchObject({
    kind: 'saved',
    slot: { status: 'defeated' },
  });
  expect((await store.transact({ ...action, expectedRevision: 2 })).kind).toBe('invalid');
  expect(adventureSnapshot(await store.transact({ ...action, id: hiddenId }))).toMatchObject({
    kind: 'saved',
    slot: {
      checkpoint: {
        mapFeatures: { checkedPairs: [{ cunning: 3, detection: 3 }] },
      },
    },
  });
});
