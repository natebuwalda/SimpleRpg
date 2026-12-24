import { expect, test } from 'vitest';
import { Battle, createBattle } from '../src/game/battle';
import { ExplorationItems, Consumables } from '../src/game/consumable-effects';
import { transition } from '../src/game/session';
import { makeCheckpoint } from './fixtures';
import { scriptedFaces } from './rolls';

const miss = () => 0;
const heal = 'health-potion:common:1';
const resource = 'resource-potion:epic:3';
const elixir = 'resistance-elixir:rare:1';
const enemy = { species: 'slime' as const, stats: { maxHp: 4, attack: 3, defense: 4, initiative: 3, xp: 1 } };

test('exploration healing has a cap and a Warrior can bank, then spend, one opening charge', () => {
  const checkpoint = {
    ...makeCheckpoint(),
    hp: 4,
    position: { x: 14, y: 15 },
    consumables: { [heal]: 2, [resource]: 1 },
  };
  const healed = new ExplorationItems(checkpoint).use(heal)!;
  expect(healed).toMatchObject({ hp: 5, consumables: { [heal]: 1 } });
  expect(new ExplorationItems(healed).use(heal)).toBeNull();
  const charged = new ExplorationItems(healed).use(resource)!;
  expect(charged).toMatchObject({ warriorCharge: 3, overextended: 1 });
  const entered = transition(
    { kind: 'exploring', checkpoint: charged },
    { type: 'move', direction: 'right' },
    miss,
  );
  expect(entered).toMatchObject({ kind: 'battle', battle: { classAction: { currentResources: 3 } } });
  expect(transition(entered, { type: 'run' }, miss)).toMatchObject({
    checkpoint: { overextended: 1, warriorCharge: 0 },
  });
});

test('combat use honors reserved Wizard Resources and never consumes after a lethal first action', () => {
  const base = { ...makeCheckpoint().character, classId: 'wizard' as const };
  const items = { ...Consumables.empty(), consumables: { [resource]: 1, [heal]: 1 } };
  const wizard = createBattle({ heroHp: 5, baseCharacter: base, enemy, rng: miss, gearActions: {}, items });
  const shield = new Battle(wizard).resolveTurn('study', { rng: miss, amount: 3 });
  expect(new Battle(shield).itemUnavailableReason(resource)).toMatch(/full/i);
  const spent = new Battle(shield).resolveTurn('nuke', {
    rng: scriptedFaces(8, 8, 8, 8, 1, 1, 1, 1, 1, 1, 1),
  });
  const restored = new Battle(spent).resolveTurn({ type: 'useItem', item: resource }, { rng: miss });
  expect(restored).toMatchObject({
    classAction: { currentResources: 2, slots: { shield: 3 } },
    items: { overextended: 1 },
    consumed: [resource],
  });
  const faster = createBattle({
    heroHp: 1,
    baseCharacter: base,
    enemy: { ...enemy, stats: { ...enemy.stats, initiative: 8 } },
    rng: miss,
    gearActions: {},
    items,
  });
  const defeated = new Battle(faster).resolveTurn(
    { type: 'useItem', item: heal },
    { rng: scriptedFaces(8, 8, 8, 1, 1, 1, 1) },
  );
  expect(defeated.result).toBe('defeat');
  expect(defeated.consumed).toEqual([]);
  expect(defeated.items.consumables[heal]).toBe(1);
});

test('an enemy hit can fill Resources without taking away the pending player action', () => {
  const items = { ...Consumables.empty(), consumables: { [resource]: 1 } };
  const fast = { ...enemy, stats: { ...enemy.stats, initiative: 8 } };
  const original = createBattle({
    heroHp: 5,
    baseCharacter: makeCheckpoint().character,
    enemy: fast,
    rng: miss,
    gearActions: {},
    items,
  });
  const state = { ...original, classAction: { ...original.classAction, currentResources: 4 } };
  const pending = new Battle(state).resolveTurn(
    { type: 'useItem', item: resource },
    { rng: scriptedFaces(8, 1, 1, 1, 1, 1, 1) },
  );
  expect(pending).toMatchObject({
    heroHp: 4,
    heroPending: true,
    classAction: { currentResources: 5 },
    consumed: [],
  });
  const next = new Battle(pending).resolveTurn('melee', { rng: scriptedFaces(1, 1, 1, 1, 1, 1, 1, 1, 1) });
  expect(next).toMatchObject({ heroHp: 4, heroPending: false, consumed: [] });
  expect(next.lastTurn).toMatchObject([
    { kind: 'attack', attacker: 'enemy' },
    { kind: 'attack', attacker: 'hero' },
  ]);
});

