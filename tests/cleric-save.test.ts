import { RosterStore } from '../src/game/roster-store';
import { adventureSnapshot } from './fixtures';
import { currentRosterFixture } from './fixtures';
import { projectAdventure } from '../src/game/roster';
import { expect, test } from 'vitest';
import { parseCheckpoint, parseRoster } from '../src/game/save';
import { transition } from '../src/game/session';
import { createCheckpoint, restartCheckpoint } from '../src/game/world';
import { makeCheckpoint, makeWorld } from './fixtures';
import { scriptedFaces } from './rolls';

const id = '00000000-0000-4000-8000-000000000001';
const key = 'game.save.v29';
const cleric = { ...makeCheckpoint().character, classId: 'cleric' as const };
const locks = { request: async <T>(_name: string, run: () => Promise<T> | T) => run() };
const roster = (checkpoint = makeCheckpoint()) =>
  currentRosterFixture({ slots: [{ id, revision: 1, status: 'active', checkpoint }] });

test('New Game initializes odd and even resource capacity and Restart uses the effective midpoint', () => {
  const odd = createCheckpoint(makeWorld(), cleric);
  expect(odd.currentResources).toBe(5);
  const even = createCheckpoint(makeWorld(), {
    ...cleric,
    attributes: { prowess: 4, cunning: 2, resistance: 2 },
  });
  expect(even.currentResources).toBe(4);
  odd.currentResources = 1;
  odd.progression.level = 3;
  odd.equipment = { weapon: 'weapon:melee:cunning:3', armor: null };
  expect(restartCheckpoint(odd)).toMatchObject({ currentResources: 6, progression: odd.progression });
});

test('the current save validates Cleric resources against effective capacity', () => {
  const checkpoint = createCheckpoint(makeWorld(), cleric);
  for (const currentResources of [undefined, null, 10, -1, 1.5, '3']) {
    expect(parseCheckpoint(JSON.stringify({ ...checkpoint, currentResources }))).toBeNull();
  }
  checkpoint.progression.level = 2;
  checkpoint.progression.investments.attributes.resistance = 1;
  expect(parseCheckpoint(JSON.stringify({ ...checkpoint, currentResources: 6 }))).toBeNull();
  expect(parseCheckpoint(JSON.stringify({ ...makeCheckpoint(), currentResources: 1 }))).toBeNull();
});

test('spending advancement on a Skill preserves Resources', async () => {
  const checkpoint = createCheckpoint(makeWorld(), cleric);
  checkpoint.progression.level = 2;
  checkpoint.currentResources = 1;
  let raw = JSON.stringify(roster(checkpoint));
  const store = new RosterStore({
    storage: {
      getItem: () => raw,
      setItem: (_key, value) => {
        raw = value;
      },
    },
    locks,
    key,
  });
  const updated = await store.transact({
    type: 'spendPoint',
    id,
    expectedRevision: 1,
    rating: { group: 'skills', key: 'arcana' },
  });
  expect(adventureSnapshot(updated)).toMatchObject({
    kind: 'saved',
    slot: {
      checkpoint: {
        currentResources: 1,
        progression: { investments: { skills: { arcana: 1 } } },
      },
    },
  });
  expect(projectAdventure(store.read().roster!.slots[0])!.currentResources).toBe(1);
});

test('victory and escape keep battle Resources and a failed save can retry atomically', async () => {
  const checkpoint = {
    ...createCheckpoint(makeWorld(), cleric),
    currentResources: 1,
    hp: 2,
    position: { x: 14, y: 15 },
  };
  const battle = transition({ kind: 'exploring', checkpoint }, { type: 'move', direction: 'right' }, () => 0);
  const victory = transition(battle, { type: 'smite' }, scriptedFaces(10, 8, 8, 1, 1, 8));
  if (victory.kind !== 'victory') throw Error('Expected Smite victory');
  expect(victory.checkpoint).toMatchObject({ currentResources: 2, hp: 2, progression: { xp: 1 } });
  const healed = transition(
    battle,
    { type: 'heal' },
    scriptedFaces(8, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1),
  );
  expect(transition(healed, { type: 'run' }, () => 0)).toMatchObject({
    kind: 'exploring',
    checkpoint: { currentResources: 0, hp: 3 },
  });
  let raw = JSON.stringify(roster(checkpoint));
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
    key,
  });
  const update = {
    type: 'update',
    awards: [victory.award!],
    id,
    expectedRevision: 1,
    status: 'active',
    checkpoint: victory.checkpoint,
  } as const;
  expect((await store.transact(update)).kind).toBe('write-failed');
  expect(projectAdventure(parseRoster(raw)!.slots[0])!).toEqual(checkpoint);
  blocked = false;
  expect((await store.transact(update)).kind).toBe('saved');
  expect((await store.transact(update)).kind).toBe('stale');
  expect(projectAdventure(store.read().roster!.slots[0])!).toEqual(victory.checkpoint);
});
