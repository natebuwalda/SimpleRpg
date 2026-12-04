import { expect, test } from 'vitest';
import { createBattle, resolveTurn } from '../src/game/battle';
import { nextBossAction } from '../src/game/boss-combat';
import { bossStats } from '../src/game/bosses';
import { createStarterCharacter } from '../src/game/character';

const hero = createStarterCharacter();
const enemy = { kind: 'boss' as const, bossId: 'dire-boar' as const, stats: bossStats('dire-boar', 4) };
const miss = () => 0;

test('the Dire Boar attacks, telegraphs on a free turn, then Charges with four extra dice', () => {
  const opened = createBattle(5, hero, enemy, miss);
  expect(nextBossAction(opened)).toBe('attack');
  const first = resolveTurn(opened, 'melee', miss);
  expect(first.lastTurn?.find(entry => entry.kind === 'attack' && entry.attacker === 'enemy')).toMatchObject({ roll: { attack: { original: Array(7).fill(1) } } });
  expect(nextBossAction(first)).toBe('windUp');
  const windUp = resolveTurn(first, 'melee', miss);
  expect(windUp.lastTurn).toContainEqual({ kind: 'bossWindUp' });
  expect(windUp.lastTurn?.some(entry => entry.kind === 'attack' && entry.attacker === 'enemy')).toBe(false);
  expect(nextBossAction(windUp)).toBe('charge');
  const charged = resolveTurn(windUp, 'melee', miss);
  expect(charged.lastTurn).toContainEqual({ kind: 'bossCharge', bonus: 4 });
  expect(charged.lastTurn?.find(entry => entry.kind === 'attack' && entry.attacker === 'enemy')).toMatchObject({ roll: { attack: { original: Array(11).fill(1) } } });
  expect(nextBossAction(charged)).toBe('attack');
});

test('Stealth pauses the Dire Boar wind-up until its next actual action', () => {
  const rogue = { ...hero, classId: 'rogue' as const };
  let battle = createBattle(5, rogue, enemy, miss);
  battle = resolveTurn(battle, 'melee', miss);
  let draws = 0;
  const hidden = resolveTurn(battle, 'prepare', () => draws++ === 0 ? .8 : 0);
  expect(nextBossAction(hidden)).toBe('windUp');
  expect(hidden.lastTurn?.some(entry => entry.kind === 'bossWindUp')).toBe(false);
  const exposed = resolveTurn(hidden, 'melee', miss);
  expect(exposed.lastTurn).toContainEqual({ kind: 'bossWindUp' });
  expect(nextBossAction(exposed)).toBe('charge');
});

test('an enemy-first Charge is not repeated when incoming damage makes a potion unavailable', () => {
  const actingFirst = { ...enemy, stats: { ...enemy.stats, initiative: 12 } };
  let battle = createBattle(5, hero, actingFirst, miss);
  battle = resolveTurn(battle, 'melee', miss);
  battle = resolveTurn(battle, 'melee', miss);
  expect(nextBossAction(battle)).toBe('charge');
  const potion = 'resource-potion:common:1';
  if (battle.classAction.kind !== 'momentum') throw Error('Expected Warrior');
  const ready = { ...battle, classAction: { ...battle.classAction, currentResources: 4 },
    items: { ...battle.items, consumables: { [potion]: 1 } } };
  let draws = 0;
  const pending = resolveTurn(ready, { type: 'useItem', item: potion }, () => draws++ === 0 ? .8 : 0);
  expect(pending).toMatchObject({ heroPending: true, bossTurns: 3, heroHp: 4, consumed: [] });
  const resolved = resolveTurn(pending, 'melee', miss);
  expect(resolved.lastTurn?.filter(entry => entry.kind === 'bossCharge')).toHaveLength(1);
  expect(resolved.lastTurn?.filter(entry => entry.kind === 'attack' && entry.attacker === 'enemy')).toHaveLength(1);
  expect(nextBossAction(resolved)).toBe('attack');
});