test('elixirs update combat stats without refilling and victory ticks the duration', () => {
  const checkpoint = { ...makeCheckpoint(), hp: 2, position: { x: 14, y: 15 }, consumables: { [elixir]: 1 } };
  let game = transition({ kind: 'exploring', checkpoint }, { type: 'move', direction: 'right' }, miss);
  game = transition(game, { type: 'useItem', item: elixir }, miss);
  expect(game).toMatchObject({ battle: { heroHp: 2, maxHeroHp: 7, heroPools: { defense: 6 } } });
  const won = transition(game, { type: 'melee' }, scriptedFaces(8, 8, 8, 8, 8, 1, 1, 1, 1), miss);
  expect(won).toMatchObject({
    kind: 'victory',
    checkpoint: { hp: 2, activeElixir: { item: elixir, remaining: 1 }, consumables: {} },
  });
});

test('a defeated Rogue keeps the consumed potion and its carried balance, and clears Overextended', () => {
  const base = makeCheckpoint();
  const checkpoint = {
    ...base,
    hp: 1,
    position: { x: 14, y: 15 },
    character: { ...base.character, classId: 'rogue' as const },
    currentResources: 1,
    consumables: { [resource]: 1 },
  };
  const battle = transition({ kind: 'exploring', checkpoint }, { type: 'move', direction: 'right' }, miss);
  const result = transition(battle, { type: 'useItem', item: resource }, scriptedFaces(8, 1, 1, 1, 1, 1, 1));
  expect(result).toMatchObject({
    kind: 'defeat',
    checkpoint: { currentResources: 4, overextended: 0, consumables: {} },
    settlement: { result: 'defeat', used: [resource] },
  });
});

test('the victory where a Resource Potion is used in combat leaves its cooldown intact', () => {
  const checkpoint = { ...makeCheckpoint(), position: { x: 14, y: 15 }, consumables: { [resource]: 1 } };
  let game = transition({ kind: 'exploring', checkpoint }, { type: 'move', direction: 'right' }, miss);
  game = transition(game, { type: 'useItem', item: resource }, miss);
  const won = transition(game, { type: 'melee' }, scriptedFaces(8, 8, 8, 8, 8, 1, 1, 1, 1), miss);
  expect(won).toMatchObject({
    kind: 'victory',
    checkpoint: { overextended: 1, warriorCharge: 0, consumables: {} },
  });
});

test('replaying item use observes intermediate elixirs without changing the original checkpoint', () => {
  const checkpoint = { ...makeCheckpoint(), consumables: { [elixir]: 1, [heal]: 1 } };
  const supplies = new Consumables(checkpoint);
  const used = [elixir, heal] as const;
  const afterUse: number[] = [];
  const end = supplies.replay({ encounterId: 'boss', result: 'victory', used }, (items) =>
    afterUse.push(items.activeElixir?.remaining ?? 0),
  );
  expect(afterUse).toHaveLength(2);
  expect(afterUse[0]).toBeGreaterThan(0);
  expect(afterUse[1]).toBe(afterUse[0]);
  expect(end?.activeElixir?.remaining ?? 0).toBe((afterUse[0] ?? 0) - 1);
  expect(end?.consumables).toEqual({});
  expect(end).not.toHaveProperty('world');
  expect(supplies.replay({ encounterId: 'boss', result: 'escaped', used: [heal, heal] })).toBeNull();
  expect(checkpoint.consumables).toEqual({ [elixir]: 1, [heal]: 1 });
});
