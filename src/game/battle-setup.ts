import { Character } from './character';
import { emptyConsumableState, withElixir, type ConsumableState } from './consumable-effects';
import { type GearActionTiers } from './affixes';
import type {
  BattleClassAction,
  BattleBoss,
  BattleMonster,
  BattleEnemy,
  BattleState,
  CharacterData,
  Combatant,
  InitiativeResult,
} from './types';
import { freshBossEffects } from './boss-combat';
import { commonMonster } from './monster-rarity';
import {
  CLASS_DEFINITIONS,
  getClericPool,
  getNukeDamage,
  getStealthPool,
  startingResources,
  type OffensiveAction,
} from './combat-actions';
import { MAX_COMBAT_POOL, rollPool, type RandomSource } from './dice';
import { rankRound } from './battle-rules';

function createClassAction(
  character: CharacterData,
  stats: Character['stats'],
  warriorCharge: number,
  currentResources: number | undefined,
  mode: 'adventure' | 'expedition',
): BattleClassAction {
  const { resourceCapacity: maxResources } = stats;
  switch (character.classId) {
    case 'warrior':
      return {
        kind: 'momentum',
        stacks: 0n,
        currentResources: Math.min(
          maxResources,
          warriorCharge + (mode === 'expedition' ? (currentResources ?? 0) : 0),
        ),
        maxResources,
      };
    case 'wizard':
      return {
        kind: 'nuke',
        damage: getNukeDamage(character),
        reservedResources: 0,
        currentResources: mode === 'expedition' ? (currentResources ?? maxResources) : maxResources,
        maxResources,
      };
    case 'rogue':
      return {
        kind: 'exploit',
        stacks: 0n,
        currentResources: Math.max(1, currentResources ?? 0),
        maxResources,
        openingPrepareAvailable: true,
        stealthed: false,
        stealthPool: getStealthPool(character),
      };
    case 'cleric':
      return {
        kind: 'cleric',
        pool: getClericPool(character),
        smitePool: getClericPool(character, 'smite'),
        maxHp: stats.maxHp,
        maxResources,
        currentResources: currentResources ?? startingResources(maxResources),
      };
  }
}

type EncounterEnemy = (Pick<BattleMonster, 'species' | 'stats'> & Partial<BattleMonster>) | BattleBoss;

export interface BattleSetup {
  heroHp: number;
  baseCharacter: CharacterData;
  enemy: EncounterEnemy;
  rng?: RandomSource;
  currentResources?: number;
  gearActions?: GearActionTiers;
  items?: ConsumableState;
  weapon?: { offense: OffensiveAction; meleeWeapon: boolean };
  mode?: 'adventure' | 'expedition';
}

export function createBattle({
  heroHp,
  baseCharacter,
  enemy: inputEnemy,
  rng = Math.random,
  currentResources,
  gearActions = {},
  items = emptyConsumableState(),
  weapon = {
    offense: CLASS_DEFINITIONS[baseCharacter.classId].offense,
    meleeWeapon: baseCharacter.classId !== 'wizard',
  },
  mode = 'adventure',
}: BattleSetup): BattleState {
  const character = withElixir(baseCharacter, items.activeElixir);
  const { offense, meleeWeapon } = weapon;
  const battleEnemy: BattleEnemy =
    inputEnemy.kind === 'boss'
      ? inputEnemy
      : { ...commonMonster(inputEnemy.species), affixTier: 1, ...inputEnemy };
  const enemy = battleEnemy.stats;
  const affixes = battleEnemy.kind === 'boss' ? [] : battleEnemy.affixes;
  const swift = battleEnemy.kind !== 'boss' && affixes.includes('swift') ? battleEnemy.affixTier + 1 : 0;
  const rollInitiative = (combatant: Combatant, rawInitiative: number, dice: number): InitiativeResult => ({
    combatant,
    rawInitiative,
    successes: rollPool(dice, rng).successes,
  });
  const heroStats = new Character(character);
  const stats = heroStats.stats;
  const { attack, defense, initiativeDice, rawInitiative } = heroStats.combatStats(offense);
  const hero = rollInitiative('hero', rawInitiative, initiativeDice);
  const enemyOrder = rollInitiative(
    'enemy',
    enemy.initiative,
    Math.min(enemy.initiative + swift, MAX_COMBAT_POOL),
  );
  return {
    baseCharacter,
    items: { ...items, warriorCharge: 0 },
    consumed: [],
    heroPending: false,
    bossTurns: 0,
    bossEffects: freshBossEffects(),
    monsterEffects: {
      guarded: affixes.includes('guarded'),
      frenzied: false,
      regeneration: affixes.includes('regenerating') ? 'waiting' : 0,
    },
    offense,
    meleeWeapon,
    heroHp,
    enemy: battleEnemy,
    enemyHp: enemy.maxHp,
    heroPools: { attack, defense },
    classAction: createClassAction(character, stats, items.warriorCharge, currentResources, mode),
    turnOrder: rankRound({ hero, enemy: enemyOrder }),
    initiative: { hero, enemy: enemyOrder },
    activeBind: 0,
    maxHeroHp: stats.maxHp,
    gearActions,
    effects: {},
    lastTurn: null,
    result: 'active',
  };
}
