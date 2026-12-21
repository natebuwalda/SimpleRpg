import { expect, test } from 'vitest';
import { createBattle, itemUnavailableReason, resolveTurn } from '../src/game/battle';
import { applyExplorationItem, emptyConsumableState } from '../src/game/consumable-effects';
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
  const healed = applyExplorationItem(checkpoint, heal)!;
  expect(healed).toMatchObject({ hp: 5, consumables: { [heal]: 1 } });
  expect(applyExplorationItem(healed, heal)).toBeNull();
  const charged = applyExplorationItem(healed, resource)!;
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
  const items = { ...emptyConsumableState(), consumables: { [resource]: 1, [heal]: 1 } };
  const wizard = createBattle(5, base, enemy, miss, undefined, {}, items);
  const shield = resolveTurn(wizard, 'study', miss, 3);
  expect(itemUnavailableReason(shield, resource)).toMatch(/full/i);
  const spent = resolveTurn(shield, 'nuke', scriptedFaces(8, 8, 8, 8, 1, 1, 1, 1, 1, 1, 1));
  const restored = resolveTurn(spent, { type: 'useItem', item: resource }, miss);
  expect(restored).toMatchObject({
    classAction: { currentResources: 2, reservedResources: 3 },
    items: { overextended: 1 },
    consumed: [resource],
  });
  const faster = createBattle(
    1,
    base,
    { ...enemy, stats: { ...enemy.stats, initiative: 8 } },
    miss,
    undefined,
    {},
    items,
  );
  const defeated = resolveTurn(faster, { type: 'useItem', item: heal }, scriptedFaces(8, 8, 8, 1, 1, 1, 1));
  expect(defeated.result).toBe('defeat');
  expect(defeated.consumed).toEqual([]);
  expect(defeated.items.consumables[heal]).toBe(1);
});

test('an enemy hit can fill Resources without taking away the pending player action', () => {
  const items = { ...emptyConsumableState(), consumables: { [resource]: 1 } };
  const fast = { ...enemy, stats: { ...enemy.stats, initiative: 8 } };
  const original = createBattle(5, makeCheckpoint().character, fast, miss, undefined, {}, items);
  const state = { ...original, classAction: { ...original.classAction, currentResources: 4 } };
  const pending = resolveTurn(state, { type: 'useItem', item: resource }, scriptedFaces(8, 1, 1, 1, 1, 1, 1));
  expect(pending).toMatchObject({
    heroHp: 4,
    heroPending: true,
    classAction: { currentResources: 5 },
    consumed: [],
  });
  const next = resolveTurn(pending, 'melee', scriptedFaces(1, 1, 1, 1, 1, 1, 1, 1, 1));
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
