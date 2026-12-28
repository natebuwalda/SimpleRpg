import { pactPreview } from '../src/view/pact-menu';
import { test, expect } from 'vitest';
import { Battle, createBattle } from '../src/game/battle';
import { createStarterCharacter } from '../src/game/character';
import { classActions } from '../src/game/combat-actions';
import { isPathFor } from '../src/game/specialization';
const hero = {
  ...createStarterCharacter(),
  classId: 'cleric' as const,
  specialization: 'cultist' as const,
  attributes: { prowess: 12, cunning: 4, resistance: 4 },
  skills: { ...createStarterCharacter().skills, willpower: 5, arcana: 4, magic: 3 },
};
const miss = () => 0;
function start(heroHp = 16, currentResources = 0, initiative = 0) {
  return createBattle({
    heroHp,
    baseCharacter: hero,
    currentResources,
    rng: miss,
    weapon: { offense: 'magic', meleeWeapon: false },
    enemy: { species: 'slime', stats: { attack: 5, defense: 5, maxHp: 80, initiative, xp: 1 } },
  });
}
function sign(amount: number, hp = 16) {
  return new Battle(start(hp)).resolveTurn('ruin', { amount, rng: miss });
}
test('Cultist trades cleric spells for pacts with shared Willpower capacity', () => {
  expect(isPathFor('cleric', 'cultist')).toBe(true);
  expect(classActions(hero)).toContain('absolution');
  const battle = new Battle(sign(4));
  for (const c of ['heal', 'smite', 'balance', 'prayer', 'judgment'] as const)
    expect(battle.canUse(c)).toBe(false);
  expect(battle.canUse('dread', 2)).toBe(true);
  expect(battle.canUse('dread', 3)).toBe(false);
  for (const n of [-1, 0, 0.5, NaN, Infinity]) expect(battle.canUse('hunger', n)).toBe(false);
  expect(battle.canUse('ruin', 4)).toBe(false);
});
test('adjusting and dismissing one pact charges only the new total, preserving the others', () => {
  const s = sign(2);
  expect(s.heroHp).toBe(14);
  const t = new Battle(s).resolveTurn('dread', { amount: 1, rng: miss });
  expect(t.heroHp).toBe(11);
  const u = new Battle(t).resolveTurn('ruin', { amount: 1, rng: miss });
  expect(u.heroHp).toBe(9);
  const v = new Battle(u).resolveTurn('ruin', { amount: 0, rng: miss });
  expect(v.heroHp).toBe(8);
  expect(new Battle(v).pools.attack).toBe(15);
  expect(new Battle(v).resolveTurn('magic', { rng: miss }).heroHp).toBe(7);
});
test('Aid and pact upkeep preserve excess shrine Health until it is spent', () => {
  const state = sign(2, 24);
  const battle = new Battle({ ...state, effects: { aid: { tier: 3, remaining: 1 } } });
  expect(battle.heroStart).toMatchObject({ hp: 22, aid: 0 });
  expect(pactPreview(battle.state)).toContain('22 HP −2 upkeep → 20 HP');
  const next = battle.resolveTurn('magic', { rng: miss });
  expect(next.heroHp).toBe(20);
  expect(next.lastTurn).toContainEqual(
    expect.objectContaining({ kind: 'affixTick', affix: 'aid', amount: 0 }),
  );
});
test('Aid resolves before lethal upkeep, including exact zero', () => {
  const s = sign(4, 6);
  const b = new Battle({ ...s, effects: { aid: { tier: 2, remaining: 1 } } });
  const death = b.resolveTurn('magic', { rng: miss });
  expect(death.result).toBe('defeat');
  expect(death.heroHp).toBe(0);
  expect(death.lastTurn?.at(-1)).toMatchObject({ kind: 'sacrifice', fatal: true });
  expect(
    new Battle({ ...s, effects: { aid: { tier: 3, remaining: 1 } } }).resolveTurn('magic', { rng: miss })
      .heroHp,
  ).toBe(1);
});
test('Absolution cancels payment, heals, restores Devotion and releases all pacts', () => {
  const safe = new Battle(sign(4, 5)).resolveTurn('absolution', { rng: miss });
  expect(safe.heroHp).toBe(5);
  expect(safe.classAction.currentResources).toBe(8);
  expect(new Battle(safe).pools.attack).toBe(15);
  expect(new Battle(safe).canUse('absolution')).toBe(false);
});
test('Blood Offering costs Health, lowers Devotion and can be fatal', () => {
  const s = new Battle(start(4, 4)).resolveTurn('bloodOffering', { rng: miss });
  expect(s.heroHp).toBe(3);
  expect(s.classAction.currentResources).toBe(2);
  expect(new Battle(start(1, 4)).resolveTurn('bloodOffering', { rng: miss }).result).toBe('defeat');
  expect(new Battle(start()).canUse('bloodOffering')).toBe(false);
});
test('Ruin favors low Devotion and only enhances magic', () => {
  const low = sign(1);
  const high = new Battle(start(16, 8)).resolveTurn('ruin', { amount: 1, rng: miss });
  expect(new Battle(low).pools.attack).toBe(21);
  expect(new Battle(high).pools.attack).toBe(18);
  expect(new Battle({ ...low, offense: 'melee' }).pools.attack).toBe(15);
});
test('Torment rolls against Defense, Dread and Corruption weaken opposing pools', () => {
  const s = new Battle(start()).resolveTurn('torment', { amount: 1, rng: miss });
  expect(s.lastTurn).toContainEqual(expect.objectContaining({ kind: 'torment', damage: 0 }));
  const t = new Battle(s).resolveTurn('corruption', { amount: 1, rng: miss });
  const u = new Battle(t).resolveTurn('dread', { amount: 1, rng: miss });
  expect(u.lastTurn).toContainEqual(
    expect.objectContaining({
      kind: 'torment',
      roll: expect.objectContaining({ defense: expect.objectContaining({ original: [1, 1] }) }),
    }),
  );
  expect(u.lastTurn).toContainEqual(
    expect.objectContaining({
      kind: 'attack',
      roll: expect.objectContaining({ attack: expect.objectContaining({ original: [1, 1] }) }),
    }),
  );
});
test('Hunger restores only actual Health taken after Guarded and never covers lethal upkeep', () => {
  const s = new Battle(start(8)).resolveTurn('hunger', { amount: 1, rng: miss });
  const target = { ...s, enemyHp: 1, monsterEffects: { ...s.monsterEffects, guarded: true } };
  expect(new Battle(target).resolveTurn('magic', { rng: () => 0.75 }).heroHp).toBe(7);
  expect(new Battle({ ...target, heroHp: 1 }).resolveTurn('magic', { rng: () => 0.75 }).result).toBe(
    'defeat',
  );
});
test('a faster enemy can cause a shortfall but an enemy kill is not a pact death', () => {
  const fast = start(4, 0, 99);
  let n = 0;
  const t = new Battle(fast).resolveTurn('ruin', { amount: 2, rng: () => (n++ < 2 ? 0.75 : 0) });
  expect(t.lastTurn?.at(-1)).toMatchObject({ kind: 'sacrifice', fatal: true });
  n = 0;
  const killed = new Battle(fast).resolveTurn('ruin', { amount: 2, rng: () => (n++ < 5 ? 0.75 : 0) });
  expect(killed.lastTurn?.at(-1)).toMatchObject({ kind: 'attack', attacker: 'enemy' });
});

