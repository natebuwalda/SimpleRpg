import { localRoster } from './local-roster';
import { Progression } from '../src/game/progression';
import { currentRosterFixture } from './fixtures';
import { projectAdventure } from '../src/game/roster';
import { expect, test } from 'vitest';
import { Battle, createBattle } from '../src/game/battle';
import type { MonsterId } from '../src/game/monsters';
import type { VictoryAward } from '../src/game/loot';
import { parseCheckpoint } from '../src/game/save';
import { transition } from '../src/game/session';
import type { Checkpoint } from '../src/game/types';
import { Wave } from '../src/game/waves';
import { makeCheckpoint } from './fixtures';
import { scriptedFaces } from './rolls';

const key = 'game.save.v29';
const id = '00000000-0000-4000-8000-000000000001';
const miss = () => 0;
const misses = (count: number): number[] => Array(count).fill(1);
const hits = (count: number): number[] => Array(count).fill(8);
const step = { type: 'move', direction: 'right' } as const;

function waveCheckpoint(wave: number, species: [MonsterId, MonsterId, MonsterId]): Checkpoint {
  const checkpoint = makeCheckpoint();
  return {
    ...checkpoint,
    wave,
    world: {
      ...checkpoint.world,
      encounters: checkpoint.world.encounters.map((placement, index) => ({
        ...placement,
        species: species[index],
      })),
    },
  };
}

function stored(checkpoint: Checkpoint) {
  return JSON.stringify(
    currentRosterFixture({ version: 26, slots: [{ id, revision: 1, status: 'active', checkpoint }] }),
  );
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
  const locks = {
    request<T>(_name: string, run: () => T | Promise<T>) {
      const task = queue.then(run);
      queue = task.then(
        () => undefined,
        () => undefined,
      );
      return task;
    },
  };
  return {
    store: localRoster({ storage, locks, key, newWaveRandom: miss }),
    block: (value: boolean) => {
      writesBlocked = value;
    },
  };
}

test('current saves reject unknown species, duplicates, illegal tiers, mismatched budgets, and invalid tiles', () => {
  const checkpoint = waveCheckpoint(7, ['pudding', 'slime', 'thug']);
  expect(parseCheckpoint(JSON.stringify(checkpoint))).toEqual(checkpoint);
  const placements = checkpoint.world.encounters;
  for (const bad of [
    { wave: 6 },
    { waveRules: 'legacy-slime' },
    { world: { ...checkpoint.world, encounters: placements.map((p) => ({ ...p, species: 'unknown' })) } },
    { world: { ...checkpoint.world, encounters: placements.map((p) => ({ ...p, species: 'slime' })) } },
    {
      world: {
        ...checkpoint.world,
        encounters: [{ ...placements[0], species: 'ooze' }, ...placements.slice(1)],
      },
    },
    {
      world: {
        ...checkpoint.world,
        encounters: [{ ...placements[0], position: { x: 0, y: 0 } }, ...placements.slice(1)],
      },
    },
    { initialWorld: { ...checkpoint.initialWorld, encounters: placements } },
  ])
    expect(parseCheckpoint(JSON.stringify({ ...checkpoint, ...bad }))).toBeNull();
});

