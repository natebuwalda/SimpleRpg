import { combatStatusChits } from '../src/view/status-chits';
import { expect, test } from 'vitest';
import { Battle, createBattle } from '../src/game/battle';
import { getBattlePools } from '../src/game/battle-rules';
import type { BattleState } from '../src/game/types';
import { makeCheckpoint } from './fixtures';
const miss = () => 0,
  hit = () => 0.8;
function fight(attack = 0) {
  return createBattle({
    baseCharacter: {
      ...makeCheckpoint().character,
      classId: 'warrior',
      specialization: 'guardian',
      attributes: { prowess: 10, cunning: 5, resistance: 6 },
    },
    heroHp: 12,
    enemy: { species: 'slime', stats: { maxHp: 100, attack, defense: 0, initiative: 0, xp: 1 } },
    rng: miss,
  });
}
function team(state: BattleState) {
  const a = state.classAction;
  if (a.kind !== 'momentum' || !a.squire) throw Error('Missing Squire');
  return { ...a, squire: a.squire };
}
test('Interpose spends a defensive stack without taking a turn and waits for a Squire target', () => {
  const start = fight();
  expect(new Battle(start).canUse('execute')).toBe(false);
  expect(new Battle(start).canUse('interpose')).toBe(false);
  const built = new Battle(start).resolveTurn('momentum', { rng: miss });
  expect(getBattlePools(built).defense).toBe(start.heroPools.defense + 2);
  const armed = new Battle(built).resolveTurn('interpose', {
    rng: () => {
      throw Error('Free action rolled dice');
    },
  });
  expect(armed.lastTurn).toBe(built.lastTurn);
  expect(team(built).squire.interpose).toBe(false);
  expect(team(armed).stacks).toBe(0n);
  const ready = new Battle(armed).resolveTurn('melee', { rng: miss });
  expect(team(start).squire.interpose).toBe(false);
  expect(team(ready).squire.interpose).toBe(true);
  expect(new Battle(ready).canUse('interpose')).toBe(false);
  const guarded = new Battle(ready).resolveTurn('melee', { rng: hit });
  expect(team(guarded).squire.interpose).toBe(false);
  expect(team(guarded).stacks).toBe(0n);
  expect(getBattlePools(guarded)).toEqual({
    attack: start.heroPools.attack,
    defense: start.heroPools.defense,
  });
  expect(guarded.lastTurn).toContainEqual({ kind: 'intercept' });
});
test('Reprisal spends all Momentum on one attack and respects the pool cap', () => {
  const start = fight();
  expect(new Battle(start).canUse('reprisal')).toBe(false);
  const ready = new Battle(start).resolveTurn('momentum', { rng: miss });
  for (const stacks of [1n, 10n ** 400n]) {
    const boosted = { ...ready, classAction: { ...team(ready), stacks } };
    const result = new Battle(boosted).resolveTurn('reprisal', { rng: miss });
    expect(team(result).stacks).toBe(0n);
    const attack = result.lastTurn?.find((e) => e.kind === 'attack' && e.attacker === 'hero');
    if (attack?.kind !== 'attack') throw Error('No attack');
    expect(attack.roll.attack.original).toHaveLength(
      Math.min(1024, start.heroPools.attack + 2 * Number(stacks)),
    );
  }
});
test('Squire falls before acting, needs three Momentum to revive and returns next encounter', () => {
  const start = fight(50);
  start.turnOrder = [start.initiative.hero, { ...start.initiative.enemy, successes: 1 }];
  const hurt = new Battle(start).resolveTurn('momentum', { rng: hit });
  expect(team(hurt).squire.hp).toBe(0);
  expect(hurt.lastTurn?.some((e) => e.kind === 'squireAttack')).toBe(false);
  expect(new Battle(hurt).canUse('interpose')).toBe(false);
  expect(new Battle({ ...hurt, heroHp: 2 }).canUse('standFirm')).toBe(false);
  expect(team(fight()).squire.hp).toBe(team(start).squire.maxHp);
});
test('Stand Firm restores both allies. The Squire can independently heal once per encounter', () => {
  const start = fight();
  team(start).squire.hp = 1;
  const saved = new Battle({ ...start, heroHp: 1 }).resolveTurn('momentum', { rng: miss });
  expect(team(saved).squire.healed).toBe(true);
  const next = new Battle(saved).resolveTurn('standFirm', { rng: miss });
  expect(team(next).squire.hp).toBeGreaterThan(1);
  expect(team(next).stacks).toBe(0n);
  expect(next.heroHp).toBeGreaterThan(saved.heroHp);
  expect(next.lastTurn?.some((e) => e.kind === 'squireHeal')).toBe(false);
});
test('A faster Squire can finish the encounter before the Guardian spends a turn', () => {
  const start = fight();
  team(start).squire.successes = 5;
  const win = new Battle({ ...start, enemyHp: 1, heroHp: start.maxHeroHp }).resolveTurn('momentum', {
    rng: hit,
  });
  expect(win.result).toBe('victory');
  expect(team(win).stacks).toBe(0n);
  expect(win.lastTurn?.[0]?.kind).toBe('squireAttack');
});

