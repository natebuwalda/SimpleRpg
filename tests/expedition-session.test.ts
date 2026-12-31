import { changeExpedition } from '../src/game/expedition-transactions';
import { expect, test } from 'vitest';
import { Character, createStarterCharacter } from '../src/game/character';
import { Expedition, createOffer } from '../src/game/expedition';
import { createEncounterMap } from '../src/game/expedition-maps';
import {
  createExpeditionRun,
  enterExpeditionMap,
  projectExpeditionMap,
  transitionExpeditionMap,
} from '../src/game/expedition-session';
import { baseGearTier, equippedCharacter } from '../src/game/gear';
import { createSharedCharacter } from '../src/game/roster';
import { isReachableLayout } from '../src/game/terrain';
import type { GameState } from '../src/game/types';
import { Wave, MAX_WAVE } from '../src/game/waves';

const zero = () => 0;
const success = () => 0.75;
const base = createStarterCharacter();
const offer = createOffer(base, success);
const shared = { ...createSharedCharacter(base), equipment: { weapon: null, armor: null } };

function open(runId = 'run') {
  const run = createExpeditionRun(runId, offer, shared);
  const rolls = [...Array(6).fill(0), ...Array(6).fill(0.75), ...Array(3).fill(0)];
  const route = new Expedition(run.route).scout(base, () => rolls.shift() ?? 0)!.state;
  const opened = enterExpeditionMap({ ...run, route }, 0, zero)!;
  const play: GameState = { kind: 'exploring', checkpoint: projectExpeditionMap(opened, shared)! };
  return { run: opened, play };
}

test('both authored Forest layouts have unique reachable monsters at low and high Waves', () => {
  for (const node of offer.nodes) {
    for (const effectiveWave of [2, 5, 13, MAX_WAVE]) {
      const world = createEncounterMap(
        { ...node, effectiveWave, health: node.maximumHealth, status: 'required' },
        zero,
      );
      expect(world.tileset).toBe('forest');
      expect(world).not.toHaveProperty('features');
      expect(world).not.toHaveProperty('bossRoom');
      expect(
        isReachableLayout(
          world,
          world.encounters.map((monster) => monster.position),
        ),
      ).toBe(true);
      expect(new Set(world.encounters.map((monster) => JSON.stringify(monster.position))).size).toBe(
        world.encounters.length,
      );
      expect(
        world.encounters.every((monster) => JSON.stringify(monster.position) !== JSON.stringify(world.spawn)),
      ).toBe(true);
      expect(new Wave(effectiveWave).isValidRarityRoster(world.encounters)).toBe(true);
    }
  }
  const [moss, briar] = offer.nodes.map((node) =>
    createEncounterMap({ ...node, health: node.maximumHealth, status: 'required' }, zero),
  );
  expect(moss.tiles).not.toEqual(briar.tiles);
});

test('a new expedition starts at full Health with each class’s starting Resources', () => {
  for (const classId of ['warrior', 'wizard', 'rogue', 'cleric'] as const) {
    const leader = createSharedCharacter({ ...base, classId });
    const { maxHp, resourceCapacity } = new Character(equippedCharacter(leader)).stats;
    const starting = {
      warrior: 0,
      wizard: resourceCapacity,
      rogue: 0,
      cleric: Math.ceil(resourceCapacity / 2),
    };
    expect(createExpeditionRun('fresh', offer, leader).vitals).toMatchObject({
      hp: maxHp,
      currentResources: starting[classId],
      activeElixir: null,
    });
  }
});

test('walking into a monster and running returns to the authored map without rerolling it', () => {
  const { run, play } = open();
  const attempt = transitionExpeditionMap(
    run,
    shared,
    play,
    { type: 'move', direction: 'right' },
    zero,
    zero,
  )!;
  expect(attempt.play.kind).toBe('battle');
  expect(attempt.run).toBe(run);
  expect(attempt.shared).toBe(shared);
  const escaped = transitionExpeditionMap(
    attempt.run,
    attempt.shared,
    attempt.play,
    { type: 'run' },
    zero,
    zero,
  )!;
  expect(escaped.play.kind).toBe('exploring');
  expect(escaped.run.route).toMatchObject({ phase: 'map', mapNode: 0 });
  expect(escaped.settlement).toMatchObject({
    runId: 'run',
    nodeId: 'moss-hollow',
    outcome: { result: 'escaped' },
  });
  expect(projectExpeditionMap(escaped.run, escaped.shared)).toMatchObject({
    position: { x: 3, y: 3 },
    completedEncounterIds: [],
    world: projectExpeditionMap(run, shared)!.world,
  });
});

