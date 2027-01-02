import { expect, test } from 'vitest';
import { Battle, createBattle } from '../src/game/battle';
import { bossStats } from '../src/game/bosses';
import { nextBossAction } from '../src/game/boss-combat';
import { createStarterCharacter } from '../src/game/character';
import { combatMotion } from '../src/view/combat-motion';
import { isNecromancer } from '../src/game/undead';
import type { CharacterData } from '../src/game/types';

const miss = () => 0;
function dragon(specialization: CharacterData['specialization']) {
  const wizard = specialization === 'necromancer' || specialization === 'archmage';
  const state = createBattle({
    baseCharacter: {
      ...createStarterCharacter(),
      classId: wizard ? 'wizard' : 'warrior',
      specialization,
      attributes: { prowess: 5, cunning: 12, resistance: 5 },
    },
    level: 10,
    heroHp: 10,
    army:
      specialization === 'necromancer'
        ? [
            { kind: 'skeleton', capacity: 2, health: [1, 1] },
            { kind: 'zombie', capacity: 1, health: [1] },
          ]
        : undefined,
    enemy: { kind: 'boss', bossId: 'black-dragon', stats: bossStats('black-dragon', 4) },
    rng: miss,
  });
  return {
    ...state,
    bossTurns: 2,
    turnOrder: [{ ...state.initiative.enemy, successes: 6 }, state.initiative.hero] as typeof state.turnOrder,
  };
}
test('Murk signals Acid Breath, then the dragon resumes its normal attacks', () => {
  const d = dragon('guardian');
  expect(nextBossAction({ ...d, bossTurns: 1 })).toBe('murk');
  expect(nextBossAction(d)).toBe('acidBreath');
  expect(nextBossAction({ ...d, bossTurns: 3 })).toBe('attack');
});
test('one breath reaches both Guardian and Squire without consuming Interpose', () => {
  const d = dragon('guardian');
  const a = d.classAction;
  if (a.kind !== 'momentum' || !a.squire) throw Error();
  a.squire.interpose = true;
  a.squire.hp = 1;
  let i = 0;
  const result = new Battle(d).resolveTurn('melee', { rng: () => (i++ < 6 ? 0.8 : 0) });
  const hero = result.lastTurn?.find((e) => e.kind === 'attack' && e.attacker === 'enemy');
  const ally = result.lastTurn?.find((e) => e.kind === 'squireHit');
  if (hero?.kind !== 'attack' || !ally) throw Error('Missing area hit');
  expect(hero.roll.attack).toBe(ally.roll.attack);
  expect(hero.roll.defense.original).toHaveLength(d.heroPools.defense);
  expect(ally.roll.defense.original).toHaveLength(a.squire.defense);
  expect(ally.fallen).toBe(true);
  expect(combatMotion(d, result.lastTurn).slice(0, 2)).toMatchObject([
    { kind: 'acid', to: 'hero' },
    { kind: 'splash', to: 'squire' },
  ]);
  expect(result.lastTurn?.some((e) => e.kind === 'intercept')).toBe(false);
  expect(a.squire.hp).toBe(1);
});
test('Acid Breath hits each living group once, spills within it and bypasses undead targeting', () => {
  const d = dragon('necromancer');
  if (!isNecromancer(d.classAction)) throw Error();
  d.classAction.host.interpose = true;
  let i = 0;
  const result = new Battle(d).resolveTurn('magic', { rng: () => (i++ < 6 ? 0.8 : 0) });
  expect(result.heroHp).toBe(3);
  expect(result.lastTurn?.filter((e) => e.kind === 'hostHit')).toMatchObject([
    { type: 'skeleton', fallen: 2 },
    { type: 'zombie', fallen: 1 },
  ]);
  expect(result.lastTurn?.some((e) => e.kind === 'servant')).toBe(false);
  if (!isNecromancer(result.classAction)) throw Error();
  expect(result.classAction.concentration).toBeCloseTo(0.3);
});
test('Shield absorbs acid before Concentration is lost', () => {
  const d = dragon('archmage');
  if (d.classAction.kind !== 'nuke') throw Error();
  d.classAction.slots.shield = 4;
  let i = 0;
  const result = new Battle(d).resolveTurn('magic', { rng: () => (i++ < 6 ? 0.8 : 0) });
  expect(result.heroHp).toBe(8);
  expect(result.classAction).toMatchObject({ concentration: 0.8 });
});

