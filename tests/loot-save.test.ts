import { Progression } from '../src/game/progression';
import { currentRosterFixture } from './fixtures';
import { projectAdventure } from '../src/game/roster';
import { legacyIdentity } from './skill-fixtures';
import { expect, test } from 'vitest';
import { applyVictoryLoot, type VictoryAward } from '../src/game/loot';
import { localRoster } from './local-roster';
import type { RosterCommand } from '../src/application/roster-service';
import { loadRoster } from '../src/infrastructure/roster-storage';
import type { Checkpoint } from '../src/game/types';
import { makeCheckpoint } from './fixtures';

const id = '00000000-0000-4000-8000-000000000001';
const key = 'game.save.v29';
const locks = { request: async <T>(_name: string, run: () => T | Promise<T>) => run() };
const gear = 'weapon:melee:resistance:3:epic:aid,harm';
const other = 'weapon:melee:resistance:3:epic:aid,bind';

test('grouped awards preserve exact gold, reject unauthorized changes, and save once', async () => {
  const checkpoint: Checkpoint = { ...makeCheckpoint(), gold: '9007199254740993', inventory: { [gear]: 1 } };
  const prior = JSON.stringify(
    currentRosterFixture({ version: 26, slots: [{ id, revision: 1, status: 'active', checkpoint }] }),
  );
  let raw = prior;
  let blocked = true;
  const store = localRoster({
    storage: {
      getItem: () => raw,
      setItem: (_key, value) => {
        if (blocked) throw Error('Quota');
        raw = value;
      },
    },
    locks,
    key,
  });
  const awards: VictoryAward[] = (['slime-2', 'slime-1'] as const).map((encounterId) => ({
    encounterId,
    loot: { gold: 1, gear: encounterId === 'slime-1' ? other : gear },
  }));
  const next = {
    ...awards.reduce((cp, award) => applyVictoryLoot(cp, award.loot), checkpoint),
    progression: new Progression(checkpoint.progression).awardXp(2),
    completedEncounterIds: awards.map((award) => award.encounterId),
  };
  const command = {
    type: 'update',
    id,
    expectedRevision: 1,
    status: 'active',
    checkpoint: next,
    awards,
  } satisfies RosterCommand;
  for (const invalid of [
    { ...command, awards: [] },
    { ...command, awards: [awards[0], awards[0]] },
    { ...command, awards: [awards[1], awards[0]] },
    { ...command, awards: [{ ...awards[0], loot: { gold: 2, gear: gear as typeof gear } }, awards[1]] },
    {
      ...command,
      awards: [{ ...awards[0], loot: { gold: 1, gear: 'weapon:melee:resistance:4' as const } }, awards[1]],
    },
    {
      ...command,
      awards: [
        { ...awards[0], loot: { gold: 1, gear: 'weapon:melee:resistance:3:epic:aid,aid' as const } },
        awards[1],
      ],
    },
    { ...command, checkpoint: { ...next, gold: '9007199254740996' } },
    { ...command, checkpoint: { ...next, inventory: { [gear]: 3 } } },
  ])
    expect((await store.transact(invalid)).kind).toBe('invalid');
  expect((await store.transact(command)).kind).toBe('write-failed');
  expect(raw).toBe(prior);
  blocked = false;
  expect((await store.transact(command)).kind).toBe('saved');
  expect((await store.transact(command)).kind).toBe('stale');
  expect((await store.transact({ ...command, expectedRevision: 2 })).kind).toBe('invalid');
  const saved = projectAdventure(store.read().roster!.slots[0])!;
  expect(saved).toEqual(next);
  expect(saved.gold).toBe('9007199254740995');
  expect(saved.inventory).toEqual({ [gear]: 2, [other]: 1 });
  expect(
    (await store.transact({ type: 'equip', id, expectedRevision: 2, loadout: { armor: gear, weapon: null } }))
      .kind,
  ).toBe('invalid');
  expect(
    (await store.transact({ type: 'equip', id, expectedRevision: 2, loadout: { armor: null, weapon: gear } }))
      .kind,
  ).toBe('saved');
  expect((await store.transact({ type: 'restart', id, expectedRevision: 3 })).kind).toBe('saved');
  expect(projectAdventure(store.read().roster!.slots[0])!).toMatchObject({
    gold: next.gold,
    equipment: { weapon: gear },
    inventory: { [gear]: 1, [other]: 1 },
    completedEncounterIds: [],
  });
});

