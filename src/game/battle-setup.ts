import { muster, UNDEAD, armyCost, type Army } from './undead';
import { isRoguePath, isClericPath, isWarriorPath, isWizardPath } from './specialization';
import { emptyPreparations } from './preparation';
import { Character, wildSenses } from './character';
import { Consumables, withElixir, type ConsumableState } from './consumable-effects';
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
        ...(isWarriorPath(character.specialization) && { path: character.specialization }),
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
        ...(isWizardPath(character.specialization) && { path: character.specialization }),
        damage: getNukeDamage(character),
        concentration: 1,
        slots: emptyPreparations(),
        currentResources: mode === 'expedition' ? (currentResources ?? maxResources) : maxResources,
        maxResources,
      };
    case 'rogue':
      return {
        kind: 'exploit',
        ...(isRoguePath(character.specialization) && { path: character.specialization }),
        stacks: 0n,
        currentResources: Math.max(1, currentResources ?? 0),
        maxResources,
        openingPrepareAvailable: !character.specialization || character.specialization === 'masterThief',
        stealthed: false,
        stealthPool: getStealthPool(character),
      };
    case 'cleric':
      return {
        kind: 'cleric',
        ...(isClericPath(character.specialization) && {
          path: character.specialization,
        }),
        ...(character.specialization === 'cultist' && {
          pacts: {
            ranks: {},
            capacity: 1 + character.skills.willpower,
            arcana: character.skills.arcana,
          },
        }),
        pool: getClericPool(character),
        smitePool: getClericPool(character, 'smite'),
        maxHp: stats.maxHp,
        maxResources,
        currentResources: currentResources ?? startingResources(maxResources),
      };
  }
}

type EncounterEnemy = (Pick<BattleMonster, 'species' | 'stats'> & Partial<BattleMonster>) | BattleBoss;

interface BattleSetup {
  level?: number;
  heroHp: number;
  baseCharacter: CharacterData;
  enemy: EncounterEnemy;
  rng?: RandomSource;
  currentResources?: number;
  army?: Army;
  bankedMomentum?: string;
  gearActions?: GearActionTiers;
  items?: ConsumableState;
  weapon?: { tier?: number; offense: OffensiveAction; meleeWeapon: boolean };
  mode?: 'adventure' | 'expedition';
}

export function createBattle({ rng = Math.random, ...setup }: BattleSetup): BattleState {
  return new BattleFactory(rng).create(setup);
}

class BattleFactory {
  constructor(private readonly rng: RandomSource) {}

  private initiative(combatant: Combatant, rawInitiative: number, dice: number): InitiativeResult {
    return { combatant, rawInitiative, successes: rollPool(dice, this.rng).successes };
  }

  private prepareHost(classAction: BattleClassAction, character: CharacterData, army?: Army) {
    if (classAction.kind === 'nuke' && classAction.path === 'necromancer') {
      const host = muster(
        army ?? [],
        character,
        Math.min(classAction.currentResources, classAction.damage),
        this.rng,
      );
      classAction.host = host;
      classAction.currentResources -= armyCost(host);
      for (const g of host.groups) classAction.slots[g.kind] = g.units.length * UNDEAD[g.kind].cost;
    }
  }
  private enemy(input: EncounterEnemy): BattleEnemy {
    return input.kind === 'boss' ? input : { ...commonMonster(input.species), affixTier: 1, ...input };
  }

  create({
    level = 1,
    heroHp,
    baseCharacter,
    enemy: inputEnemy,

    currentResources,
    army,
    bankedMomentum,
    gearActions = {},
    items = Consumables.empty(),
    weapon = {
      offense: CLASS_DEFINITIONS[baseCharacter.classId].offense,
      meleeWeapon: baseCharacter.classId !== 'wizard',
    },
    mode = 'adventure',
  }: Omit<BattleSetup, 'rng'>): BattleState {
    const character = withElixir(baseCharacter, items.activeElixir);
    const { offense, meleeWeapon } = weapon;
    const battleEnemy = this.enemy(inputEnemy);
    const enemy = battleEnemy.stats;
    const affixes = battleEnemy.kind === 'boss' ? [] : battleEnemy.affixes;
    const enemyInitiativeDice = affixes.includes('swift') ? enemy.initiative * 2 : enemy.initiative;

    const heroStats = new Character(character);
    const stats = heroStats.stats;
    const { attack, defense, initiativeDice, rawInitiative } = heroStats.combatStats(offense);
    const hero = this.initiative('hero', rawInitiative, initiativeDice);
    const enemyOrder = this.initiative(
      'enemy',
      enemy.initiative,
      Math.min(enemyInitiativeDice, MAX_COMBAT_POOL),
    );
    const initiative = { hero, enemy: enemyOrder };
    const turnOrder = rankRound(initiative);
    const classAction = createClassAction(character, stats, items.warriorCharge, currentResources, mode);
    this.prepareHost(classAction, character, army);
    if (classAction.kind === 'momentum' && classAction.path === 'spellsword') {
      classAction.stacks = BigInt(bankedMomentum ?? '0');
      classAction.blade = { tier: weapon.tier ?? 1, enchantment: null, unspent: classAction.stacks };
    }
    if (classAction.kind === 'exploit' && classAction.path === 'assassin') {
      classAction.stealthed = turnOrder[0].combatant === 'hero';
      classAction.toxinTier = Math.ceil(level / 4);
      classAction.swarm = { tier: weapon.tier ?? 1, blades: 0, envenomed: 0 };
    }
    if (classAction.kind === 'exploit' && classAction.path === 'scout') {
      classAction.wolf = false;
      classAction.reconnaissance = rollPool(
        character.attributes.cunning + character.skills.detection + wildSenses(character),
        this.rng,
      ).successes;
      if (classAction.reconnaissance > enemyOrder.successes) classAction.stacks = 1n;
    }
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
      classAction,
      turnOrder,
      initiative,
      activeBind: 0,
      maxHeroHp: stats.maxHp,
      gearActions,
      effects: {},
      lastTurn: null,
      result: 'active',
    };
  }
}