test('a monster grants its own normal rewards while the map is still pending', () => {
  const { run, play } = open();
  const occupant = projectExpeditionMap(run, shared)!.world.encounters[0];
  const started = transitionExpeditionMap(
    run,
    shared,
    play,
    { type: 'move', direction: 'right' },
    zero,
    zero,
  )!;
  if (started.play.kind !== 'battle') throw new Error('Expected a battle');
  const weakened: GameState = {
    ...started.play,
    battle: { ...started.play.battle, enemyHp: 1, heroPending: true },
  };
  const attack = Array(started.play.battle.heroPools.attack).fill(0.75);
  const outcome = transitionExpeditionMap(
    run,
    shared,
    weakened,
    { type: 'melee' },
    () => attack.shift() ?? 0,
    zero,
  )!;
  expect(outcome.play.kind).toBe('victory');
  expect(outcome.run.route.phase).toBe('map');
  expect(outcome.shared.gold).toBe('1');
  expect(outcome.settlement).toMatchObject({
    runId: 'run',
    nodeId: 'moss-hollow',
    outcome: { encounterId: occupant.id, result: 'victory' },
    award: { encounterId: occupant.id, loot: { gold: 1 } },
    clearedMap: false,
  });
  expect(projectExpeditionMap(outcome.run, outcome.shared)!.completedEncounterIds).toEqual([occupant.id]);
  expect(shared.gold).toBe('0');
});

test('a fight settles the local Resources and item effects without putting them in shared state', () => {
  const { run, play } = open();
  const attempt = transitionExpeditionMap(
    run,
    shared,
    play,
    { type: 'move', direction: 'right' },
    zero,
    zero,
  )!;
  if (attempt.play.kind !== 'battle') throw new Error('Expected a battle');
  const battle = {
    ...attempt.play.battle,
    heroHp: 2,
    heroPending: true,
    classAction: { ...attempt.play.battle.classAction, currentResources: 2 },
  };
  const item = transitionExpeditionMap(
    run,
    shared,
    { ...attempt.play, battle },
    { type: 'useItem', item: 'health-potion:common:1' },
    zero,
    zero,
  )!;
  expect(item.run).toBe(run);
  expect(item.shared).toBe(shared);
  const escaped = transitionExpeditionMap(run, shared, item.play, { type: 'run' }, zero, zero)!;
  expect(escaped.run.vitals).toMatchObject({ currentResources: 2, hp: 4 });
  expect(escaped.shared.consumables['health-potion:common:1']).toBe(1);
  expect(escaped.shared).not.toHaveProperty('hp');
  expect(escaped.shared).not.toHaveProperty('activeElixir');
  expect(shared.consumables['health-potion:common:1']).toBe(2);
});

test('clearing the last monster on a revisited map resumes the same route node', () => {
  const { run } = open();
  const { route } = run;
  const progressed: typeof run = {
    ...run,
    route: {
      ...route,
      cursor: 1,
      nodes: route.nodes.map((node, index) => ({ ...node, status: index === 0 ? 'bypassed' : 'scouting' })),
    },
    maps: {
      ...run.maps,
      'moss-hollow': {
        ...run.maps['moss-hollow']!,
        completedEncounterIds: run.maps['moss-hollow']!.world.encounters.slice(1).map(
          (monster) => monster.id,
        ),
      },
    },
  };
  const play: GameState = { kind: 'exploring', checkpoint: projectExpeditionMap(progressed, shared)! };
  const started = transitionExpeditionMap(
    progressed,
    shared,
    play,
    { type: 'move', direction: 'right' },
    zero,
    zero,
  )!;
  if (started.play.kind !== 'battle') throw new Error('Expected a battle');
  const weakened: GameState = {
    ...started.play,
    battle: { ...started.play.battle, enemyHp: 1, heroPending: true },
  };
  const attack = Array(started.play.battle.heroPools.attack).fill(0.75);
  const cleared = transitionExpeditionMap(
    progressed,
    shared,
    weakened,
    { type: 'melee' },
    () => attack.shift() ?? 0,
    zero,
  )!;
  expect(cleared.run.route).toMatchObject({
    phase: 'route',
    cursor: 1,
    mapNode: null,
    nodes: [{ status: 'cleared' }, { status: 'scouting' }],
  });
  expect(cleared.settlement?.clearedMap).toBe(true);
  expect(cleared.run.vitals.hp).toBe(progressed.vitals.hp);
});

