import { expect, test } from 'vitest';
import { createBattle, getBattlePools, resolveTurn } from '../src/game/battle';
import type { MonsterId } from '../src/game/monsters';
import { awardXp } from '../src/game/progression';
import { createRosterStore } from '../src/game/roster-store';
import { parseCheckpoint } from '../src/game/save';
import { transition } from '../src/game/session';
import type { Checkpoint } from '../src/game/types';
import { monsterStats } from '../src/game/waves';
import { makeCheckpoint, toLegacyCheckpoint } from './fixtures';
import { scriptedFaces } from './rolls';

const key = 'game.save.v15';
const oldKey = 'game.save.v14';
const id = '00000000-0000-4000-8000-000000000001';
const miss = () => 0;
const misses = (count: number): number[] => Array(count).fill(1);
const hits = (count: number): number[] => Array(count).fill(8);
const step = { type: 'move', direction: 'right' } as const;

function waveCheckpoint(wave: number, species: [MonsterId, MonsterId, MonsterId]): Checkpoint {
  const checkpoint = makeCheckpoint();
  const unlockedTier = wave >= 8 ? 3 : wave >= 4 ? 2 : 1;
  return { ...checkpoint, wave, equipment: { ...checkpoint.equipment, unlockedTier }, world: {
    ...checkpoint.world, encounters: checkpoint.world.encounters.map((placement, index) => ({ ...placement, species: species[index] })),
  } };
}

function stored(checkpoint: Checkpoint) {
  return JSON.stringify({ version: 15, slots: [{ id, revision: 1, status: 'active', checkpoint }] });
}

function open(values: Map<string, string>) {
  let writesBlocked = false;
  let queue = Promise.resolve();
  const storage = {
    getItem: (name: string) => values.get(name) ?? null,
    setItem(name: string, raw: string) {
      if (writesBlocked) throw Error('quota');
      values.set(name, raw);
    },
  };
  const locks = { request<T>(_name: string, run: () => T | Promise<T>) {
    const task = queue.then(run);
    queue = task.then(() => undefined, () => undefined);
    return task;
  } };
  return {
    store: createRosterStore(storage, locks, key, { newWaveRandom: miss }),
    block: (value: boolean) => { writesBlocked = value; },
  };
}

test('a saved legacy wave retains its encounters and rewards until the next Find', async () => {
  const starting = makeCheckpoint();
  const legacy = { ...toLegacyCheckpoint(starting, 13),
    slimeLevel: 8, equipment: { unlockedTier: 3, weapon: 't3-weapon-1', armor: null },
    completedEncounterIds: ['slime-1', 'slime-3'], position: { x: 7, y: 8 },
    progression: { ...awardXp(starting.progression, 105), investments: {
      ...starting.progression.investments, skills: { ...starting.progression.investments.skills, combat: 6 },
    } },
  };
  const raw = JSON.stringify({ version: 14, slots: [{ id, revision: 3, status: 'active', checkpoint: legacy }] });
  const values = new Map([[oldKey, raw]]);
  const { store } = open(values);
  expect(store.read()).toMatchObject({ status: 'ready', legacy: 14 });
  expect((await store.transact({ type: 'upgrade' })).kind).toBe('saved');
  const checkpoint = store.read().roster!.slots[0].checkpoint;
  expect(checkpoint).toMatchObject({ wave: 8, waveRules: 'legacy-slime', completedEncounterIds: ['slime-1','slime-3'],
    position: { x: 7, y: 8 }, equipment: legacy.equipment,
    world: { encounters: starting.world.encounters }, initialEncounters: starting.initialEncounters,
  });
  const battle = transition({ kind: 'exploring', checkpoint }, step, miss);
  expect(battle).toMatchObject({ kind: 'battle', battle: { enemy: { species: 'slime', stats: { defense: 10, xp: 8 } } } });
  const victory = transition(battle, { type: 'melee' }, scriptedFaces(...misses(20), ...hits(13), ...misses(10)));
  if (victory.kind !== 'victory') throw Error('Expected victory');
  expect(victory.xpAwarded).toBe(8);
  expect((await store.transact({ type: 'update', id, expectedRevision: 3, checkpoint: victory.checkpoint, status: 'active' })).kind).toBe('saved');
  expect((await store.transact({ type: 'findMoreMonsters', id, expectedRevision: 4 })).kind).toBe('saved');
  const next = store.read().roster!.slots[0].checkpoint;
  expect(next).toMatchObject({ wave: 9, waveRules: 'bestiary', equipment: legacy.equipment, completedEncounterIds: [] });
  expect(new Set(next.world.encounters.map(placement => placement.species)).size).toBe(3);
  expect(next.world.encounters.reduce((xp, placement) => xp + monsterStats(placement.species, 9, 'bestiary').xp, 0)).toBe(6);
  expect((await store.transact({ type: 'restart', id, expectedRevision: 5 })).kind).toBe('saved');
  expect(store.read().roster!.slots[0].checkpoint).toMatchObject({ wave: 1, waveRules: 'bestiary',
    world: { encounters: checkpoint.initialEncounters }, equipment: legacy.equipment, progression: victory.checkpoint.progression });
  expect(values.get(oldKey)).toBe(raw);
});