test('escape pays the last debt and clears the pacts', () => {
  const s = new Battle(sign(2)).resolveTurn('run', { rng: miss, mode: 'expedition' });
  expect(s.result).toBe('escaped');
  expect(s.heroHp).toBe(12);
  expect(new Battle(s).pools.attack).toBe(15);
});
test('potion use is after upkeep and cannot save a fatal contract', () => {
  const id = 'health-potion:common:1';
  const s = sign(2);
  const full = { ...s, heroHp: s.maxHeroHp, items: { ...s.items, consumables: { [id]: 1 } } };
  const potion = { type: 'useItem', item: id } as const;
  const used = new Battle(full).resolveTurn(potion, { rng: miss });
  expect(used.consumed).toEqual([id]);
  expect(used.heroHp).toBeGreaterThan(14);
  const death = new Battle({ ...full, heroHp: 2 }).resolveTurn(potion, { rng: miss });
  expect(death.result).toBe('defeat');
  expect(death.consumed).toEqual([]);
});
test('Ruin requires Magic, other Pacts remain available to melee builds', () => {
  const b = new Battle({ ...start(), offense: 'melee', meleeWeapon: true });
  expect(b.canUse('ruin', 1)).toBe(false);
  expect(b.canUse('torment', 1)).toBe(true);
});
test('a surviving Cultist pays on signing and Torment can immediately win', () => {
  const s = new Battle({ ...start(), enemyHp: 1 }).resolveTurn('torment', { amount: 1, rng: () => 0.75 });
  expect(s.result).toBe('victory');
  expect(s.heroHp).toBe(15);
});
