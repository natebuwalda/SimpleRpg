import { expect, test } from 'vitest';
import { Battle, createBattle } from '../src/game/battle';
import { createStarterCharacter } from '../src/game/character';
import { classActions } from '../src/game/combat-actions';
import { isPathFor } from '../src/game/specialization';
const miss = () => 0;
const hero = {
  ...createStarterCharacter(),
  classId: 'cleric' as const,
  specialization: 'priest' as const,
  attributes: { prowess: 8, resistance: 4, cunning: 4 },
  skills: { ...createStarterCharacter().skills, arcana: 8, medicine: 4 },
};
function start(currentResources: number, attack = 0, defense = 0) {
  return createBattle({
    heroHp: 4,
    baseCharacter: hero,
    currentResources,
    rng: miss,
    enemy: { species: 'slime', stats: { maxHp: 60, attack, defense, initiative: 0, xp: 1 } },
  });
}
function hits(count: number) {
  return () => (count-- > 0 ? 0.75 : 0);
}
test('only a Priest can use Prayer, Divine Light and miracles', () => {
  expect(isPathFor('cleric', 'priest')).toBe(true);
  expect(classActions(hero)).toEqual([
    'prayer',
    'divineLight',
    'restoration',
    'divineWrath',
    'deliverance',
    'divineIntervention',
  ]);
  const battle = new Battle(start(4));
  for (const cmd of ['heal', 'smite', 'balance', 'judgment'] as const) expect(battle.canUse(cmd)).toBe(false);
  const other = createBattle({
    baseCharacter: { ...hero, specialization: 'hierophant' },
    heroHp: 4,
    enemy: start(8).enemy,
    rng: miss,
  });
  expect(new Battle(other).canUse('prayer')).toBe(false);
  expect(new Battle(other).canUse('divineWrath')).toBe(false);
});
test('Prayer rebuilds from empty and caps at maximum', () => {
  for (const [before, after] of [
    [0, 2],
    [7, 8],
  ] as const) {
    const result = new Battle(start(before)).resolveTurn('prayer', { rng: miss });
    expect(result.heroHp).toBe(5);
    expect(result.classAction.currentResources).toBe(after);
  }
});
test('Divine Light is free, scales with Devotion and respects Defense', () => {
  for (const [d, power] of [
    [0, 3],
    [4, 4],
    [8, 6],
  ] as const) {
    const s = new Battle(start(d, 0, 2)).resolveTurn('divineLight', { rng: hits(2) });
    expect(s.enemyHp).toBe(60 - power + 2);
    expect(s.classAction.currentResources).toBe(d);
  }
});
test('Wrath uses pre-cost power, then weakens Sanctuary before the enemy attacks', () => {
  const s = new Battle(start(8, 3)).resolveTurn('divineWrath', { rng: hits(3) });
  expect(s.enemyHp).toBe(48);
  expect(s.classAction.currentResources).toBe(4);
  expect(s.lastTurn).toContainEqual(
    expect.objectContaining({
      kind: 'sanctuary',
      roll: expect.objectContaining({ original: Array(2).fill(1) }),
    }),
  );
  expect(s.heroHp).toBe(1);
});
test('Sanctuary blocks remaining damage per success and never heals', () => {
  const s = new Battle(start(8, 3)).resolveTurn('divineLight', { rng: () => 0.75 });
  expect(s.heroHp).toBe(4);
  const t = new Battle({ ...start(8, 3), heroPools: { attack: 1, defense: 0 } }).resolveTurn('divineLight', {
    rng: hits(5),
  });
  expect(t.heroHp).toBe(3);
});
test('Restoration checks affordability and heals from pre-cost power', () => {
  expect(new Battle(start(3)).canUse('restoration')).toBe(false);
  const s = new Battle(start(8)).resolveTurn('restoration', { rng: miss });
  expect(s.heroHp).toBe(12);
  expect(s.classAction.currentResources).toBe(4);
});
test('Deliverance cleanses remaining venom, Petrification and protects against one attack', () => {
  const state = start(8, 3);
  const s = new Battle({
    ...state,
    bossEffects: { ...state.bossEffects, venom: { stacks: 1, remaining: 2 }, petrification: 3 },
  }).resolveTurn('deliverance', { rng: hits(3) });
  expect(s.bossEffects.venom).toBeUndefined();
  expect(s.bossEffects.petrification).toBe(0);
  expect(s.heroHp).toBe(3);
  expect(s.classAction.currentResources).toBe(6);
  expect(new Battle(s).resolveTurn('divineLight', { rng: hits(3) }).result).toBe('defeat');
});
test('Intervention survives one lethal hit only and cannot stack', () => {
  const s = new Battle(start(8, 5)).resolveTurn('divineIntervention', { rng: miss });
  expect(s.classAction.currentResources).toBe(2);
  expect(
    new Battle({ ...s, classAction: { ...s.classAction, currentResources: 8 } }).canUse('divineIntervention'),
  ).toBe(false);
  const t = new Battle(s).resolveTurn('divineLight', { rng: hits(5) });
  expect(t.heroHp).toBe(1);
  expect(new Battle(t).resolveTurn('divineLight', { rng: hits(5) }).result).toBe('defeat');
});

test('Intervention saves against lethal venom before the action and is consumed', () => {
  const s = new Battle(start(8)).resolveTurn('divineIntervention', { rng: miss });
  const poisoned = { ...s, heroHp: 1, bossEffects: { ...s.bossEffects, venom: { stacks: 1, remaining: 2 } } };
  const b = new Battle(poisoned);
  expect(b.heroStart.hp).toBe(1);
  const t = b.resolveTurn('divineLight', { rng: miss });
  expect(t.heroHp).toBe(1);
  expect(t.lastTurn).toContainEqual({ kind: 'miracleTriggered', command: 'divineIntervention' });
  expect(new Battle(t).resolveTurn('prayer', { rng: miss }).result).toBe('defeat');
});
test('Growth enables a miracle, Guarded still absorbs its damage', () => {
  const s = start(3);
  const b = new Battle({
    ...s,
    effects: { growth: { remaining: 1, tier: 1 } },
    monsterEffects: { ...s.monsterEffects, guarded: true },
  });
  expect(b.canUse('divineWrath')).toBe(true);
  const t = b.resolveTurn('divineWrath', { rng: miss });
  expect(t.classAction.currentResources).toBe(0);
  expect(t.enemyHp).toBe(54);
});
