import { expect, it } from 'vitest';
import { heroPosition, reachableTargets } from '../src/game/formation';
import { Equipment } from '../src/game/gear';
import type { BattleClassAction } from '../src/game/types';

const rogue = {
  kind: 'exploit',
  path: 'assassin',
  stealthed: false,
  stacks: 0n,
  stealthPool: 5,
  openingPrepareAvailable: false,
  currentResources: 1,
  maxResources: 3,
} satisfies BattleClassAction;
const sly = { name: 'Sly', row: 'front', hp: 3 } as const;
const mok = { name: 'Mok', row: 'back', hp: 2 } as const;
const pair = [mok, sly];
const front = heroPosition({ offense: 'melee', classAction: rogue });
const back = heroPosition({ offense: 'magic', classAction: rogue });

it('uses the equipped weapon regardless of class and defaults unarmed to front', () => {
  for (const [weapon, row] of [
    [null, 'front'],
    ['weapon:melee:prowess:6', 'front'],
    ['weapon:ranged:cunning:6', 'back'],
    ['weapon:magic:cunning:6', 'back'],
  ] as const) {
    const offense = new Equipment({ weapon, armor: null }).offense;
    expect(heroPosition({ offense, classAction: rogue }).row).toBe(row);
  }
});
it('protects Mok from front-row melee and magic while Sly stands', () => {
  for (const attack of ['melee', 'magic'] as const) {
    expect(reachableTargets(front, attack, pair)).toEqual([sly]);
    expect(reachableTargets(front, attack, [{ ...sly, hp: 0 }, mok])).toEqual([mok]);
    expect(reachableTargets(front, attack, [{ ...sly, blocking: false }, mok])).toHaveLength(2);
  }
});
it('lets back-row shots and spells, area effects and companions reach both', () => {
  expect(reachableTargets(back, 'ranged', pair)).toEqual(pair);
  expect(reachableTargets(back, 'magic', pair)).toEqual(pair);
  expect(reachableTargets(front, 'area', pair)).toEqual(pair);
  expect(reachableTargets('companion', 'melee', pair)).toEqual(pair);
});
it('requires back-row shooting and front-row melee unless the encounter would stall', () => {
  expect(reachableTargets(front, 'ranged', pair)).toEqual([]);
  expect(reachableTargets(back, 'melee', pair)).toEqual([]);
  expect(reachableTargets(back, 'melee', pair, true)).toEqual(pair);
  expect(reachableTargets(front, 'melee', pair, true)).toEqual([sly]);
  expect(reachableTargets(front, 'ranged', [{ ...mok, hp: 0 }], true)).toEqual([]);
});
it('only a stealthed Assassin can slip past the front with a blade', () => {
  const hidden = { ...rogue, stealthed: true };
  const position = heroPosition({ offense: 'melee', classAction: hidden });
  expect(reachableTargets(position, 'melee', pair)).toEqual(pair);
  expect(reachableTargets(position, 'magic', pair)).toEqual([sly]);
  expect(
    reachableTargets(
      heroPosition({ offense: 'melee', classAction: { ...hidden, path: 'masterThief' } }),
      'melee',
      pair,
    ),
  ).toEqual([sly]);
});
