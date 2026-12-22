import { expect, test } from 'vitest';
import { LootRoller } from '../src/game/loot';

function loot(wave: number, threat: number, ...draws: number[]) {
  const result = new LootRoller(wave, () => {
    const draw = draws.shift();
    if (draw === undefined) throw Error('Unexpected random draw');
    return draw;
  }).monster(threat);
  expect(draws).toEqual([]);
  return result;
}

test('victories always grant inclusive gold and skip gear draws when no gear drops', () => {
  expect(loot(13, 3, 0, 0.5)).toEqual({ gold: 1, gear: null });
  expect(loot(13, 3, 0.999, 0.999)).toEqual({ gold: 39, gear: null });
});

test('base tiers change every four waves after the tutorial', () => {
  expect([1, 4, 5, 8, 9, 13].map((wave) => loot(wave, 1, 0, 0, 0.25, 0, 0, 0, 0).gear)).toEqual(
    [1, 1, 2, 2, 3, 4].map((tier) => `weapon:melee:prowess:${tier}`),
  );
});

test('rarity rolls are conditional with a possible tier 3 tutorial drop', () => {
  expect(loot(1, 1, 0, 0.499, 0.249, 0.05, 0.5, 0.999, 0).gear).toBe('armor:cunning-resistance:2');
  expect(loot(1, 1, 0, 0.499, 0.249, 0.049, 0.5, 0.999, 0).gear).toBe('armor:cunning-resistance:3');
});
test('rarity scales at waves 4 and 8 with exact inclusive boundaries', () => {
  for (const [wave, rare, epic] of [
    [1, 0.7, 0.95],
    [3, 0.7, 0.95],
    [4, 0.6, 0.92],
    [7, 0.6, 0.92],
    [8, 0.5, 0.88],
  ]) {
    expect(new LootRoller(wave, () => rare - 0.001).rarity()).toBe('common');
    expect(new LootRoller(wave, () => rare).rarity()).toBe('rare');
    expect(new LootRoller(wave, () => epic - 0.001).rarity()).toBe('rare');
    expect(new LootRoller(wave, () => epic).rarity()).toBe('epic');
  }
});

test('epic tutorial drops contain two distinct actions with canonical order', () => {
  expect(loot(1, 1, 0, 0, 0, 0, 0, 0, 0.95, 0.99, 0, 0).gear).toBe('weapon:melee:prowess:3:epic:aid,bind');
  expect(loot(1, 1, 0, 0, 0, 0, 0, 0, 0.95, 0, 0.99, 0).gear).toBe('weapon:melee:prowess:3:epic:aid,bind');
  expect(loot(5, 1, 0, 0, 0.5, 0.7, 0, 0.6, 0.7).gear).toBe('armor:prowess:2:rare:growth');
});

test('the three weapon types use equal draw intervals and armor consumes no type draw', () => {
  for (const [draw, type] of [
    [1 / 3 - 0.001, 'melee'],
    [1 / 3, 'magic'],
    [2 / 3, 'ranged'],
    [0.999, 'ranged'],
  ] as const) {
    expect(loot(5, 1, 0, 0, 0.25, 0, 0.2, 0.6, 0.3, draw).gear).toBe(`weapon:${type}:cunning:2:rare:harm`);
  }
  expect(loot(5, 1, 0, 0, 0.25, 0.5, 0.2, 0.6, 0.3).gear).toBe('armor:cunning:2:rare:harm');
});
