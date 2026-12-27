import { expect, test } from 'vitest';
import { Battle, createBattle } from '../src/game/battle';
import { createStarterCharacter } from '../src/game/character';
import { classActions } from '../src/game/combat-actions';
import { isPathFor } from '../src/game/specialization';
import { SKILL_DESCRIPTIONS } from '../src/game/skills';

const hero = {
  ...createStarterCharacter(),
  classId: 'cleric' as const,
  specialization: 'paladin' as const,
  attributes: { prowess: 6, cunning: 4, resistance: 4 },
  skills: { ...createStarterCharacter().skills, diplomacy: 2 },
};
const miss = () => 0;
function start(currentResources: number, initiative = 0) {
  return createBattle({
    heroHp: 5,
    baseCharacter: hero,
    currentResources,
    rng: miss,
    enemy: { species: 'slime', stats: { attack: 3, defense: 3, maxHp: 40, initiative, xp: 1 } },
  });
}
test('Paladin replaces Cleric spells with melee actions and uses Diplomacy', () => {
  expect(isPathFor('cleric', 'paladin')).toBe(true);
  expect(SKILL_DESCRIPTIONS.diplomacy).toContain('Paladin');
  expect(classActions(hero)).toEqual(['consecrate', 'desecrate', 'judgment', 'domination']);
  const s = start(6);
  for (const cmd of ['heal', 'smite', 'balance', 'domination'] as const)
    expect(new Battle(s).canUse(cmd)).toBe(false);
  expect(new Battle({ ...s, meleeWeapon: false, offense: 'magic' }).canUse('consecrate')).toBe(false);
  expect(new Battle(start(4)).canUse('judgment')).toBe(false);
});
test('hybrid moves through midpoint on misses and stops at both limits', () => {
  let s = start(8);
  for (const d of [6, 4, 2, 0, 0]) {
    s = new Battle(s).resolveTurn('desecrate', { rng: miss });
    expect(s.classAction.currentResources).toBe(d);
  }
  for (const d of [2, 4, 6, 8, 8]) {
    s = new Battle(s).resolveTurn('consecrate', { rng: miss });
    expect(s.classAction.currentResources).toBe(d);
  }
});
test.each([
  [8, 6, 10, 8, 3, 3],
  [6, 3, 10, 8, 3, 3],
  [0, 7, 8, 6, 1, 1],
  [2, 3, 8, 6, 1, 1],
])(
  'at %i Devotion one roll modifies both sides before a fast enemy acts',
  (d, size, attack, incoming, enemyAttack, enemyDefense) => {
    let count = 0;
    const s = new Battle(start(d, 99)).resolveTurn('melee', { rng: () => (count++ < 2 ? 0.75 : 0) });
    expect(s.lastTurn).toMatchObject([
      {
        kind: 'presence',
        roll: {
          original: Array(size)
            .fill(1)
            .map((_, i) => (i < 2 ? 8 : 1)),
          successes: 2,
        },
      },
      {
        kind: 'attack',
        attacker: 'enemy',
        roll: {
          attack: { original: Array(enemyAttack).fill(1) },
          defense: { original: Array(incoming).fill(1) },
        },
      },
      {
        kind: 'attack',
        attacker: 'hero',
        roll: {
          attack: { original: Array(attack).fill(1) },
          defense: { original: Array(enemyDefense).fill(1) },
        },
      },
    ]);
  },
);
test('Judgment spends a step and boosts the melee roll even on a miss', () => {
  const s = new Battle(start(8)).resolveTurn('judgment', { rng: miss });
  expect(s.lastTurn?.[1]).toMatchObject({
    kind: 'attack',
    roll: { attack: { original: Array(12).fill(1) } },
  });
  expect(s.classAction.currentResources).toBe(6);
});
test('Domination heals only actual health taken after Guarded', () => {
  const initial = start(0);
  const s = { ...initial, enemyHp: 1, monsterEffects: { ...initial.monsterEffects, guarded: true } };
  expect(new Battle(s).resolveTurn('domination', { rng: miss }).heroHp).toBe(5);
  const win = new Battle(s).resolveTurn('domination', { rng: () => 0.75 });
  expect(win.heroHp).toBe(6);
  expect(win.classAction.currentResources).toBe(2);
});

test('odd capacity starts neutral and a partial step cannot cross the midpoint', () => {
  const s = start(6);
  if (s.classAction.kind !== 'cleric') throw Error();
  const odd = { ...s, classAction: { ...s.classAction, maxResources: 9 } };
  const result = new Battle(odd).resolveTurn('judgment', { rng: miss });
  expect(result.classAction.currentResources).toBe(5);
  expect(result.lastTurn?.[1]).toMatchObject({
    kind: 'attack',
    roll: { attack: { original: Array(10).fill(1) } },
  });
  const next = new Battle(result).resolveTurn('desecrate', { rng: miss });
  expect(next.lastTurn?.some((e) => e.kind === 'presence')).toBe(false);
  expect(next.classAction.currentResources).toBe(3);
});
test('Presence and boosted attack pools retain the dice cap', () => {
  const s = start(8);
  const large = { ...s, baseCharacter: { ...hero, skills: { ...hero.skills, diplomacy: 1000 } } };
  const result = new Battle(large).resolveTurn('judgment', { rng: () => 0.75 });
  const [presence, attack] = result.lastTurn!;
  expect(presence?.kind === 'presence' && presence.roll.original.length).toBe(1024);
  expect(attack?.kind === 'attack' && attack.roll.attack.original.length).toBe(1024);
});
