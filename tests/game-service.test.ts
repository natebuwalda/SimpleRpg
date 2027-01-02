import { parseRoster } from '../src/game/save';
import { assert, expect, test, vi } from 'vitest';
import { LocalGameService } from '../src/application/local-game-service';
import type { GameService } from '../src/application/game-service';
import { RosterService } from '../src/application/roster-service';
import {
  SaveResultKind,
  type RosterChange,
  type RosterRepository,
  type RosterResult,
} from '../src/application/roster-repository';
import { screenViewModel } from '../src/presentation/game-view-model';
import { characterId, currentRosterFixture, makeCheckpoint, makeWorld } from './fixtures';

const id = characterId(0);
class MemoryRepository implements RosterRepository {
  private roster = currentRosterFixture({
    slots: [{ id, revision: 1, status: 'active', checkpoint: makeCheckpoint() }],
  });
  writable = true;

  read() {
    const raw = JSON.stringify(this.roster);
    return { status: 'ready' as const, raw, roster: parseRoster(raw)! };
  }

  async commit(change: RosterChange): Promise<RosterResult> {
    const observation = this.read();
    const result = change(observation);
    if (result.kind !== SaveResultKind.Saved) return result;
    if (!this.writable) return { kind: SaveResultKind.WriteFailed, observation };
    this.roster = structuredClone(result.roster);
    return result;
  }
}

function createGame(repository = new MemoryRepository(), random = () => 0): GameService {
  const store = new RosterService(repository, {
    newId: () => characterId(1),
    newWorld: makeWorld,
    newAdventureRandom: random,
  });
  return new LocalGameService({
    store,
    canMutate: true,
    allowEarlyBiome: false,
    random,
    lootRandom: random,
    newRunId: () => characterId(2),
  });
}

test('a session processes player commands in order and keeps events scoped to each response', async () => {
  const game = createGame();
  const entered = game.execute({ type: 'resumeSlot', id });
  const moved = game.execute({ type: 'move', direction: 'right' });
  const initial = await entered;
  const next = await moved;
  expect(initial.events.map((event) => event.type)).toEqual(['rosterObserved', 'adventureEntered']);
  expect(initial.snapshot.selected?.revision).toBe(1);
  expect(next.events).toEqual([]);
  expect(next.snapshot.selected?.revision).toBe(2);
  expect(next.snapshot.state).toMatchObject({ kind: 'exploring', checkpoint: { position: { x: 4, y: 3 } } });
  expect(game.refresh()).toBeNull();
});

test('a failed save allows retry without playing the move twice', async () => {
  const repository = new MemoryRepository();
  const game = createGame(repository);
  await game.execute({ type: 'resumeSlot', id });
  repository.writable = false;
  const failed = await game.execute({ type: 'move', direction: 'right' });
  expect(failed.events).toMatchObject([{ type: 'saveFailed' }]);
  expect(screenViewModel(failed.snapshot)).toMatchObject({
    kind: 'game',
    game: { canRetrySave: true, unsavedProgress: true },
  });
  expect(repository.read().roster.slots[0].revision).toBe(1);
  repository.writable = true;
  const retried = await game.execute({ type: 'retrySave' });
  expect(screenViewModel(retried.snapshot)).toMatchObject({
    kind: 'game',
    game: { canRetrySave: false, unsavedProgress: false },
  });
  expect(repository.read().roster.slots[0]).toMatchObject({
    revision: 2,
    adventure: { checkpoint: { position: { x: 4, y: 3 } } },
  });
});

test('two sessions cannot overwrite the same revision', async () => {
  const repository = new MemoryRepository();
  const first = createGame(repository),
    second = createGame(repository);
  await first.execute({ type: 'resumeSlot', id });
  await second.execute({ type: 'resumeSlot', id });
  await first.execute({ type: 'move', direction: 'right' });
  const conflict = await second.execute({ type: 'move', direction: 'down' });
  expect(screenViewModel(conflict.snapshot)).toMatchObject({
    kind: 'game',
    game: { canSave: false, canRetrySave: false },
  });
  expect(repository.read().roster.slots[0].adventure?.checkpoint.position).toEqual({ x: 4, y: 3 });
});

