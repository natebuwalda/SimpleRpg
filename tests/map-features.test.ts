import { LootRoller } from '../src/game/loot';
import { expect, test } from 'vitest';
import { checkTrapDetection, resolveTrapAttack } from '../src/game/map-features';
import { Wave } from '../src/game/waves';
import { makeCheckpoint } from './fixtures';
import { scriptedFaces } from './rolls';

const position = { x: 4, y: 4 };
const trap = { kind: 'floor', position, tier: 2, seed: 42 } as const;
const layout = { chest: { position: { x: 5, y: 5 }, seed: 23 }, trap };
const hidden = { chestOpened: false, trapSpent: false, trapDetected: false, checkedPairs: [] };

test('trap threat is additional and its attack follows existing late scaling', () => {
  expect([1, 2, 3, 4, 6, 7].map((wave) => new Wave(wave).trapTier)).toEqual([null, 1, 1, 2, 2, 3]);
  expect(new Wave(7).totalThreatBudget).toBe(8);
  expect([
    new Wave(2).trapAttackPool(1),
    new Wave(4).trapAttackPool(2),
    new Wave(7).trapAttackPool(3),
    new Wave(13).trapAttackPool(3),
  ]).toEqual([7, 12, 16, 17]);
});

test('chests use an 80 percent consumable boundary and guarantee the gear branch', () => {
  for (const [draw, id] of [
    [0, 'health-potion'],
    [0.4, 'resource-potion'],
    [0.8, 'prowess-elixir'],
  ] as const) {
    const draws = [0.799, draw, 0, 0];
    expect(new LootRoller(5, () => draws.shift() ?? 0).chest()).toEqual({
      kind: 'consumable',
      item: `${id}:common:2`,
    });
  }
  const draws = [0.8, 0, 0, 0, 0, 0, 0.9];
  expect(new LootRoller(1, () => draws.shift() ?? 0).chest()).toEqual({
    kind: 'gear',
    item: 'weapon:ranged:prowess:3',
  });
});

test('only unseen stat pairs can reveal a trap and successes must exceed its tier', () => {
  const first = checkTrapDetection(layout, hidden, { cunning: 2, detection: 1 }, scriptedFaces(8, 8, 1));
  expect(first.trapDetected).toBe(false);
  expect(checkTrapDetection(layout, first, { cunning: 2, detection: 1 }, () => 0.8)).toBe(first);
  const found = checkTrapDetection(layout, first, { cunning: 2, detection: 2 }, scriptedFaces(8, 8, 8, 1));
  expect(found.trapDetected).toBe(true);
  expect(found.checkedPairs).toHaveLength(2);
  expect(checkTrapDetection(layout, found, { cunning: 1, detection: 1 }, () => 0)).toBe(found);
});

test('trap damage uses one opposed roll against current Defense', () => {
  const roll = resolveTrapAttack(
    trap,
    4,
    makeCheckpoint().character,
    scriptedFaces(8, ...Array(11).fill(1), 8, 1, 1, 1),
  );
  expect(roll.attack.original).toHaveLength(12);
  expect(roll.defense.original).toHaveLength(4);
  expect(roll.damage).toBe(0);
});
