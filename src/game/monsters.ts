export type MonsterTier = 'easy' | 'medium' | 'hard';
export type MonsterStats = { maxHp: number; attack: number; defense: number; initiative: number; xp: number };
export type MonsterDefinition = Omit<MonsterStats, 'xp'> & {
  name: string;
  family: 'Jelly' | 'Bandit' | 'Wolf' | 'Undead' | 'Bug' | 'Dragon';
  tier: MonsterTier;
  threat: number;
};

export const BESTIARY = {
  slime: { name: 'Slime', family: 'Jelly', tier: 'easy', threat: 1, maxHp: 4, attack: 3, defense: 4, initiative: 3 },
  ooze: { name: 'Ooze', family: 'Jelly', tier: 'medium', threat: 2, maxHp: 9, attack: 7, defense: 7, initiative: 5 },
  pudding: { name: 'Pudding', family: 'Jelly', tier: 'hard', threat: 3, maxHp: 14, attack: 9, defense: 10, initiative: 7 },
  thug: { name: 'Thug', family: 'Bandit', tier: 'easy', threat: 1, maxHp: 4, attack: 4, defense: 4, initiative: 3 },
  enforcer: { name: 'Enforcer', family: 'Bandit', tier: 'medium', threat: 2, maxHp: 7, attack: 7, defense: 7, initiative: 7 },
  raider: { name: 'Raider', family: 'Bandit', tier: 'hard', threat: 3, maxHp: 10, attack: 10, defense: 10, initiative: 10 },
  warg: { name: 'Warg', family: 'Wolf', tier: 'easy', threat: 1, maxHp: 3, attack: 3, defense: 4, initiative: 5 },
  hellhound: { name: 'Hellhound', family: 'Wolf', tier: 'medium', threat: 2, maxHp: 6, attack: 7, defense: 6, initiative: 10 },
  cerberus: { name: 'Cerberus', family: 'Wolf', tier: 'hard', threat: 3, maxHp: 8, attack: 10, defense: 8, initiative: 14 },
  zombie: { name: 'Zombie', family: 'Undead', tier: 'easy', threat: 1, maxHp: 5, attack: 2, defense: 6, initiative: 2 },
  ghoul: { name: 'Ghoul', family: 'Undead', tier: 'medium', threat: 2, maxHp: 8, attack: 6, defense: 9, initiative: 5 },
  ghast: { name: 'Ghast', family: 'Undead', tier: 'hard', threat: 3, maxHp: 11, attack: 8, defense: 13, initiative: 8 },
  fly: { name: 'Fly', family: 'Bug', tier: 'easy', threat: 1, maxHp: 4, attack: 5, defense: 3, initiative: 3 },
  bombardier: { name: 'Bombardier', family: 'Bug', tier: 'medium', threat: 2, maxHp: 7, attack: 10, defense: 5, initiative: 6 },
  mantis: { name: 'Mantis', family: 'Bug', tier: 'hard', threat: 3, maxHp: 9, attack: 14, defense: 7, initiative: 10 },
  drake: { name: 'Drake', family: 'Dragon', tier: 'easy', threat: 1, maxHp: 5, attack: 4, defense: 3, initiative: 3 },
  wyvern: { name: 'Wyvern', family: 'Dragon', tier: 'medium', threat: 2, maxHp: 7, attack: 9, defense: 5, initiative: 7 },
  wyrm: { name: 'Wyrm', family: 'Dragon', tier: 'hard', threat: 3, maxHp: 10, attack: 12, defense: 7, initiative: 11 },
} as const satisfies Record<string, MonsterDefinition>;

export type MonsterId = keyof typeof BESTIARY;

export function isMonsterId(value: unknown): value is MonsterId {
  return typeof value === 'string' && Object.hasOwn(BESTIARY, value);
}
