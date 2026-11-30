import { expect, test } from 'vitest';
import { applyVictoryLoot, type VictoryAward } from '../src/game/loot';
import { awardXp, availablePoints } from '../src/game/progression';
import { createRosterStore, type RosterCommand } from '../src/game/roster-store';
import { loadRoster } from '../src/game/save';
import { makeCheckpoint } from './fixtures';

const id = '00000000-0000-4000-8000-000000000001';
const key = 'game.save.v19';
const locks = { request: async <T>(_name: string, run: () => T | Promise<T>) => run() };
const gear = 'weapon:resistance:3';

test('grouped awards preserve exact gold, reject unauthorized changes, and save once', async () => {
  const checkpoint = { ...makeCheckpoint(), gold: '9007199254740993' };
  const prior = JSON.stringify({ version: 19, slots: [{ id, revision: 1, status: 'active', checkpoint }] });
  let raw = prior;
  let blocked = true;
  const store = createRosterStore({ getItem: () => raw, setItem: (_key, value) => { if (blocked) throw Error('Quota'); raw = value; } }, locks, key);
  const awards: VictoryAward[] = (['slime-2', 'slime-1'] as const).map(encounterId => ({
    encounterId, loot: { gold: 1, gear },
  }));
  const next = {
    ...awards.reduce((cp, award) => applyVictoryLoot(cp, award.loot), checkpoint),
    progression: awardXp(checkpoint.progression, 2),
    completedEncounterIds: awards.map(award => award.encounterId),
  };
  const command = { type: 'update', id, expectedRevision: 1, status: 'active', checkpoint: next, awards } satisfies RosterCommand;
  for (const invalid of [
    { ...command, awards: [] }, { ...command, awards: [awards[0], awards[0]] },
    { ...command, awards: [awards[1], awards[0]] },
    { ...command, awards: [{ ...awards[0], loot: { gold: 2, gear: gear as typeof gear } }, awards[1]] },
    { ...command, awards: [{ ...awards[0], loot: { gold: 1, gear: 'weapon:resistance:4' as const } }, awards[1]] },
    { ...command, checkpoint: { ...next, gold: '9007199254740996' } },
    { ...command, checkpoint: { ...next, inventory: { [gear]: 3 } } },
  ]) expect((await store.transact(invalid)).kind).toBe('invalid');
  expect((await store.transact(command)).kind).toBe('write-failed');
  expect(raw).toBe(prior);
  blocked = false;
  expect((await store.transact(command)).kind).toBe('saved');
  expect((await store.transact(command)).kind).toBe('stale');
  expect((await store.transact({ ...command, expectedRevision: 2 })).kind).toBe('invalid');
  const saved = store.read().roster!.slots[0].checkpoint;
  expect(saved).toEqual(next);
  expect(saved.gold).toBe('9007199254740995');
  expect((await store.transact({ type: 'restart', id, expectedRevision: 2 })).kind).toBe('saved');
  expect(store.read().roster!.slots[0].checkpoint).toMatchObject({ gold: next.gold, inventory: next.inventory, completedEncounterIds: [] });
});

test('v18 validates old maxima and budgets before refunding and converting the saved loadout', () => {
  const base = makeCheckpoint();
  const checkpoint = { ...base, version: 16, inventory: undefined, gold: undefined,
    character: { ...base.character, classId: 'rogue' },
    equipment: { unlockedTier: 3, weapon: 't3-weapon-2', armor: null },
    hp: 15, currentResources: 15, completedEncounterIds: ['slime-3'], position: { x: 5, y: 5 },
    progression: { ...base.progression, level: 25, xp: 3, investments: {
      attributes: { prowess: 0, cunning: 10, resistance: 10 },
      skills: { combat: 1, subterfuge: 1, lore: 1 },
    } },
  };
  const raw = (value: unknown) => JSON.stringify({ version: 18, slots: [{ id, revision: 1, status: 'active', checkpoint: value }] });
  const before = raw(checkpoint);
  const data = new Map([['game.save.v18', before], ['game.save.v17', 'corrupt older']]);
  const storage = { getItem: (name: string) => data.get(name) ?? null };
  const migrated = loadRoster(storage, key).roster!.slots[0].checkpoint;
  expect(migrated).toMatchObject({
    character: checkpoint.character, world: checkpoint.world, initialWorld: checkpoint.initialWorld,
    completedEncounterIds: checkpoint.completedEncounterIds, position: checkpoint.position,
    equipment: { weapon: 'weapon:prowess-cunning:3', armor: 'armor:prowess-cunning:1' },
    hp: 9, currentResources: 9, gold: '0', inventory: {},
    progression: { level: 25, xp: 3, investments: { attributes: { prowess: 0, cunning: 0, resistance: 0 },
      skills: checkpoint.progression.investments.skills } },
  });
  expect(availablePoints(migrated.progression)).toBe(21);
  expect(data.get('game.save.v18')).toBe(before);
  for (const invalid of [
    { ...checkpoint, hp: 16 }, { ...checkpoint, currentResources: 26 },
    { ...checkpoint, equipment: { ...checkpoint.equipment, unlockedTier: 2 } },
    { ...checkpoint, progression: { ...checkpoint.progression, level: 23 } },
  ]) {
    data.set('game.save.v18', raw(invalid));
    expect(loadRoster(storage, key)).toMatchObject({ status: 'invalid', source: 18 });
  }
});
