import { expect, test, vi } from 'vitest';
import { getBattlePools } from '../src/game/battle';
import { createSlimeBattle as createBattle } from './fixtures';
import { createStarterCharacter } from '../src/game/character';
import { MAX_COMBAT_POOL } from '../src/game/dice';
import { createEquipment, EQUIPMENT_CATALOG, getEquippedCombatStats, tierForWave } from '../src/game/equipment';

const starter = createStarterCharacter();

test('catalog has the twelve approved items and full tiers unlock at waves 4 and 8', () => {
  expect(Object.entries(EQUIPMENT_CATALOG).map(([id, item]) => [id, item.label, item.tier, item.slot, item.bonuses])).toEqual([
    ['t1-weapon-1', 'Tier 1 Weapon 1', 1, 'weapon', { attack: 1 }],
    ['t1-weapon-2', 'Tier 1 Weapon 2', 1, 'weapon', { defense: 1 }],
    ['t1-armor-1', 'Tier 1 Armor 1', 1, 'armor', { initiative: 1 }],
    ['t1-armor-2', 'Tier 1 Armor 2', 1, 'armor', { defense: 1 }],
    ['t2-weapon-1', 'Tier 2 Weapon 1', 2, 'weapon', { initiative: 2 }],
    ['t2-weapon-2', 'Tier 2 Weapon 2', 2, 'weapon', { attack: 1, initiative: 1 }],
    ['t2-armor-1', 'Tier 2 Armor 1', 2, 'armor', { defense: 2 }],
    ['t2-armor-2', 'Tier 2 Armor 2', 2, 'armor', { defense: 1, initiative: 1 }],
    ['t3-weapon-1', 'Tier 3 Weapon 1', 3, 'weapon', { attack: 2 }],
    ['t3-weapon-2', 'Tier 3 Weapon 2', 3, 'weapon', { defense: 2 }],
    ['t3-armor-1', 'Tier 3 Armor 1', 3, 'armor', { initiative: 2, defense: 1 }],
    ['t3-armor-2', 'Tier 3 Armor 2', 3, 'armor', { defense: 3 }],
  ]);
  expect([1, 3, 4, 7, 8, 1022].map(tierForWave)).toEqual([1, 1, 2, 2, 3, 3]);
  expect(createEquipment()).toEqual({ unlockedTier: 1, weapon: null, armor: null });
});

test('gear boosts the standard rolls and leaves class-action formulas intact', () => {
  const loadout = { weapon: 't1-weapon-1', armor: 't1-armor-1' } as const;
  expect(getEquippedCombatStats(starter, { weapon: 't3-weapon-2', armor: 't3-armor-2' }).defense).toBe(9);
  const warrior = createBattle(5, starter, 1, () => 0, 0, loadout);
  expect(warrior).toMatchObject({ heroPools: { attack: 6, defense: 4 } });
  const wizard = createBattle(5, { ...starter, classId: 'wizard' }, 1, () => 0, 0, loadout);
  expect(wizard).toMatchObject({ heroPools: { attack: 5, defense: 4 }, classAction: { damage: 4, maxResources: 5 } });
  const cleric = createBattle(5, { ...starter, classId: 'cleric' }, 1, () => 0, 3, loadout);
  expect(cleric.classAction).toMatchObject({ pool: 3, maxHp: 5, currentResources: 3 });
});

test('equipment changes initiative dice and the raw initiative tiebreaker', () => {
  expect(createBattle(5, starter, 5, () => 0).turnOrder[0].combatant).toBe('enemy');
  const rng = vi.fn(() => 0);
  const battle = createBattle(5, starter, 5, rng, 0, { weapon: null, armor: 't3-armor-1' });
  expect(battle.turnOrder[0]).toEqual({ combatant: 'hero', rawInitiative: 8, successes: 0 });
  expect(rng).toHaveBeenCalledTimes(15);
});

test('gear and Momentum respect the dice cap, while initiative ties use the raw score', () => {
  const veteran = { ...starter, skills: { ...starter.skills, combat: 1020 }, attributes: { ...starter.attributes, cunning: 1022 } };
  const stats = getEquippedCombatStats(veteran, { weapon: 't3-weapon-1', armor: 't3-armor-1' });
  expect(stats).toEqual({ attack: 1024, defense: 1023, initiativeDice: 1024, rawInitiative: 1027 });
  const rng = vi.fn(() => 0);
  const battle = createBattle(5, veteran, 1022, rng, 0, { weapon: 't3-weapon-1', armor: 't3-armor-1' });
  expect(rng).toHaveBeenCalledTimes(MAX_COMBAT_POOL * 2);
  expect(battle.turnOrder[0]).toMatchObject({ combatant: 'hero', rawInitiative: 1027 });
  if (battle.classAction.kind !== 'momentum') throw Error('Expected Momentum');
  expect(getBattlePools({ ...battle, classAction: { ...battle.classAction, stacks: 2n } })).toEqual({ attack: 1024, defense: 1024 });
});
