import { Battle } from '../src/game/battle';
import { expect, it } from 'vitest';
import { createSlimeBattle as createBattle } from './fixtures';
import { createStarterCharacter } from '../src/game/character';
import { scriptedFaces, losingFaces } from './rolls';

const battle = (hp = 5) => createBattle(hp, createStarterCharacter(), 1, () => 0);
const noRoll = () => {
  throw Error('Unexpected roll');
};
it('uses hero 5/4 and slime 3/3 pools and records each opposed margin', () => {
  const first = new Battle(battle()).resolveTurn('melee', {
    rng: scriptedFaces(8, 8, 8, 1, 1, 8, 1, 1, 8, 8, 8, 1, 1, 1, 1),
  });
  expect(first).toMatchObject({
    heroHp: 2,
    enemyHp: 1,
    result: 'active',
    heroPools: { attack: 5, defense: 4 },
  });
  const [hero, slime] = first.lastTurn ?? [];
  if (hero?.kind !== 'attack' || slime?.kind !== 'attack') throw Error('Expected both attacks');
  expect(hero.roll).toEqual({
    attack: { original: [8, 8, 8, 1, 1], bonus: [], successes: 3 },
    defense: { original: [8, 1, 1], bonus: [], successes: 1 },
    damage: 2,
  });
  expect(slime.roll).toMatchObject({
    attack: { original: [8, 8, 8], successes: 3 },
    defense: { original: [1, 1, 1, 1], successes: 0 },
    damage: 3,
  });
});
it('lethal attacks clamp slime Health and never roll a counterattack', () => {
  const victory = new Battle(battle(2)).resolveTurn('melee', { rng: scriptedFaces(8, 8, 8, 8, 8, 1, 1, 1) });
  expect(victory).toMatchObject({
    heroHp: 2,
    enemyHp: 0,
    result: 'victory',
    lastTurn: [{ attacker: 'hero' }],
  });
  expect(new Battle(victory).resolveTurn('run', { rng: noRoll })).toBe(victory);
  expect(new Battle(victory).resolveTurn('melee', { rng: noRoll })).toBe(victory);
});
it('can Strike an exposed back-row enemy without changing weapons', () => {
  const state = battle();
  state.enemy.row = 'back';
  const turn = new Battle(state).resolveTurn('melee', { rng: scriptedFaces(8, 8, 8, 8, 8, 1, 1, 1) });
  expect(turn.result).toBe('victory');
  expect(turn.enemy.row).toBe('back');
});

it('run succeeds without rolling', () => {
  expect(new Battle(battle()).resolveTurn('run', { rng: noRoll })).toMatchObject({
    heroHp: 5,
    enemyHp: 3,
    result: 'escaped',
    lastTurn: null,
  });
});
it('defeat clamps hero Health and terminal states consume no dice', () => {
  const defeated = new Battle(battle(1)).resolveTurn('melee', { rng: scriptedFaces(...losingFaces) });
  expect(defeated).toMatchObject({ heroHp: 0, enemyHp: 3, result: 'defeat' });
  expect(new Battle(defeated).resolveTurn('melee', { rng: noRoll })).toBe(defeated);
});
it('ties, misses and winning defenses never deal damage', () => {
  const tied = new Battle(battle()).resolveTurn('melee', { rng: scriptedFaces(...Array(15).fill(1)) });
  expect(tied).toMatchObject({ heroHp: 5, enemyHp: 3, result: 'active' });
  const defended = new Battle(battle()).resolveTurn('melee', {
    rng: scriptedFaces(1, 1, 1, 1, 1, 8, 8, 8, 1, 1, 1, 8, 8, 8, 8),
  });
  expect(defended).toMatchObject({ heroHp: 5, enemyHp: 3, result: 'active' });
});