test('current saves reject unknown species, duplicates, illegal tiers, mismatched budgets, and invalid tiles', () => {
  const checkpoint = waveCheckpoint(7, ['pudding', 'slime', 'thug']);
  expect(parseCheckpoint(JSON.stringify(checkpoint))).toEqual(checkpoint);
  const placements = checkpoint.world.encounters;
  for (const bad of [
    { wave: 6 },
    { waveRules: 'legacy-slime' },
    { world: { ...checkpoint.world, encounters: placements.map(p => ({ ...p, species: 'unknown' })) } },
    { world: { ...checkpoint.world, encounters: placements.map(p => ({ ...p, species: 'slime' })) } },
    { world: { ...checkpoint.world, encounters: [{ ...placements[0], species: 'ooze' }, ...placements.slice(1)] } },
    { world: { ...checkpoint.world, encounters: [{ ...placements[0], position: { x: 0, y: 0 } }, ...placements.slice(1)] } },
    { initialEncounters: placements },
  ]) expect(parseCheckpoint(JSON.stringify({ ...checkpoint, ...bad }))).toBeNull();
});

test('a grouped retry sums newly defeated species and cannot exchange monsters', async () => {
  const checkpoint = waveCheckpoint(7, ['pudding', 'slime', 'thug']);
  const initial = stored(checkpoint);
  const values = new Map([[key, initial]]);
  const { store, block } = open(values);
  const cleared = { ...checkpoint, completedEncounterIds: ['slime-1','slime-2'] as Checkpoint['completedEncounterIds'] };
  const update = { type: 'update', id, expectedRevision: 1, status: 'active' } as const;
  const earned = { ...cleared, progression: awardXp(checkpoint.progression, 4) };
  expect((await store.transact({ ...update, checkpoint: { ...cleared, progression: awardXp(checkpoint.progression, 2) } })).kind).toBe('invalid');
  const replaced = waveCheckpoint(7, ['raider', 'slime', 'thug']);
  expect((await store.transact({ ...update, checkpoint: { ...earned, world: replaced.world } })).kind).toBe('invalid');
  block(true);
  expect((await store.transact({ ...update, checkpoint: earned })).kind).toBe('write-failed');
  expect(values.get(key)).toBe(initial);
  block(false);
  expect((await store.transact({ ...update, checkpoint: earned })).kind).toBe('saved');
  expect((await store.transact({ ...update, checkpoint: earned })).kind).toBe('stale');
  expect(store.read().roster?.slots[0].checkpoint.progression.xp).toBe(4);
});

test.each([[3, ['slime','thug','warg'], 2], [7, ['pudding','slime','thug'], 3]] as const)(
  'successful Find after wave %i saves the roster and tier together', async (wave, species, unlockedTier) => {
    const checkpoint = waveCheckpoint(wave, [...species]);
    checkpoint.completedEncounterIds = checkpoint.world.encounters.map(placement => placement.id);
    const initial = stored(checkpoint);
    const values = new Map([[key, initial]]);
    const { store, block } = open(values);
    const find = { type: 'findMoreMonsters', id, expectedRevision: 1 } as const;
    block(true);
    expect((await store.transact(find)).kind).toBe('write-failed');
    expect(values.get(key)).toBe(initial);
    block(false);
    const results = await Promise.all([store.transact(find),store.transact(find)]);
    expect(results.map(result => result.kind)).toEqual(['saved','stale']);
    const next = store.read().roster!.slots[0].checkpoint;
    expect(next).toMatchObject({ wave: wave + 1, equipment: { unlockedTier }, completedEncounterIds: [] });
    expect(new Set(next.world.encounters.map(placement => placement.species)).size).toBe(3);
  },
);

