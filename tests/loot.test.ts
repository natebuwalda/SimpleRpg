import { expect, test } from 'vitest';
import { gearRarityForWave, rollVictoryLoot } from '../src/game/loot';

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
  expect([1, 4, 5, 8, 9, 13].map(wave => loot(wave, 1, 0, 0, .25, 0, 0, 0, 0).gear))
    .toEqual([1, 1, 2, 2, 3, 4].map(tier => `weapon:melee:prowess:${tier}`));
});

test('rarity rolls are conditional with a possible tier 3 tutorial drop', () => {
  expect(loot(1, 1, 0, .499, .249, .05, .5, .999, 0).gear).toBe('armor:cunning-resistance:2');
  expect(loot(1, 1, 0, .499, .249, .049, .5, .999, 0).gear).toBe('armor:cunning-resistance:3');
});
test('rarity scales at waves 4 and 8 with exact inclusive boundaries', () => {
  for (const [wave, rare, epic] of [[1,.70,.95], [3,.70,.95], [4,.60,.92], [7,.60,.92], [8,.50,.88]]) {
    expect(gearRarityForWave(wave, rare - .001)).toBe('common');
    expect(gearRarityForWave(wave, rare)).toBe('rare');
    expect(gearRarityForWave(wave, epic - .001)).toBe('rare');
    expect(gearRarityForWave(wave, epic)).toBe('epic');
  }
});

test('epic tutorial drops contain two distinct actions with canonical order', () => {
  expect(loot(1,1,0,0,0,0,0,0,.95,.99,0,0).gear).toBe('weapon:melee:prowess:3:epic:aid,bind');
  expect(loot(1,1,0,0,0,0,0,0,.95,0,.99,0).gear).toBe('weapon:melee:prowess:3:epic:aid,bind');
  expect(loot(5,1,0,0,.5,.7,0,.6,.7).gear).toBe('armor:prowess:2:rare:growth');
});



test('the three weapon types use equal draw intervals and armor consumes no type draw', () => {
  for (const [draw, type] of [[1 / 3 - .001, 'melee'], [1 / 3, 'magic'], [2 / 3, 'ranged'], [.999, 'ranged']] as const) {
    expect(loot(5, 1, 0, 0, .25, 0, .2, .6, .3, draw).gear).toBe(`weapon:${type}:cunning:2:rare:harm`);
  }
  expect(loot(5, 1, 0, 0, .25, .5, .2, .6, .3).gear).toBe('armor:cunning:2:rare:harm');
});
