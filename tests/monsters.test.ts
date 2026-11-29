import { expect, test } from 'vitest';
import { BESTIARY } from '../src/game/monsters';
import { monsterStats } from '../src/game/waves';

test('the catalog contains the approved names, families, threat ratings, and stats', () => {
  expect(Object.values(BESTIARY).map(({ name, family, tier, threat, maxHp, attack, defense, initiative }) =>
    [name, family, tier, threat, maxHp, attack, defense, initiative])).toEqual([
    ['Slime', 'Jelly', 'easy', 1, 3, 3, 3, 3],
    ['Ooze', 'Jelly', 'medium', 2, 7, 5, 5, 3],
    ['Pudding', 'Jelly', 'hard', 3, 12, 7, 8, 5],
    ['Thug', 'Bandit', 'easy', 1, 3, 4, 3, 3],
    ['Enforcer', 'Bandit', 'medium', 2, 5, 5, 5, 5],
    ['Raider', 'Bandit', 'hard', 3, 8, 8, 8, 8],
    ['Warg', 'Wolf', 'easy', 1, 2, 3, 3, 5],
    ['Hellhound', 'Wolf', 'medium', 2, 4, 5, 4, 8],
    ['Cerberus', 'Wolf', 'hard', 3, 6, 8, 6, 12],
    ['Zombie', 'Undead', 'easy', 1, 4, 2, 5, 2],
    ['Ghoul', 'Undead', 'medium', 2, 6, 4, 7, 3],
    ['Ghast', 'Undead', 'hard', 3, 9, 6, 11, 6],
    ['Fly', 'Bug', 'easy', 1, 3, 5, 2, 3],
    ['Bombardier', 'Bug', 'medium', 2, 5, 8, 3, 4],
    ['Mantis', 'Bug', 'hard', 3, 7, 12, 5, 8],
    ['Drake', 'Dragon', 'easy', 1, 4, 4, 2, 3],
    ['Wyvern', 'Dragon', 'medium', 2, 5, 7, 3, 5],
    ['Wyrm', 'Dragon', 'hard', 3, 8, 10, 5, 9],
  ]);
});

test('overflow grows all four stats without adding XP, and old Slimes retain wave scaling', () => {
  for (const [wave, bonus] of [[7, 0], [12, 0], [13, 1], [14, 2], [1022, 1010]]) {
    expect(monsterStats('mantis', wave, 'bestiary')).toEqual({
      maxHp: 7 + bonus, attack: 12 + bonus, defense: 5 + bonus, initiative: 8 + bonus, xp: 3,
    });
  }
  expect(monsterStats('slime', 8, 'legacy-slime')).toEqual({ maxHp: 10, attack: 10, defense: 10, initiative: 10, xp: 8 });
  expect(monsterStats('warg', 2, 'bestiary').xp).toBe(1);
  expect(monsterStats('ooze', 4, 'bestiary').xp).toBe(2);
});
