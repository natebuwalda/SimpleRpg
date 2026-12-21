import { parseRoster } from '../src/game/save';
import { expect, test } from 'vitest';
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

function createGame(repository = new MemoryRepository()): GameService {
  const random = () => 0;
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