test('a Wizard carries prepared and free Mana into the next expedition fight', () => {
  const { run } = open('00000000-0000-4000-8000-000000000003');
  const wizard = { ...shared, character: { ...base, classId: 'wizard' as const } };
  const spent = { ...run, vitals: { ...run.vitals, currentResources: 2 } };
  const play: GameState = { kind: 'exploring', checkpoint: projectExpeditionMap(spent, wizard)! };
  const attempt = transitionExpeditionMap(
    spent,
    wizard,
    play,
    { type: 'move', direction: 'right' },
    zero,
    zero,
  )!;
  expect(attempt.play).toMatchObject({
    kind: 'battle',
    battle: { classAction: { kind: 'nuke', currentResources: 2, concentration: 1 } },
  });
  const studied = transitionExpeditionMap(
    spent,
    wizard,
    attempt.play,
    { type: 'study', amount: 1 },
    zero,
    zero,
  )!;
  const escaped = transitionExpeditionMap(spent, wizard, studied.play, { type: 'run' }, zero, zero)!;
  expect(escaped.run.vitals.currentResources).toBe(2);
  expect(escaped.run.vitals.preparations).toEqual({ shield: 1 });
  const save = {
    kind: 'run' as const,
    run: escaped.run,
    mapSeeds: {},
    pendingFight: null,
    lastScouting: null,
    rewards: [],
  };
  const prepare = {
    type: 'prepareMagic' as const,
    runId: spent.route.runId,
    slot: 'nuke' as const,
    amount: 1,
  };
  const prepared = changeExpedition(save, wizard, prepare)!.expedition!;
  expect(prepared.run.vitals).toMatchObject({ currentResources: 2, preparations: { shield: 1, nuke: 1 } });
  expect(changeExpedition(prepared, wizard, { ...prepare, slot: 'rest' })).toBeNull();
  const reloaded = JSON.parse(JSON.stringify(prepared.run));
  const again = transitionExpeditionMap(
    reloaded,
    wizard,
    { kind: 'exploring', checkpoint: projectExpeditionMap(reloaded, wizard)! },
    { type: 'move', direction: 'right' },
    zero,
    zero,
  )!;
  expect(again.play).toMatchObject({
    battle: { classAction: { currentResources: 0, slots: { shield: 1, nuke: 1 } } },
  });
  const released = changeExpedition(prepared, wizard, { ...prepare, slot: 'shield' })!.expedition!;
  expect(released.run.vitals).toMatchObject({ currentResources: 2, preparations: { nuke: 1 } });
  expect(released.run.vitals.preparations).not.toHaveProperty('shield');
});

test('all Swamp and Badlands layouts are reachable and deterministic through the Wave cap', () => {
  for (const difficulty of ['medium', 'hard'] as const) {
    const { nodes, biome } = createOffer(base, () => 0.89, difficulty);
    expect(nodes.length).toBe(difficulty === 'medium' ? 3 : 4);
    for (const node of nodes) {
      for (const effectiveWave of [2, MAX_WAVE]) {
        const candidate = { ...node, effectiveWave, status: 'required' as const, health: node.maximumHealth };
        const world = createEncounterMap(candidate, () => 0);
        expect(world.tileset).toBe(biome);
        expect(world).toEqual(createEncounterMap(candidate, () => 0));
        const positions = world.encounters.map((encounter) => encounter.position);
        expect(isReachableLayout(world, positions)).toBe(true);
        expect(new Set(positions.map((position) => JSON.stringify(position))).size).toBe(positions.length);
        expect(positions).not.toContainEqual(world.spawn);
        expect(new Wave(effectiveWave).isValidRarityRoster(world.encounters)).toBe(true);
      }
    }
  }
});

