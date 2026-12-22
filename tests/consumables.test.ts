import { expect, test } from 'vitest';
import {
  consumableBuyPrice,
  consumableSellPrice,
  parseConsumableInventory,
  readConsumable,
  starterConsumables,
} from '../src/game/consumables';
import { stockShop } from '../src/game/shops';

test('consumables have canonical IDs, rarity formulas, and exact prices', () => {
  for (const [rarity, bonus] of [
    ['common', 1],
    ['rare', 2],
    ['epic', 3],
  ] as const) {
    expect(readConsumable(`health-potion:${rarity}:2`)).toMatchObject({ amount: 2 + bonus });
    expect(readConsumable(`resource-potion:${rarity}:2`)).toMatchObject({ amount: 2, victories: 4 - bonus });
    expect(readConsumable(`cunning-elixir:${rarity}:2`)).toMatchObject({
      attribute: 'cunning',
      amount: bonus,
      victories: 3,
    });
    expect(consumableBuyPrice(`health-potion:${rarity}:2`)).toBe(6 * bonus);
    expect(consumableSellPrice(`health-potion:${rarity}:2`)).toBe(2 * bonus);
  }
  for (const id of [
    'health-potion:common:01',
    'health-potion:rare:0',
    'health-potion:epic:9999',
    'antidote:rare:1',
    'health-potion:common:1:1',
  ]) {
    expect(readConsumable(id)).toBeNull();
  }
  expect(parseConsumableInventory({ 'health-potion:common:1': 0 })).toBeNull();
  expect(parseConsumableInventory({ 'health-potion:common:1': 1.5 })).toBeNull();
  expect(parseConsumableInventory(starterConsumables())).toEqual({ 'health-potion:common:1': 2 });
});

test('each shop stocks separate consumable offers at its wave tier', () => {
  const itemIds = (kind: Parameters<typeof stockShop>[0], draw: number) =>
    stockShop(kind, { x: 3, y: 4 }, 5, () => draw).consumableOffers.map((offer) => offer.item);
  expect(itemIds('general', 0)).toEqual([
    'health-potion:common:2',
    'health-potion:common:2',
    'resource-potion:common:2',
    'prowess-elixir:common:2',
  ]);
  expect(itemIds('traveling', 0.99)).toEqual(['resource-potion:epic:2', 'resistance-elixir:epic:2']);
  expect(itemIds('black-market', 0.249)).toEqual(['health-potion:rare:2', 'prowess-elixir:epic:2']);
  expect(itemIds('black-market', 0.25)).toEqual(['health-potion:rare:2', 'prowess-elixir:rare:2']);
});