test('creation returns the refreshed roster before requesting selection of the new character', async () => {
  const game = createGame();
  const result = await game.execute({ type: 'saveCharacter', character: makeCheckpoint().character });
  expect(result.events).toMatchObject([
    { type: 'rosterObserved', roster: { roster: { slots: [{ id }, { id: characterId(1) }] } } },
    { type: 'characterCreated', id: characterId(1) },
  ]);
  expect(result.snapshot.state.kind).toBe('title');
});

test('an unfinished battle leaves the last safe checkpoint available to a new session', async () => {
  const repository = new MemoryRepository();
  const game = createGame(repository);
  await game.execute({ type: 'resumeSlot', id });
  for (let step = 0; step < 5; step++) await game.execute({ type: 'move', direction: 'down' });
  for (let step = 0; step < 4; step++) await game.execute({ type: 'move', direction: 'right' });
  const before = repository.read();
  const battle = await game.execute({ type: 'move', direction: 'right' });
  expect(battle.snapshot.state.kind).toBe('battle');
  expect(repository.read()).toEqual(before);
  const resumed = await createGame(repository).execute({ type: 'resumeSlot', id });
  expect(resumed.snapshot.state).toMatchObject({
    kind: 'exploring',
    checkpoint: { position: { x: 7, y: 8 } },
  });
});

async function advanceOtherSession(repository: MemoryRepository) {
  const other = createGame(repository);
  const before = await other.execute({ type: 'resumeSlot', id });
  const moved = await other.execute({ type: 'move', direction: 'right' });
  expect(moved.snapshot.selected?.revision).toBe(before.snapshot.selected!.revision + 1);
}

const preview = { type: 'expedition', command: 'preview', difficulty: 'easy' } as const;

test('a stale roster command does not block exploration on a fresh selection', async () => {
  const repository = new MemoryRepository();
  const game = createGame(repository);
  await game.execute({ type: 'saveCharacter', character: makeCheckpoint().character });
  await advanceOtherSession(repository);
  const conflict = await game.execute({ type: 'deleteSlot', id, revision: 1 });
  expect(conflict.snapshot.saveNotice).toMatchObject({ reason: SaveResultKind.Stale });
  await game.execute({ type: 'exploreSlot', id: characterId(1) });
  const offer = await game.execute(preview);
  expect(screenViewModel(offer.snapshot)).toMatchObject({
    kind: 'expedition',
    panel: { screen: 'preview', canChange: true },
  });
});

test('a conflicting expedition retry stops offering retry and allows reloading', async () => {
  const repository = new MemoryRepository();
  const game = createGame(repository);
  await game.execute({ type: 'exploreSlot', id });
  repository.writable = false;
  const pending = await game.execute(preview);
  expect(screenViewModel(pending.snapshot)).toMatchObject({ panel: { retry: true } });
  repository.writable = true;
  await advanceOtherSession(repository);
  const conflict = await game.execute({ type: 'retrySave' });
  expect(conflict.snapshot.saveNotice.kind).toBe('expeditionChanged');
  expect(screenViewModel(conflict.snapshot)).toMatchObject({ panel: { retry: false, canChange: false } });
  await game.execute({ type: 'returnToRoster' });
  await game.execute({ type: 'exploreSlot', id });
  expect((await game.execute(preview)).snapshot.expeditionScreen).toBe('preview');
});

