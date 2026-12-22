import { expect, test } from 'vitest';
import { BESTIARY } from '../src/game/monsters';
import { selectWaveMonsters, rarityWaveBudget, monsterStats, MAX_WAVE } from '../src/game/waves';
import { monsterThreat, monsterAffixTier } from '../src/game/monster-rarity';
import { LootRoller, isValidVictoryLoot } from '../src/game/loot';

const budgets = [3, 4, 5, 7, 8, 10, 11, 13, 14, 16, 18, 19, 20];

test('every varied wave spends precisely its budget', () => {
  for (const wave of [...budgets.map((_, index) => index + 1), MAX_WAVE]) {
    const counts = new Set<number>();
    for (let i = 0; i < 100; i++) {
      const roster = selectWaveMonsters(wave, () => i / 100);
      expect(roster.reduce((sum, entry) => sum + monsterThreat(entry), 0)).toBe(rarityWaveBudget(wave));
      expect(rarityWaveBudget(wave)).toBe(budgets[wave - 1] ?? 20);
      expect(
        roster.every(
          (entry) => new Set(entry.affixes).size === ['common', 'rare', 'epic'].indexOf(entry.rarity),
        ),
      ).toBe(true);
      if (wave === 1) {
        expect(roster).toEqual(
          Array.from({ length: 3 }, () => ({ species: 'slime', rarity: 'common', affixes: [] })),
        );
      } else {
        expect(new Set(roster.map((entry) => entry.species)).size).toBe(roster.length);
      }
      if (wave >= 13) {
        expect(roster).toHaveLength(4);
        expect(
          roster.every((entry) => BESTIARY[entry.species].tier === 'hard' && entry.rarity === 'epic'),
        ).toBe(true);
      }
      counts.add(roster.length);
    }
    if (wave === 2) expect([...counts].sort()).toEqual([2, 3, 4]);
    if (wave >= 10 && wave <= 12) expect([...counts].sort()).toEqual([4, 5, 6]);
  }
});

test('Hard Epics scale after Wave 13 and keep fixed threat and affix tier', () => {
  const monster = selectWaveMonsters(13, () => 0)[0];
  const base = BESTIARY[monster.species];
  expect(monsterStats(monster, 13, 'rarity')).toEqual({
    maxHp: base.maxHp,
    attack: base.attack,
    defense: base.defense,
    initiative: base.initiative,
    xp: 5,
  });
  expect(monsterStats(monster, 14, 'rarity')).toEqual({
    maxHp: base.maxHp + 1,
    attack: base.attack + 1,
    defense: base.defense + 1,
    initiative: base.initiative + 1,
    xp: 5,
  });
  expect([4, 5, 8, 9, 13].map(monsterAffixTier)).toEqual([1, 2, 2, 3, 3]);
});

test('Rare and Epic monster rewards are guaranteed and Epic has the only rarity floor', () => {
  expect(new LootRoller(13, () => 0.999).monster(5, 'epic')).toMatchObject({
    gold: 65,
    gear: expect.stringContaining(':epic:'),
  });
  const rare = new LootRoller(2, () => 0).monster(2, 'rare');
  expect(rare.gear).toBe('weapon:melee:prowess:3');
  const epic = new LootRoller(13, () => 0).monster(5, 'epic');
  expect(epic.gear).toBe('weapon:melee:prowess:6:rare:aid');
  expect(isValidVictoryLoot(epic, 13, 5, 'epic')).toBe(true);
  expect(isValidVictoryLoot({ gold: 1, gear: null }, 2, 2, 'rare')).toBe(false);
  expect(isValidVictoryLoot({ gold: 1, gear: 'weapon:melee:prowess:4' }, 13, 5, 'epic')).toBe(false);
});
