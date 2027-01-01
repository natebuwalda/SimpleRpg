import { test, expect } from 'vitest';
import { Battle, createBattle } from '../src/game/battle';
import { nextBossAction } from '../src/game/boss-combat';
import { bossStats } from '../src/game/bosses';
import { createStarterCharacter } from '../src/game/character';
import type { BattleState } from '../src/game/types';
import { combatMotion } from '../src/view/combat-motion';

const miss = () => 0;
const hit = () => 0.8;
const first = (n: number) => () => (n-- > 0 ? 0.8 : 0);
function ogre(specialization: BattleState['baseCharacter']['specialization'] = undefined) {
  const hero = createStarterCharacter();
  const d = createBattle({
    heroHp: 24,
    level: 10,
    baseCharacter: {
      ...hero,
      specialization,
      attributes: { prowess: 10, cunning: 8, resistance: 14 },
      skills: { ...hero.skills, speed: 2 },
    },
    enemy: { kind: 'boss', bossId: 'ogre-hulk', tier: 4, stats: bossStats('ogre-hulk', 16) },
    rng: miss,
  });
  d.bossEffects.chainsBroken = true;
  d.enemyHp = 12;
  d.turnOrder = [d.initiative.hero, d.initiative.enemy];
  return d;
}
function inside(specialization?: BattleState['baseCharacter']['specialization']) {
  const d = ogre(specialization);
  d.bossEffects.swallowed = { progress: 0, threshold: 8, digestion: 4 };
  return d;
}
test('after Break Chains, Attack and Open Wide precede Iron Maw. Exactly four successes resist tier four', () => {
  const a = new Battle(ogre()).resolveTurn('melee', { rng: miss });
  expect(nextBossAction(a)).toBe('openWide');
  const b = new Battle(a).resolveTurn('melee', { rng: miss });
  expect(nextBossAction(b)).toBe('ironMaw');
  b.turnOrder = [b.initiative.enemy, b.initiative.hero];
  const escaped = new Battle(b).resolveTurn('melee', { rng: first(4) });
  expect(escaped.lastTurn?.at(0)).toMatchObject({ kind: 'ironMaw', resisted: true, roll: { successes: 4 } });
  const roll = escaped.lastTurn?.at(0);
  if (roll?.kind !== 'ironMaw') throw Error();
  expect(roll.roll.original).toHaveLength(12);
  expect(nextBossAction(escaped)).toBe('attack');
  const swallowed = new Battle(b).resolveTurn('melee', { rng: first(3) });
  expect(swallowed.bossEffects.swallowed).toEqual({ progress: 1, threshold: 8, digestion: 4 });
  expect(swallowed.heroHp).toBe(24);
  expect(combatMotion(b, swallowed.lastTurn).at(0)?.kind).toBe('swallow');
});
test('melee bypasses Defense and always hits. Eight cumulative damage frees the hero before another digestion', () => {
  const d = inside();
  const a = new Battle(d).resolveTurn('melee', { rng: miss });
  expect(a.lastTurn?.at(0)).toMatchObject({ kind: 'attack', roll: { damage: 1, defense: { original: [] } } });
  expect(a.heroHp).toBe(20);
  expect(a.bossEffects.swallowed).toMatchObject({ progress: 1, digestion: 8 });
  const b = new Battle(a).resolveTurn('melee', { rng: first(7) });
  expect(b.heroHp).toBe(20);
  expect(b.lastTurn).toContainEqual({ kind: 'regurgitate' });
  expect(b.bossEffects.swallowed).toBeUndefined();
  expect(new Battle(b).canUse('run')).toBe(true);
  expect(d.bossEffects.swallowed?.progress).toBe(0);
});
test('digestion escalates instead of attacking and can kill. Rage takes the same amount as Debt', () => {
  let d = inside();
  for (const amount of [4, 8, 12]) {
    d = new Battle(d).resolveTurn('melee', { rng: miss });
    expect(d.lastTurn?.at(-1)).toMatchObject({ kind: 'digest', amount });
    expect(d.lastTurn?.some((e) => e.kind === 'attack' && e.attacker === 'enemy')).toBe(false);
  }
  expect(d.result).toBe('defeat');
  const rage = new Battle(inside('berserker')).resolveTurn('rage');
  const next = new Battle(rage).resolveTurn('frenzy', { rng: miss });
  expect(next.heroHp).toBe(24);
  expect(next.classAction).toMatchObject({ debt: 4 });
});
test('the Squire can kill the Ogre without contributing to escape', () => {
  const d = inside('guardian');
  if (d.classAction.kind !== 'momentum' || !d.classAction.squire) throw Error();
  d.classAction.squire.successes = 50;
  d.classAction.squire.attack = 2;
  const rng = () => {
    let n = 0;
    return () => (n++ === 0 ? 0.5 : n <= 3 ? 0.8 : 0);
  };
  const a = new Battle(d).resolveTurn('melee', { rng: rng() });
  expect(a.enemyHp).toBe(9);
  expect(a.bossEffects.swallowed?.progress).toBe(1);
  const killed = new Battle({ ...d, enemyHp: 2 }).resolveTurn('melee', { rng: rng() });
  expect(killed.result).toBe('victory');
  expect(killed.lastTurn).not.toContainEqual({ kind: 'insideVictory' });
  const ownKill = new Battle(inside()).resolveTurn('melee', { rng: hit });
  expect(ownKill.lastTurn).toContainEqual({ kind: 'insideVictory' });
});
test('a swallowed ranged character retains Shoot. An enemy-first swallow cancels Run without repeating the Maw', () => {
  const d = ogre();
  d.offense = 'ranged';
  d.bossEffects.ogreNext = 'ironMaw';
  d.turnOrder = [d.initiative.enemy, d.initiative.hero];
  const pending = new Battle(d).resolveTurn('run', { rng: miss });
  expect(pending.heroPending).toBe(true);
  const b = new Battle(pending);
  expect(b.canUse('run')).toBe(false);
  expect(b.canUse('ranged')).toBe(true);
  const result = b.resolveTurn('ranged', { rng: miss });
  expect(result.lastTurn?.filter((e) => e.kind === 'ironMaw')).toHaveLength(1);
  expect(result.bossEffects.swallowed?.progress).toBe(0);
  expect(result.heroHp).toBe(24);
});

