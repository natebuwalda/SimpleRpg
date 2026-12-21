import { RosterStore } from '../src/game/roster-store';
import { adventureSnapshot } from './fixtures';
import { currentRosterFixture } from './fixtures';
import { projectAdventure } from '../src/game/roster';
import { expect, test } from 'vitest';
import { parseCheckpoint, parseRoster } from '../src/game/save';
import { transition } from '../src/game/session';
import { createCheckpoint, restartCheckpoint } from '../src/game/world';
import { makeCheckpoint, makeWorld } from './fixtures';

const current = 'game.save.v29';
const id = (index: number) => `00000000-0000-4000-8000-${String(index).padStart(12, '0')}`;
const locks = { request: async <T>(_name: string, run: () => Promise<T> | T) => run() };
const miss = () => 0;
const right = { type: 'move', direction: 'right' } as const;
const rogue = { ...makeCheckpoint().character, classId: 'rogue' as const };

test('Rogue balances are required in current saves, persist through advancement, and reset to zero', async () => {
  const checkpoint = createCheckpoint(makeWorld(), rogue);
  expect(checkpoint.currentResources).toBe(0);
  for (const amount of [undefined, -1, 1.5, 8, null, '3']) {
    expect(parseCheckpoint(JSON.stringify({ ...checkpoint, currentResources: amount }))).toBeNull();
  }
  expect(parseCheckpoint(JSON.stringify({ ...makeCheckpoint(), currentResources: 3 }))).toBeNull();
  checkpoint.currentResources = 5;
  checkpoint.progression.level = 2;
  let raw = JSON.stringify(
    currentRosterFixture({ version: 26, slots: [{ id: id(0), revision: 1, status: 'active', checkpoint }] }),
  );
  const store = new RosterStore({
    storage: {
      getItem: () => raw,
      setItem: (_key, value) => {
        raw = value;
      },
    },
    locks,
    key: current,
  });
  const result = await store.transact({
    type: 'spendPoint',
    id: id(0),
    expectedRevision: 1,
    rating: { group: 'skills', key: 'detection' },
  });
  expect(adventureSnapshot(result)).toMatchObject({
    kind: 'saved',
    slot: { checkpoint: { currentResources: 5 } },
  });
  const saved = projectAdventure(store.read().roster!.slots[0])!;
  expect(saved.currentResources).toBe(5);
  expect(restartCheckpoint(saved)).toMatchObject({ currentResources: 0, progression: saved.progression });
});

test('Rogue escape and victory carry balances, and a failed write retries the complete victory once', async () => {
  const checkpoint = {
    ...createCheckpoint(makeWorld(), rogue),
    currentResources: 2,
    hp: 2,
    position: { x: 14, y: 15 },
  };
  const battle = transition({ kind: 'exploring', checkpoint }, right, miss);
  const stacked = transition(battle, { type: 'melee' }, miss);
  const ready = transition(stacked, { type: 'melee' }, miss);
  const victory = transition(ready, { type: 'exploit' }, miss);
  if (victory.kind !== 'victory') throw Error('Expected Exploit victory');
  expect(victory.checkpoint).toMatchObject({ currentResources: 4, hp: 2, progression: { xp: 1 } });
  expect(transition(stacked, { type: 'run' }, miss)).toMatchObject({
    kind: 'exploring',
    checkpoint: { currentResources: 2, hp: 2 },
  });
  const higher = { ...checkpoint, wave: 2, waveRules: 'legacy-slime' as const };
  const highBattle = transition({ kind: 'exploring', checkpoint: higher }, right, miss);
  const woundedSlime = transition(transition(highBattle, { type: 'melee' }, miss), { type: 'exploit' }, miss);
  expect(transition(woundedSlime, { type: 'run' }, miss)).toMatchObject({
    kind: 'exploring',
    checkpoint: { currentResources: 3, hp: 2 },
  });
  let raw = JSON.stringify(
    currentRosterFixture({ version: 26, slots: [{ id: id(0), revision: 1, status: 'active', checkpoint }] }),
  );
  let blocked = true;
  const store = new RosterStore({
    storage: {
      getItem: () => raw,
      setItem: (_key, value) => {
        if (blocked) throw Error('quota');
        raw = value;
      },
    },
    locks,
    key: current,
  });
  const update = {
    type: 'update',
    awards: [victory.award!],
    id: id(0),
    expectedRevision: 1,
    status: 'active',
    checkpoint: victory.checkpoint,
  } as const;
  expect((await store.transact(update)).kind).toBe('write-failed');
  expect(projectAdventure(parseRoster(raw)!.slots[0])!).toEqual(checkpoint);
  blocked = false;
  expect((await store.transact(update)).kind).toBe('saved');
  expect((await store.transact(update)).kind).toBe('stale');
  expect(adventureSnapshot(store.read().roster?.slots[0])).toMatchObject({
    revision: 2,
    checkpoint: victory.checkpoint,
  });
});
