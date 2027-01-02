import { expect, test } from 'vitest';
import { Battle, createBattle } from '../src/game/battle';
import { createStarterCharacter } from '../src/game/character';
import { bossStats } from '../src/game/bosses';
import { nextBossAction } from '../src/game/boss-combat';
import { isNecromancer } from '../src/game/undead';
import type { BattleState } from '../src/game/types';

const miss = () => 0;
function firstSuccesses(count: number) {
  return () => (count-- > 0 ? 0.8 : 0);
}
function boar(path: 'guardian' | 'necromancer' | 'berserker' = 'guardian'): BattleState {
  const necro = path === 'necromancer';
  const d = createBattle({
    baseCharacter: {
      ...createStarterCharacter(),
      classId: necro ? 'wizard' : 'warrior',
      specialization: path,
      attributes: { prowess: 6, cunning: 14, resistance: 6 },
    },
    level: 10,
    heroHp: 12,
    army: necro
      ? [
          { kind: 'skeleton', capacity: 1, health: [2] },
          { kind: 'death-knight', capacity: 1, health: [7] },
        ]
      : undefined,
    enemy: { kind: 'boss', bossId: 'dire-boar', tier: 2, stats: bossStats('dire-boar', 5) },
    rng: miss,
  });
  return { ...d, bossTurns: 2, turnOrder: [{ ...d.initiative.enemy, successes: 15 }, d.initiative.hero] };
}
function team(s: BattleState) {
  if (s.classAction.kind !== 'momentum' || !s.classAction.squire) throw Error('No Squire');
  return s.classAction.squire;
}
test('Charge hits both positions. A front block shields the Squire from Gore even if Charge hurt the Squire', () => {
  const d = boar();
  let draw = 0; // One success in the eleven Charge dice, then one matching Defense success.
  const charged = new Battle(d).resolveTurn('melee', { rng: () => ([0, 11].includes(draw++) ? 0.8 : 0) });
  expect(charged.lastTurn?.some((e) => e.kind === 'squireHit')).toBe(true);
  expect(charged.heroHp).toBe(12);
  expect(team(charged).hp).toBe(team(d).hp - 1);
  const gore = new Battle(charged).resolveTurn('melee', { rng: () => 0.8 });
  expect(gore.lastTurn?.some((e) => e.kind === 'squireHit')).toBe(false);
  expect(gore.lastTurn).toContainEqual({ kind: 'airborne', target: 'hero', automatic: false });
  expect(gore.lastTurn?.some((e) => e.kind === 'attack' && e.attacker === 'hero')).toBe(false);
  expect(gore.heroHp).toBe(10);
  expect(nextBossAction(gore)).toBe('attack');
});
test('Charge wounds guarantee launch on a missed Gore. Each loses exactly one action and lands for tier damage', () => {
  const d = boar();
  const charged = new Battle(d).resolveTurn('melee', { rng: firstSuccesses(1) });
  const gore = new Battle(charged).resolveTurn('run', { rng: miss });
  expect(gore.result).toBe('active');
  expect(gore.lastTurn?.filter((e) => e.kind === 'airborne')).toHaveLength(2);
  expect(gore.lastTurn?.filter((e) => e.kind === 'landing')).toHaveLength(2);
  expect(gore.heroHp).toBe(9);
  expect(team(gore).hp).toBe(team(d).hp - 3);
  expect(gore.lastTurn?.some((e) => e.kind === 'cower' || e.kind === 'squireAttack')).toBe(false);
  expect(new Battle(gore).canUse('run')).toBe(true);
});
test('a slower Gore leaves Land as the only command for the following turn', () => {
  const d = boar('berserker');
  d.bossTurns = 3;
  d.turnOrder = [d.initiative.hero, d.initiative.enemy];
  d.bossEffects.charge = { front: 'hero', frontHurt: true, rearHurt: false };
  const rage = new Battle(d).resolveTurn('rage');
  const gore = new Battle(rage).resolveTurn('frenzy', { rng: miss });
  const b = new Battle(gore);
  expect(b.canUse('frenzy')).toBe(false);
  expect(b.canUse('land')).toBe(true);
  const landed = b.resolveTurn('land', { rng: miss });
  expect(landed.classAction).toMatchObject({ debt: 2 });
  expect(landed.heroHp).toBe(12);
  expect(new Battle(landed).canUse('land')).toBe(false);
});
test('even with an army and a high targeting roll the exposed Necromancer takes both attacks', () => {
  const d = boar('necromancer');
  const charged = new Battle(d).resolveTurn('magic', { rng: firstSuccesses(1) });
  expect(charged.heroHp).toBe(11);
  const gore = new Battle(charged).resolveTurn('magic', { rng: miss });
  expect(gore.heroHp).toBe(9);
  expect(gore.lastTurn?.some((e) => e.kind === 'hostHit')).toBe(false);
});
test.each([2, 3])('the Death Knight can intercept boar action %i and no other group is hit', (turn) => {
  const d = boar('necromancer');
  d.bossTurns = turn;
  if (!isNecromancer(d.classAction)) throw Error();
  d.classAction.host.interpose = true;
  const result = new Battle(d).resolveTurn('magic', { rng: firstSuccesses(1) });
  expect(result.heroHp).toBe(12);
  expect(result.lastTurn?.filter((e) => e.kind === 'hostHit')).toMatchObject([
    { type: 'death-knight', damage: 1 },
  ]);
  expect(result.lastTurn).toContainEqual({ kind: 'knightInterpose' });
  if (turn === 3)
    expect(result.lastTurn).toContainEqual({ kind: 'landing', target: 'death-knight', damage: 2, fallen: 0 });
});

test('Guardian can intercept the second hit and prevent the Squire launch', () => {
  const d = boar();
  const charged = new Battle(d).resolveTurn('melee', { rng: firstSuccesses(1) });
  team(charged).interpose = true;
  const result = new Battle(charged).resolveTurn('melee', { rng: firstSuccesses(1) });
  expect(result.lastTurn).toContainEqual({ kind: 'intercept' });
  expect(result.lastTurn?.filter((e) => e.kind === 'landing')).toHaveLength(1);
  expect(team(result).hp).toBe(team(charged).hp);
  expect(team(result).interpose).toBe(false);
});
test('missing Charge and Gore costs no actions', () => {
  const d = boar();
  const charged = new Battle(d).resolveTurn('melee', { rng: miss });
  const result = new Battle(charged).resolveTurn('melee', { rng: miss });
  expect(result.lastTurn?.some((e) => e.kind === 'airborne')).toBe(false);
  expect(result.lastTurn?.some((e) => e.kind === 'attack' && e.attacker === 'hero')).toBe(true);
});