test('v18 validates old maxima and budgets before refunding and converting the saved loadout', () => {
  const base = makeCheckpoint();
  const checkpoint = {
    ...base,
    ...legacyIdentity(base),
    version: 16,
    inventory: undefined,
    gold: undefined,
    character: { ...legacyIdentity(base).character, classId: 'rogue' },
    equipment: { unlockedTier: 3, weapon: 't3-weapon-2', armor: null },
    hp: 15,
    currentResources: 15,
    completedEncounterIds: ['slime-3'],
    position: { x: 5, y: 5 },
    progression: {
      ...base.progression,
      level: 25,
      xp: 3,
      investments: {
        attributes: { prowess: 0, cunning: 10, resistance: 10 },
        skills: { combat: 1, subterfuge: 1, lore: 1 },
      },
    },
  };
  const raw = (value: unknown) =>
    JSON.stringify({ version: 18, slots: [{ id, revision: 1, status: 'active', checkpoint: value }] });
  const before = raw(checkpoint);
  const data = new Map([
    ['game.save.v18', before],
    ['game.save.v17', 'corrupt older'],
  ]);
  const storage = { getItem: (name: string) => data.get(name) ?? null };
  const migrated = projectAdventure(loadRoster(storage, key).roster!.slots[0])!;
  expect(migrated).toMatchObject({
    character: { ...base.character, classId: 'rogue' },
    world: base.world,
    initialWorld: base.initialWorld,
    completedEncounterIds: checkpoint.completedEncounterIds,
    position: checkpoint.position,
    equipment: { weapon: 'weapon:melee:prowess-cunning:3', armor: 'armor:prowess-cunning:1' },
    hp: 9,
    currentResources: 9,
    gold: '0',
    inventory: {},
    progression: {
      level: 25,
      xp: 3,
      investments: {
        attributes: { prowess: 0, cunning: 0, resistance: 0 },
        skills: base.progression.investments.skills,
      },
    },
  });
  expect(new Progression(migrated.progression).availablePoints).toBe(48n);
  expect(data.get('game.save.v18')).toBe(before);
  for (const invalid of [
    { ...checkpoint, hp: 16 },
    { ...checkpoint, currentResources: 26 },
    { ...checkpoint, equipment: { ...checkpoint.equipment, unlockedTier: 2 } },
    { ...checkpoint, progression: { ...checkpoint.progression, level: 23 } },
  ]) {
    data.set('game.save.v18', raw(invalid));
    expect(loadRoster(storage, key)).toMatchObject({ status: 'invalid', source: 18 });
  }
});
test('v19 migrates Canonical Common equipment, empty slots, exact gold and bag quantities', async () => {
  const base = makeCheckpoint();
  const legacy = {
    ...base,
    ...legacyIdentity(base),
    version: 17,
    character: { ...legacyIdentity(base).character, classId: 'rogue' },
    equipment: { weapon: null, armor: 'armor:cunning:2' },
    inventory: { 'weapon:prowess:1': 2, 'weapon:prowess:3': 1 },
    gold: '9007199254740997',
    hp: 2,
    currentResources: 4,
    completedEncounterIds: ['slime-3'],
    position: { x: 5, y: 5 },
  };
  const source = 'game.save.v19',
    target = 'game.save.v29';
  const envelope = (checkpoint: unknown) =>
    JSON.stringify({ version: 19, slots: [{ id, revision: 1, status: 'active', checkpoint }] });
  const before = envelope(legacy);
  const data = new Map([[source, before]]);
  let blocked = true;
  const store = localRoster({
    storage: {
      getItem: (name) => data.get(name) ?? null,
      setItem: (name, value) => {
        if (blocked) throw Error('Quota');
        data.set(name, value);
      },
    },
    locks,
    key: target,
  });
  const observation = store.read();
  expect(observation).toMatchObject({ status: 'ready', source: 19 });
  const checkpoint = projectAdventure(observation.roster!.slots[0])!;
  expect(checkpoint).toMatchObject({
    version: 24,
    shops: [],
    earlyBlackMarketWave: null,
    equipment: legacy.equipment,
    gold: legacy.gold,
    inventory: { 'weapon:melee:prowess:1': 2, 'weapon:melee:prowess:3': 1 },
  });
  const update = { type: 'respecSkills', id, expectedRevision: 1, skills: base.character.skills } as const;
  expect((await store.transact(update)).kind).toBe('write-failed');
  expect(data.get(source)).toBe(before);
  expect(data.has(target)).toBe(false);
  blocked = false;
  expect((await store.transact(update)).kind).toBe('saved');
  expect(data.get(source)).toBe(before);
  expect(projectAdventure(store.read().roster!.slots[0])!).toEqual(checkpoint);
  data.delete(target);
  data.set(source, envelope({ ...legacy, inventory: { [gear]: 1 } }));
  expect(store.read()).toMatchObject({ status: 'invalid', source: 19 });
});