test('a Master Thief earns a single Mug bonus at the effective wave tier in an expedition', () => {
  const { run } = open('00000000-0000-4000-8000-000000000002');
  const leader = {
    ...shared,
    character: { ...base, classId: 'rogue' as const, specialization: 'masterThief' as const },
    progression: { ...shared.progression, level: 10 },
  };
  const checkpoint = projectExpeditionMap(run, leader)!;
  const start = transitionExpeditionMap(
    run,
    leader,
    { kind: 'exploring', checkpoint },
    { type: 'move', direction: 'right' },
    zero,
    zero,
  )!;
  if (start.play.kind !== 'battle' || start.play.battle.classAction.kind !== 'exploit')
    throw Error('Expected rogue');
  const { battle } = start.play;
  const attack = Array(battle.heroPools.attack).fill(0.75);
  const fight = {
    ...start.play,
    battle: { ...battle, enemyHp: 1, classAction: { ...battle.classAction, stacks: 3n } },
  };
  const won = transitionExpeditionMap(run, leader, fight, { type: 'mug' }, () => attack.shift() ?? 0, zero)!;
  const bonus = 3 * baseGearTier(checkpoint.wave);
  const id = `health-potion:common:${baseGearTier(checkpoint.wave)}` as const;
  expect(won.settlement?.award?.loot.mugItem).toBe(id);
  expect(won.shared.consumables[id]).toBe((checkpoint.consumables[id] ?? 0) + 1);
  expect(won.shared.gold).toBe(String(1 + bonus));
  expect(won.settlement?.award?.loot.mugGold).toBe(String(bonus));
  const action = {
    type: 'settle' as const,
    runId: run.route.runId,
    outcome: won.settlement!.outcome,
    loot: won.settlement!.award!.loot,
    hp: won.run.vitals.hp,
    currentResources: won.run.vitals.currentResources,
  };
  const saved = changeExpedition(
    {
      kind: 'run',
      run,
      mapSeeds: {},
      pendingFight: { encounterId: start.play.encounterId, direction: 'right', seed: 0 },
      lastScouting: null,
      rewards: [],
    },
    leader,
    action,
  );
  expect(saved?.shared).toEqual(won.shared);
  expect(changeExpedition(saved!.expedition, saved!.shared, action)).toBeNull();
});
test('Explore carries Spellsword stacks in local vitals and clears them on defeat', () => {
  const { run } = open();
  const leader = {
    ...shared,
    character: { ...base, specialization: 'spellsword' as const },
    equipment: { weapon: 'weapon:melee:prowess:1' as const, armor: null },
  };
  const charged = { ...run, vitals: { ...run.vitals, bankedMomentum: '3' } };
  const play: GameState = { kind: 'exploring', checkpoint: projectExpeditionMap(charged, leader)! };
  const attempt = transitionExpeditionMap(
    charged,
    leader,
    play,
    { type: 'move', direction: 'right' },
    zero,
    zero,
  )!;
  if (attempt.play.kind !== 'battle') throw new Error('Expected battle');
  const step = (input: Parameters<typeof transitionExpeditionMap>[2], type: 'flame' | 'melee' | 'run') =>
    transitionExpeditionMap(charged, leader, input, { type }, zero, zero)!;
  const flame = step(attempt.play, 'flame');
  const spent = step(flame.play, 'melee');
  const escaped = step(spent.play, 'run');
  expect(escaped.run.vitals.bankedMomentum).toBe('2');
  expect(escaped.settlement?.outcome.bankedMomentum).toBe('2');
  expect(escaped.shared).not.toHaveProperty('bankedMomentum');
  const lethal = {
    ...attempt.play,
    battle: { ...attempt.play.battle, heroHp: 1, heroPools: { attack: 0, defense: 0 } },
  };
  const defeat = transitionExpeditionMap(charged, leader, lethal, { type: 'melee' }, success, zero)!;
  expect(defeat.play.kind).toBe('defeat');
  expect(defeat.run.vitals.bankedMomentum).toBe('0');
});

test('Explore keeps injured servants and vacant places without charging twice', () => {
  const { run } = open();
  const leader = {
    ...shared,
    character: { ...base, classId: 'wizard' as const, specialization: 'necromancer' as const },
    equipment: { weapon: 'weapon:magic:cunning:4' as const, armor: null },
  };
  const saved = {
    ...run,
    vitals: {
      ...run.vitals,
      currentResources: 9,
      army: [{ kind: 'zombie' as const, capacity: 2, health: [1] }],
    },
  };
  const play: GameState = { kind: 'exploring', checkpoint: projectExpeditionMap(saved, leader)! };
  const enter = transitionExpeditionMap(
    saved,
    leader,
    play,
    { type: 'move', direction: 'right' },
    zero,
    zero,
  )!;
  if (enter.play.kind !== 'battle') throw Error();
  expect(enter.play.battle.classAction.currentResources).toBe(3);
  const raised = transitionExpeditionMap(
    saved,
    leader,
    enter.play,
    { type: 'raiseDead', slot: 'zombie' },
    zero,
    zero,
  )!;
  const escaped = transitionExpeditionMap(saved, leader, raised.play, { type: 'run' }, zero, zero)!;
  expect(escaped.run.vitals.currentResources).toBe(9);
  expect(escaped.run.vitals.army?.[0]?.health).toEqual([1, 2]);
  expect(escaped.settlement?.outcome.army).toEqual(escaped.run.vitals.army);
  expect(escaped.shared).not.toHaveProperty('army');
  const next = transitionExpeditionMap(
    escaped.run,
    leader,
    escaped.play,
    { type: 'move', direction: 'right' },
    zero,
    zero,
  )!;
  if (next.play.kind !== 'battle') throw Error();
  expect(next.play.battle.classAction.currentResources).toBe(3);
});
