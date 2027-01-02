import { expect, test } from 'vitest';
import { Battle, createBattle } from '../src/game/battle';
import { bossStats } from '../src/game/bosses';
import { nextBossAction } from '../src/game/boss-combat';
import { createStarterCharacter } from '../src/game/character';
import { isNecromancer } from '../src/game/undead';
import type { CharacterData } from '../src/game/types';

const miss = () => 0;
function scorpion(specialization: CharacterData['specialization']) {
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
    enemy: { kind: 'boss', bossId: 'toxic-scorpion', stats: bossStats('toxic-scorpion', 4) },
    rng: miss,
  });
  return {
    ...state,
    bossTurns: 1,
    turnOrder: [{ ...state.initiative.enemy, successes: 6 }, state.initiative.hero] as typeof state.turnOrder,
  };
}

test('Spray shares a half-sized attack, bypasses Interpose and refreshes blocked Venom independently', () => {
  const s = scorpion('guardian');
  if (s.classAction.kind !== 'momentum' || !s.classAction.squire) throw Error();
  s.classAction.squire.interpose = true;
  s.bossEffects.venom = { stacks: 1, remaining: 1 };
  const result = new Battle(s).resolveTurn('melee', { rng: () => 0.8 });
  const hero = result.lastTurn?.find((e) => e.kind === 'attack' && e.attacker === 'enemy');
  const ally = result.lastTurn?.find((e) => e.kind === 'squireHit');
  if (hero?.kind !== 'attack' || !ally) throw Error();
  expect(hero.roll.attack.original).toHaveLength(Math.ceil(s.enemy.stats.attack / 2));
  expect(ally.roll.attack).toBe(hero.roll.attack);
  expect(hero.roll.damage).toBe(0);
  expect(result.lastTurn?.filter((e) => e.kind === 'bossVenomApplied')).toMatchObject([
    { target: 'hero', stacks: 2 },
    { target: 'squire', stacks: 1 },
  ]);
  expect(result.bossEffects.venom).toEqual({ stacks: 2, remaining: 2 });
  expect(s.bossEffects.venom).toEqual({ stacks: 1, remaining: 1 });
  expect(result.lastTurn?.some((e) => e.kind === 'intercept')).toBe(false);
});
test('a blocked normal attack and a missed Spray apply no Venom', () => {
  const s = scorpion('archmage');
  s.heroPools.defense = 30;
  const blocked = new Battle({ ...s, bossTurns: 0 }).resolveTurn('magic', { rng: () => 0.8 });
  expect(blocked.bossEffects.venom).toBeUndefined();
  const sprayed = new Battle(s).resolveTurn('magic', { rng: miss });
  expect(sprayed.bossEffects.venom).toBeUndefined();
});
test('Burrow blocks attacks but permits raising casualties. Group Venom spills only once.', () => {
  const s = scorpion('necromancer');
  if (!isNecromancer(s.classAction)) throw Error();
  const skeletons = s.classAction.host.groups.at(0)!;
  skeletons.venom = { stacks: 2, remaining: 3 };
  s.classAction.host.groups.at(1)!.units.at(0)!.hp = 0;
  s.bossTurns = 2;
  const battle = new Battle(s);
  expect(battle.canUse('magic')).toBe(false);
  expect(battle.canUse('wait')).toBe(true);
  const raised = battle.resolveTurn('raiseDead', { slot: 'zombie', rng: miss });
  expect(raised.lastTurn?.filter((e) => e.kind === 'bossVenomTick')).toMatchObject([
    { target: 'skeleton', damage: 2, fallen: 2 },
  ]);
  expect(raised.lastTurn).toContainEqual(expect.objectContaining({ kind: 'raiseDead', count: 1 }));
  expect(raised.lastTurn?.some((e) => e.kind === 'servant')).toBe(false);
  expect(raised.bossEffects.burrowed).toBe(true);
  expect(nextBossAction(raised)).toBe('impale');
  expect(new Battle(raised).canUse('magic')).toBe(true);
});
test('Impale ignores Defense, spends remaining Venom only on a failed tier check and emerges before slower attacks', () => {
  const s = scorpion('archmage');
  if (s.enemy.kind !== 'boss') throw Error();
  s.enemy.tier = 3;
  s.heroPools.defense = 100;
  s.bossTurns = 3;
  s.bossEffects.burrowed = true;
  s.bossEffects.venom = { stacks: 2, remaining: 3 };
  const battle = new Battle(s);
  expect(battle.canUse('wait')).toBe(false);
  const hit = battle.resolveTurn('magic', { rng: miss });
  expect(hit.heroHp).toBe(5);
  expect(hit.bossEffects.venom).toBeUndefined();
  expect(hit.bossEffects.burrowed).toBe(false);
  expect(nextBossAction(hit)).toBe('attack');
  const dodge = battle.resolveTurn('magic', { rng: () => 0.8 });
  expect(dodge.heroHp).toBe(8);
  expect(dodge.bossEffects.venom).toEqual({ stacks: 2, remaining: 2 });
});
test('a faster hero strikes before Burrow and can Wait for Impale', () => {
  const s = scorpion('archmage');
  s.bossTurns = 2;
  s.turnOrder = [s.initiative.hero, s.initiative.enemy];
  const hidden = new Battle(s).resolveTurn('magic', { rng: miss });
  expect(hidden.bossEffects.burrowed).toBe(true);
  expect(new Battle(hidden).canUse('magic')).toBe(false);
  const back = new Battle(hidden).resolveTurn('wait', { rng: miss });
  expect(back.lastTurn?.map((e) => e.kind)).toEqual(['wait', 'emerge', 'impale']);
  expect(new Battle(back).canUse('magic')).toBe(true);
});