test('a grouped retry sums newly defeated species and cannot exchange monsters', async () => {
  const checkpoint = waveCheckpoint(7, ['pudding', 'slime', 'thug']);
  const initial = stored(checkpoint);
  const values = new Map([[key, initial]]);
  const { store, block } = open(values);
  const cleared = {
    ...checkpoint,
    completedEncounterIds: ['slime-1', 'slime-2'] as Checkpoint['completedEncounterIds'],
  };
  const awards = cleared.completedEncounterIds.map((encounterId) => ({
    encounterId,
    loot: { gold: 1, gear: null },
  }));
  const update = { type: 'update', awards, id, expectedRevision: 1, status: 'active' } as const;
  const earned = { ...cleared, gold: '2', progression: new Progression(checkpoint.progression).awardXp(4) };
  expect(
    (
      await store.transact({
        ...update,
        checkpoint: { ...cleared, progression: new Progression(checkpoint.progression).awardXp(2) },
      })
    ).kind,
  ).toBe('invalid');
  const replaced = waveCheckpoint(7, ['raider', 'slime', 'thug']);
  expect((await store.transact({ ...update, checkpoint: { ...earned, world: replaced.world } })).kind).toBe(
    'invalid',
  );
  block(true);
  expect((await store.transact({ ...update, checkpoint: earned })).kind).toBe('write-failed');
  expect(values.get(key)).toBe(initial);
  block(false);
  expect((await store.transact({ ...update, checkpoint: earned })).kind).toBe('saved');
  expect((await store.transact({ ...update, checkpoint: earned })).kind).toBe('stale');
  expect(projectAdventure(store.read().roster!.slots[0])!.progression.xp).toBe(4);
});

test.each([
  [3, ['slime', 'thug', 'warg']],
  [7, ['pudding', 'slime', 'thug']],
] as const)(
  'successful Find after wave %i saves the new roster and retains equipment',
  async (wave, species) => {
    const checkpoint = waveCheckpoint(wave, [...species]);
    checkpoint.completedEncounterIds = checkpoint.world.encounters.map((placement) => placement.id);
    const initial = stored(checkpoint);
    const values = new Map([[key, initial]]);
    const { store, block } = open(values);
    const find = { type: 'findMoreMonsters', id, expectedRevision: 1 } as const;
    block(true);
    expect((await store.transact(find)).kind).toBe('write-failed');
    expect(values.get(key)).toBe(initial);
    block(false);
    const results = await Promise.all([store.transact(find), store.transact(find)]);
    expect(results.map((result) => result.kind)).toEqual(['saved', 'stale']);
    const next = projectAdventure(store.read().roster!.slots[0])!;
    expect(next).toMatchObject({
      wave: wave + 1,
      equipment: checkpoint.equipment,
      completedEncounterIds: [],
    });
    expect(new Set(next.world.encounters.map((placement) => placement.species)).size).toBe(
      next.world.encounters.length,
    );
  },
);

test.each([
  [7, ['pudding', 'slime', 'thug'], 5],
  [7, ['slime', 'ooze', 'enforcer'], 5],
  [14, ['pudding', 'cerberus', 'mantis'], 9],
] as const)('a full clear at wave %i with %j persists %i XP', async (wave, species, xp) => {
  let checkpoint = waveCheckpoint(wave, [...species]);
  checkpoint.progression = new Progression(checkpoint.progression).awardXp(1050);
  checkpoint.progression.investments.skills.melee = 20;
  const { store } = open(new Map([[key, stored(checkpoint)]]));
  let rewards = 0;
  const awards: VictoryAward[] = [];
  for (const { species, position } of checkpoint.world.encounters) {
    const stats = new Wave(wave).monsterStats(species, 'bestiary');
    const battle = transition(
      {
        kind: 'exploring',
        checkpoint: {
          ...checkpoint,
          position: { x: position.x - 1, y: position.y },
        },
      },
      step,
      scriptedFaces(...hits(6), ...misses(stats.initiative)),
    );
    const result = transition(
      battle,
      { type: 'melee' },
      scriptedFaces(...hits(25), ...misses(stats.defense)),
    );
    if (result.kind !== 'victory') throw Error(`Expected victory against ${species}`);
    rewards += result.xpAwarded;
    awards.push(result.award!);
    checkpoint = result.checkpoint;
  }
  expect(rewards).toBe(xp);
  expect(
    (await store.transact({ type: 'update', awards, id, expectedRevision: 1, status: 'active', checkpoint }))
      .kind,
  ).toBe('saved');
  expect(projectAdventure(store.read().roster!.slots[0])!).toMatchObject({
    completedEncounterIds: ['slime-1', 'slime-2', 'slime-3'],
    progression: { level: 21, xp },
  });
});