function squireFirst(decision: number, target: number, interpose = false) {
  const start = fight();
  const s = team(start).squire;
  s.successes = 5;
  s.interpose = interpose;
  start.turnOrder = [{ ...start.initiative.enemy, successes: 2 }, start.initiative.hero];
  const rolls = [decision, ...Array(decision >= 0.9 ? s.attack * 2 : 0).fill(0.8), target];
  return new Battle({ ...start, heroHp: start.maxHeroHp }).resolveTurn('melee', {
    rng: () => rolls.shift() ?? 0,
  });
}
test('Cower skips the attack and can hide behind the Guardian, but is not immunity', () => {
  const hidden = squireFirst(0.05, 0.6, true);
  expect(hidden.lastTurn?.[0]?.kind).toBe('cower');
  expect(hidden.lastTurn?.some((e) => e.kind === 'squireAttack')).toBe(false);
  expect(team(hidden).squire.interpose).toBe(true);
  expect(team(hidden).squire.stance).toBeUndefined();
  expect(squireFirst(0.05, 0.8).lastTurn?.[1]?.kind).toBe('squireHit');
});
test('Bravery doubles the attack pool and draws attacks that Interpose can catch', () => {
  const brave = squireFirst(0.95, 0.3);
  const attack = brave.lastTurn?.[0];
  if (attack?.kind !== 'squireAttack') throw Error('Expected a charge');
  expect(attack.bravery).toBe(true);
  expect(attack.roll.attack.original).toHaveLength(team(brave).squire.attack * 2);
  expect(brave.lastTurn?.[1]?.kind).toBe('squireHit');
  const protectedCharge = squireFirst(0.95, 0.3, true);
  expect(protectedCharge.lastTurn?.[1]?.kind).toBe('intercept');
  expect(team(protectedCharge).squire.stance).toBeUndefined();
  expect(team(protectedCharge).squire.interpose).toBe(false);
});

test('Wounded Distraction halves capped Defense including Momentum and applies to enemy rolls', () => {
  const start = fight();
  team(start).squire.hp = 0;
  const down = {
    ...start,
    heroPools: { attack: 5, defense: 9 },
    classAction: { ...team(start), stacks: 2n },
  };
  expect(getBattlePools(down)).toEqual({ attack: 5, defense: 6 });
  expect(new Battle(down).canUse('standFirm')).toBe(false);
  expect(combatStatusChits(down).hero).toContainEqual(
    expect.objectContaining({ label: 'Wounded Distraction', tone: 'negative' }),
  );
  const turn = new Battle(down).resolveTurn('melee', { rng: miss });
  const hit = turn.lastTurn?.find((e) => e.kind === 'attack' && e.attacker === 'enemy');
  if (hit?.kind !== 'attack') throw Error('Missing enemy roll');
  expect(hit.roll.defense.original).toHaveLength(6);
  expect(getBattlePools({ ...down, classAction: { ...team(down), stacks: 9999n } }).defense).toBe(512);
});
test('Revival costs three, clears the penalty immediately, and preserves the once-per-fight heal', () => {
  const start = fight();
  const s = team(start).squire;
  s.hp = 0;
  s.healed = true;
  const down = { ...start, heroHp: start.maxHeroHp, classAction: { ...team(start), stacks: 4n } };
  expect(new Battle(down).canUse('standFirm')).toBe(true);
  const up = new Battle(down).resolveTurn('standFirm', { rng: miss });
  expect(team(up).stacks).toBe(1n);
  expect(team(up).squire.hp).toBe(Math.ceil(s.maxHp / 4));
  expect(s.hp).toBe(0);
  expect(up.lastTurn?.some((e) => e.kind === 'squireAttack')).toBe(false);
  expect(combatStatusChits(up).hero.some((e) => e.label === 'Wounded Distraction')).toBe(false);
  const attack = up.lastTurn?.find((e) => e.kind === 'attack' && e.attacker === 'enemy');
  if (attack?.kind !== 'attack') throw Error('Missing enemy attack');
  expect(attack.roll.defense.original).toHaveLength(start.heroPools.defense + 2);
  const next = new Battle({ ...up, heroHp: 1 }).resolveTurn('melee', { rng: hit });
  expect(next.lastTurn?.some((e) => e.kind === 'squireAttack')).toBe(true);
  expect(next.heroHp).toBe(1);
});
test('A faster knockout cannot upgrade a queued one-stack heal into a revival', () => {
  const start = fight(50);
  start.turnOrder = [{ ...start.initiative.enemy, successes: 1 }, start.initiative.hero];
  const hurt = { ...start, heroHp: 2, classAction: { ...team(start), stacks: 1n } };
  const end = new Battle(hurt).resolveTurn('standFirm', { rng: hit });
  expect(team(end).stacks).toBe(0n);
  expect(team(end).squire.hp).toBe(0);
  expect(end.heroHp).toBe(2 + Math.ceil(start.maxHeroHp * 0.15));
});