test.each([
  [7, ['pudding', 'slime', 'thug'], 5],
  [7, ['slime', 'ooze', 'enforcer'], 5],
  [14, ['pudding', 'cerberus', 'mantis'], 9],
] as const)('a full clear at wave %i with %j persists %i XP', async (wave, species, xp) => {
  let checkpoint = waveCheckpoint(wave, [...species]);
  checkpoint.progression = awardXp(checkpoint.progression, 1050);
  checkpoint.progression.investments.skills.combat = 20;
  const { store } = open(new Map([[key, stored(checkpoint)]]));
  let rewards = 0;
  for (const { species, position } of checkpoint.world.encounters) {
    const stats = monsterStats(species, wave, 'bestiary');
    const battle = transition({ kind: 'exploring', checkpoint: {
      ...checkpoint, position: { x: position.x - 1, y: position.y },
    } }, step, scriptedFaces(...hits(6), ...misses(stats.initiative)));
    const result = transition(battle, { type: 'melee' }, scriptedFaces(...hits(25), ...misses(stats.defense)));
    if (result.kind !== 'victory') throw Error(`Expected victory against ${species}`);
    rewards += result.xpAwarded;
    checkpoint = result.checkpoint;
  }
  expect(rewards).toBe(xp);
  expect((await store.transact({ type: 'update', id, expectedRevision: 1, status: 'active', checkpoint })).kind).toBe('saved');
  expect(store.read().roster?.slots[0].checkpoint).toMatchObject({
    completedEncounterIds: ['slime-1', 'slime-2', 'slime-3'],
    progression: { level: 21, xp },
  });
});

test('each enemy contributes its own attack, Defense, initiative, and Stealth detection pools', () => {
  const base = makeCheckpoint().character;
  const atEight = (species: MonsterId) => ({ species, stats: monsterStats(species, 8, 'bestiary') });
  const mantis = createBattle(5, base, atEight('mantis'), miss);
  expect(mantis.turnOrder[0]).toMatchObject({ combatant: 'enemy', rawInitiative: 10 });
  const traded = resolveTurn(mantis, 'melee', miss);
  expect(traded.lastTurn?.[0]).toMatchObject({ attacker: 'enemy', roll: { attack: { original: misses(14) } } });
  expect(traded.lastTurn?.[1]).toMatchObject({ attacker: 'hero', roll: { defense: { original: misses(7) } } });
  const wizard = createBattle(5, { ...base, classId: 'wizard' }, atEight('ghast'), scriptedFaces(8, ...misses(13)));
  expect(getBattlePools(wizard).attack).toBe(4);
  expect(resolveTurn(wizard, 'magic', miss).lastTurn?.[0]).toMatchObject({ attacker: 'hero', roll: { defense: { original: misses(13) } } });
  expect(resolveTurn(wizard, 'nuke', miss).lastTurn?.[0]).toMatchObject({ kind: 'nuke', defense: { original: misses(13) } });
  const rogue = createBattle(5, { ...base, classId: 'rogue' }, atEight('cerberus'), scriptedFaces(...misses(6), 8, 8, ...misses(12)));
  const opening = resolveTurn(rogue, 'openingPrepare', miss);
  expect(resolveTurn(opening, 'run', scriptedFaces(8,1,1,...misses(14))).lastTurn)
    .toMatchObject([{ kind: 'stealth', detected: false, detection: { original: misses(14) } }]);
});

test('running returns to the prior tile and each Easy, Medium, or Hard victory pays its own threat', () => {
  for (const [wave, species, xp] of [
    [2, ['thug','slime','warg'], 1], [4, ['enforcer','thug','warg'], 2], [7, ['mantis','slime','thug'], 3],
  ] as const) {
    const checkpoint = waveCheckpoint(wave, [...species]);
    checkpoint.position = { x: 14, y: 15 };
    checkpoint.progression = awardXp(checkpoint.progression, 105);
    checkpoint.progression.investments.skills.combat = 6;
    const encounter = transition({ kind: 'exploring', checkpoint }, step, miss);
    const escaped = transition(encounter, { type: 'run' }, miss);
    expect(escaped).toEqual({ kind: 'exploring', checkpoint });
    const sameEncounter = transition(escaped, step, miss);
    expect(sameEncounter).toMatchObject({ kind: 'battle', battle: { enemy: { species: species[0] } } });
    let draw = 0;
    const enemyFirst = monsterStats(species[0], wave, 'bestiary').initiative > 6;
    const enemyActionDice = enemyFirst ? monsterStats(species[0], wave, 'bestiary').attack + 10 : 0;
    const victory = transition(sameEncounter, { type: 'melee' }, () => {
      const die = draw++;
      return die >= enemyActionDice && die < enemyActionDice + 11 ? .8 : 0;
    });
    expect(victory).toMatchObject({ kind: 'victory', enemySpecies: species[0], xpAwarded: xp,
      checkpoint: { completedEncounterIds: ['slime-1'] } });
  }
});
