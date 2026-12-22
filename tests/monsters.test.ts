import { expect, test } from 'vitest';
import { BESTIARY } from '../src/game/monsters';
import { Wave } from '../src/game/waves';

test('the catalog contains the approved names, families, threat ratings, and stats', () => {
  expect(
    Object.values(BESTIARY).map(({ name, family, tier, threat, maxHp, attack, defense, initiative }) => [
      name,
      family,
      tier,
      threat,
      maxHp,
      attack,
      defense,
      initiative,
    ]),
  ).toEqual([
    ['Slime', 'Jelly', 'easy', 1, 4, 3, 4, 3],
    ['Ooze', 'Jelly', 'medium', 2, 9, 7, 7, 5],
    ['Pudding', 'Jelly', 'hard', 3, 14, 9, 10, 7],
    ['Thug', 'Bandit', 'easy', 1, 4, 4, 4, 3],
    ['Enforcer', 'Bandit', 'medium', 2, 7, 7, 7, 7],
    ['Raider', 'Bandit', 'hard', 3, 10, 10, 10, 10],
    ['Warg', 'Wolf', 'easy', 1, 3, 3, 4, 5],
    ['Hellhound', 'Wolf', 'medium', 2, 6, 7, 6, 10],
    ['Cerberus', 'Wolf', 'hard', 3, 8, 10, 8, 14],
    ['Zombie', 'Undead', 'easy', 1, 5, 2, 6, 2],
    ['Ghoul', 'Undead', 'medium', 2, 8, 6, 9, 5],
    ['Ghast', 'Undead', 'hard', 3, 11, 8, 13, 8],
    ['Fly', 'Bug', 'easy', 1, 4, 5, 3, 3],
    ['Bombardier', 'Bug', 'medium', 2, 7, 10, 5, 6],
    ['Mantis', 'Bug', 'hard', 3, 9, 14, 7, 10],
    ['Drake', 'Dragon', 'easy', 1, 5, 4, 3, 3],
    ['Wyvern', 'Dragon', 'medium', 2, 7, 9, 5, 7],
    ['Wyrm', 'Dragon', 'hard', 3, 10, 12, 7, 11],
  ]);
});

test('overflow grows all four stats without adding XP, and old Slimes retain wave scaling', () => {
  for (const [wave, bonus] of [
    [7, 0],
    [12, 0],
    [13, 1],
    [14, 2],
    [1022, 1010],
  ]) {
    expect(new Wave(wave).monsterStats('mantis', 'bestiary')).toEqual({
      maxHp: 9 + bonus,
      attack: 14 + bonus,
      defense: 7 + bonus,
      initiative: 10 + bonus,
      xp: 3,
    });
  }
  expect(new Wave(1).monsterStats('slime', 'bestiary')).toEqual({
    maxHp: 4,
    attack: 3,
    defense: 4,
    initiative: 3,
    xp: 1,
  });
  expect(new Wave(8).monsterStats('slime', 'legacy-slime')).toEqual({
    maxHp: 10,
    attack: 10,
    defense: 10,
    initiative: 10,
    xp: 8,
  });
  expect(new Wave(2).monsterStats('warg', 'bestiary').xp).toBe(1);
  expect(new Wave(4).monsterStats('ooze', 'bestiary').xp).toBe(2);
});