test('ongoing Harm can damage the Ogre without advancing escape', () => {
  const d = inside();
  d.effects.harm = { tier: 3, remaining: 2 };
  const next = new Battle(d).resolveTurn('melee', { rng: miss });
  expect(next.enemyHp).toBe(8);
  expect(next.bossEffects.swallowed?.progress).toBe(1);
});
test('an Archer can convert stacks inside but cannot hide from digestion or fire special shots', () => {
  const hero = createStarterCharacter();
  const state = createBattle({
    baseCharacter: { ...hero, classId: 'rogue', specialization: 'archer' },
    level: 10,
    heroHp: 5,
    weapon: { offense: 'ranged', tier: 2, meleeWeapon: false },
    enemy: inside().enemy,
    rng: miss,
  });
  if (state.classAction.kind !== 'exploit') throw Error();
  state.classAction.stacks = 2n;
  state.bossEffects = inside().bossEffects;
  state.turnOrder = [state.initiative.hero, state.initiative.enemy];
  const b = new Battle(state);
  expect(b.canUse('ranged')).toBe(true);
  expect(b.canUse('piercingShot')).toBe(false);
  expect(b.canUse('pinningShot')).toBe(false);
  const next = b.resolveTurn('takeCover', { rng: miss });
  expect(next.classAction).toMatchObject({ stealthed: false, stacks: 0n });
  expect(next.lastTurn).toContainEqual({ kind: 'mawExposed' });
  expect(next.heroHp).toBe(1);
});
