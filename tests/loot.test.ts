import { expect, test } from 'vitest';
import { rollVictoryLoot } from '../src/game/loot';

function loot(wave: number, threat: number, ...draws: number[]) {
  const result = rollVictoryLoot(wave, threat, () => {
    const draw = draws.shift();
    if (draw === undefined) throw Error('Unexpected random draw');
    return draw;
  });
  expect(draws).toEqual([]);
  return result;
}

test('victories always grant inclusive gold and skip gear draws when no gear drops', () => {
  expect(loot(13, 3, 0, .5)).toEqual({ gold: 1, gear: null });
  expect(loot(13, 3, .999, .999)).toEqual({ gold: 39, gear: null });
});

test('base tiers change every four waves after the tutorial', () => {
  expect([1, 4, 5, 8, 9, 13].map(wave => loot(wave, 1, 0, 0, .25, 0, 0).gear))
    .toEqual([1, 1, 2, 2, 3, 4].map(tier => `weapon:prowess:${tier}`));
});

test('rarity rolls are conditional with a possible tier 3 tutorial drop', () => {
  expect(loot(1, 1, 0, .499, .249, .05, .5, .999).gear).toBe('armor:cunning-resistance:2');
  expect(loot(1, 1, 0, .499, .249, .049, .5, .999).gear).toBe('armor:cunning-resistance:3');
});