function successes(n: number) {
  return () => (n-- > 0 ? 0.8 : 0);
}
test('a penetrating hit can reduce Defense to zero', () => {
  const d = dragon('archmage');
  d.heroPools.defense = 1;
  const once = new Battle(d).resolveTurn('magic', { rng: successes(7) });
  expect(once.bossEffects.acid).toMatchObject({ penalty: 5 });
  expect(new Battle(once).pools.defense).toBe(0);
});
test('corrosion stacks even through full Shield without applying Harm', () => {
  const d = dragon('archmage');
  if (d.classAction.kind !== 'nuke') throw Error();
  d.classAction.slots.shield = 6;
  const once = new Battle(d).resolveTurn('magic', { rng: successes(6) });
  expect(once.heroHp).toBe(10);
  expect(once.bossEffects.acid).toEqual({ penalty: 1 });
  const twice = new Battle({ ...once, bossTurns: 2, turnOrder: d.turnOrder }).resolveTurn('magic', {
    rng: successes(6),
  });
  expect(twice.bossEffects.acid).toEqual({ penalty: 2 });
  expect(once.bossEffects.acid?.penalty).toBe(1);
  expect(new Battle(twice).pools.defense).toBe(d.heroPools.defense - 2);
});
test('Debt is not Health loss', () => {
  const raging = new Battle(dragon('berserker')).resolveTurn('rage');
  const next = new Battle(raging).resolveTurn('frenzy', { rng: successes(6) });
  expect(next.classAction).toMatchObject({ debt: 6 });
  expect(next.bossEffects.acid).toEqual({ penalty: 1 });
});
test('tier 2 Harm ticks twice after a single hit, once per group even with two active units', () => {
  const d = dragon('necromancer');
  if (d.enemy.kind !== 'boss' || !isNecromancer(d.classAction)) throw Error();
  d.enemy.tier = 2;
  const skeletons = d.classAction.host.groups.find((g) => g.kind === 'skeleton')!;
  for (const u of skeletons.units) u.hp = 3;
  const first = new Battle(d).resolveTurn('magic', { rng: successes(1) });
  expect(first.heroHp).toBe(7);
  expect(new Battle(first).heroStart.hp).toBe(5);
  expect(first.lastTurn?.filter((e) => e.kind === 'acidHarm' && e.target === 'skeleton')).toMatchObject([
    { damage: 2, fallen: 1, remaining: 1 },
  ]);
  const second = new Battle(first).resolveTurn('magic', { rng: miss });
  expect(second.heroHp).toBe(5);
  expect(second.bossEffects.acid).toEqual({ penalty: 1 });
  expect(second.lastTurn?.filter((e) => e.kind === 'acidHarm' && e.target === 'skeleton')).toMatchObject([
    { damage: 2, remaining: 0 },
  ]);
  expect(new Battle(second).resolveTurn('magic', { rng: miss }).heroHp).toBe(5);
});

test('a second wound refreshes Harm instead of adding a second tick per turn', () => {
  const d = dragon('guardian');
  const first = new Battle(d).resolveTurn('melee', { rng: successes(1) });
  expect(first.classAction).toMatchObject({ squire: { acid: { penalty: 1, harm: { remaining: 1 } } } });
  const second = new Battle({ ...first, bossTurns: 2, turnOrder: d.turnOrder }).resolveTurn('melee', {
    rng: successes(1),
  });
  expect(second.bossEffects.acid).toEqual({ penalty: 2, harm: { tier: 1, remaining: 1 } });
  expect(second.classAction).toMatchObject({ squire: { acid: { penalty: 2, harm: { remaining: 1 } } } });
  expect(second.lastTurn?.filter((e) => e.kind === 'acidHarm')).toHaveLength(2);
});