test('each enemy contributes its own attack, Defense, initiative, and Stealth detection pools', () => {
  const base = makeCheckpoint().character;
  const atEight = (species: MonsterId) => ({ species, stats: new Wave(8).monsterStats(species, 'bestiary') });
  const mantis = createBattle({ heroHp: 5, baseCharacter: base, enemy: atEight('mantis'), rng: miss });
  expect(mantis.turnOrder[0]).toMatchObject({ combatant: 'enemy', rawInitiative: 10 });
  const traded = new Battle(mantis).resolveTurn('melee', { rng: miss });
  expect(traded.lastTurn?.[0]).toMatchObject({
    attacker: 'enemy',
    roll: { attack: { original: misses(14) } },
  });
  expect(traded.lastTurn?.[1]).toMatchObject({
    attacker: 'hero',
    roll: { defense: { original: misses(7) } },
  });
  const wizard = createBattle({
    heroHp: 5,
    baseCharacter: { ...base, classId: 'wizard' },
    enemy: atEight('ghast'),
    rng: scriptedFaces(8, ...misses(13)),
  });
  expect(new Battle(wizard).pools.attack).toBe(4);
  expect(new Battle(wizard).resolveTurn('magic', { rng: miss }).lastTurn?.[0]).toMatchObject({
    attacker: 'hero',
    roll: { defense: { original: misses(13) } },
  });
  expect(
    new Battle(new Battle(wizard).resolveTurn('nuke', { rng: miss })).resolveTurn('magic', { rng: miss })
      .lastTurn?.[0],
  ).toMatchObject({
    kind: 'nuke',
    defense: { original: misses(13) },
  });
  const rogue = createBattle({
    heroHp: 5,
    baseCharacter: { ...base, classId: 'rogue' },
    enemy: atEight('cerberus'),
    rng: scriptedFaces(...misses(6), 8, 8, ...misses(12)),
  });
  const opening = new Battle(rogue).resolveTurn('openingPrepare', { rng: miss });
  expect(
    new Battle(opening).resolveTurn('run', { rng: scriptedFaces(8, 1, 1, ...misses(14)) }).lastTurn,
  ).toMatchObject([{ kind: 'stealth', detected: false, detection: { original: misses(14) } }]);
});

test('running returns to the prior tile and each Easy, Medium, or Hard victory pays its own threat', () => {
  for (const [wave, species, xp] of [
    [2, ['thug', 'slime', 'warg'], 1],
    [4, ['enforcer', 'thug', 'warg'], 2],
    [7, ['mantis', 'slime', 'thug'], 3],
  ] as const) {
    const checkpoint = waveCheckpoint(wave, [...species]);
    checkpoint.position = { x: 14, y: 15 };
    checkpoint.progression = new Progression(checkpoint.progression).awardXp(105);
    checkpoint.progression.investments.skills.melee = 6;
    const encounter = transition({ kind: 'exploring', checkpoint }, step, miss);
    const escaped = transition(encounter, { type: 'run' }, miss);
    expect(escaped).toEqual({ kind: 'exploring', checkpoint });
    const sameEncounter = transition(escaped, step, miss);
    expect(sameEncounter).toMatchObject({ kind: 'battle', battle: { enemy: { species: species[0] } } });
    let draw = 0;
    const enemyFirst = new Wave(wave).monsterStats(species[0], 'bestiary').initiative > 6;
    const enemyActionDice = enemyFirst ? new Wave(wave).monsterStats(species[0], 'bestiary').attack + 4 : 0;
    const victory = transition(sameEncounter, { type: 'melee' }, () => {
      const die = draw++;
      return die >= enemyActionDice && die < enemyActionDice + 11 ? 0.8 : 0;
    });
    expect(victory).toMatchObject({
      kind: 'victory',
      enemySpecies: species[0],
      xpAwarded: xp,
      checkpoint: { completedEncounterIds: ['slime-1'] },
    });
  }
});