test('a rejected move save keeps progress until explicitly discarded', async () => {
  const repository = new MemoryRepository();
  const game = createGame(repository);
  await game.execute({ type: 'resumeSlot', id });
  vi.spyOn(repository, 'commit').mockRejectedValueOnce(new Error('save interrupted'));
  const moved = await game.execute({ type: 'move', direction: 'right' });
  expect(screenViewModel(moved.snapshot)).toMatchObject({
    game: { unsavedProgress: true, canRetrySave: true },
  });
  const leaving = await game.execute({ type: 'returnToRoster' });
  expect(leaving.events).toContainEqual({ type: 'discardRequested' });
  expect(leaving.snapshot.state).toMatchObject({ checkpoint: { position: { x: 4, y: 3 } } });
  await game.execute({ type: 'discardProgress' });
  const resumed = await game.execute({ type: 'resumeSlot', id });
  expect(resumed.snapshot.state).toMatchObject({ checkpoint: { position: { x: 3, y: 3 } } });
});

test.each(['before', 'after'] as const)(
  'a rejection %s committing a victory grants rewards exactly once',
  async (timing) => {
    const repository = new MemoryRepository();
    const random = vi.fn(() => 0);
    const game = createGame(repository, random);
    await game.execute({ type: 'resumeSlot', id });
    for (let step = 0; step < 5; step++) await game.execute({ type: 'move', direction: 'down' });
    for (let step = 0; step < 5; step++) await game.execute({ type: 'move', direction: 'right' });
    const before = repository.read().roster.slots[0];
    assert.isDefined(before);
    const commit = repository.commit.bind(repository);
    vi.spyOn(repository, 'commit').mockImplementationOnce(async (change) => {
      if (timing === 'after') await commit(change);
      throw new Error('save interrupted');
    });
    for (let die = 0; die < 5; die++) random.mockReturnValueOnce(0.99);
    const won = await game.execute({ type: 'melee' });
    expect(won.snapshot.state).toMatchObject({
      kind: 'victory',
      checkpoint: { gold: '1', progression: { xp: 1 } },
    });
    if (timing === 'before') expect(repository.read().roster.slots[0]).toEqual(before);
    expect(screenViewModel(won.snapshot)).toMatchObject({ game: { canRetrySave: true } });
    const retried = await game.execute({ type: 'retrySave' });
    expect(retried.snapshot.canSave).toBe(timing === 'before');
    expect(screenViewModel(retried.snapshot)).toMatchObject({ game: { canRetrySave: false } });
    await game.execute({ type: 'retrySave' });
    expect(repository.read().roster.slots[0]).toMatchObject({
      revision: before.revision + 1,
      shared: { gold: '1', progression: { xp: 1 } },
      adventure: { checkpoint: { completedEncounterIds: ['slime-2'] } },
    });
  },
);

test('a rejected expedition preview can retry without rerolling its seed', async () => {
  const repository = new MemoryRepository();
  const random = vi.fn(() => 0.5);
  const game = createGame(repository, random);
  await game.execute({ type: 'exploreSlot', id });
  vi.spyOn(repository, 'commit').mockRejectedValueOnce(new Error('save interrupted'));
  const pending = await game.execute(preview);
  expect(screenViewModel(pending.snapshot)).toMatchObject({ panel: { retry: true, canChange: false } });
  const retry = await game.execute({ type: 'retrySave' });
  expect(screenViewModel(retry.snapshot)).toMatchObject({
    panel: { screen: 'preview', retry: false, canChange: true },
  });
  expect(random).toHaveBeenCalledTimes(1);
});

test('a failed command outside storage does not trigger save recovery or block the queue', async () => {
  const random = vi
    .fn(() => 0)
    .mockImplementationOnce(() => {
      throw new Error('seed failed');
    });
  const game = createGame(new MemoryRepository(), random);
  await game.execute({ type: 'exploreSlot', id });
  await expect(game.execute(preview)).rejects.toThrow('seed failed');
  expect(game.snapshot()).toMatchObject({ pendingExpedition: false, saveNotice: { kind: 'none' } });
  expect((await game.execute(preview)).snapshot.expeditionScreen).toBe('preview');
});
