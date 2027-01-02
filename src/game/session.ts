import { baseGearTier } from './gear';
import { selectTarget } from './opponents';
import { isNecromancer, saveArmy } from './undead';
import { Progression } from './progression';
import { isCombatCommand } from './combat-actions';
import { GameStateKind, type BattleCommand, type UiAction, type GameCommand, type GameState } from './types';
import { World, createCheckpoint, restartCheckpoint } from './world';
import { clampConsumableCaps, Consumables, type EncounterSettlement } from './consumable-effects';
import { isValidCharacter } from './character';
import type { RandomSource } from './dice';
import { Battle, createBattle } from './battle';
import { Equipment, equippedCharacter, readGear } from './gear';
import { applyVictoryLoot, LootRoller, MUG_ITEM_STACKS, mugReward, type VictoryAward } from './loot';
import { monsterAffixTier, monsterThreat } from './monster-rarity';
import { bossStats } from './bosses';

import { Wave } from './waves';

export function isBattleCommand(action: UiAction | GameCommand): action is BattleCommand {
  return action.type === 'selectTarget' || action.type === 'useItem' || isCombatCommand(action.type);
}

export function createSession(): GameState {
  return { kind: GameStateKind.Title };
}

type SessionStates = { [K in GameStateKind]: Extract<GameState, { kind: K }> };
interface TurnContext {
  rng: RandomSource;
  lootRng: RandomSource;
  mode: 'adventure' | 'expedition';
}
type StateHandlers = {
  [K in GameStateKind]: (state: SessionStates[K], action: GameCommand, context: TurnContext) => GameState;
};

// Behaviors stay outside the saved data. Ignored commands preserve identity.
const states: StateHandlers = {
  title(state, action, { rng }) {
    switch (action.type) {
      case 'resumeDefeat':
        return { kind: GameStateKind.Defeat, checkpoint: action.checkpoint };
      case 'continue':
        return { kind: GameStateKind.Exploring, checkpoint: action.checkpoint };
      case 'newGame':
        if (!isValidCharacter(action.character)) return state;
        return {
          kind: GameStateKind.Exploring,
          checkpoint: createCheckpoint(action.world, action.character, rng),
        };
      default:
        return state;
    }
  },
  exploring(state, action, { rng, mode }) {
    if (action.type === 'returnToRoster') return createSession();
    return action.type === 'move' ? moveHero(state, action, rng, mode) : state;
  },
  // The application handles trades against a revision-checked roster.
  shopping: (state) => state,
  battle(state, action, { rng, lootRng, mode }) {
    return battleTransition(state, action, rng, lootRng, mode);
  },
  victory(state, action) {
    if (action.type === 'returnToRoster') return createSession();
    return action.type === 'acknowledgeVictory'
      ? { kind: GameStateKind.Exploring, checkpoint: state.checkpoint }
      : state;
  },
  defeat(state, action, { rng }) {
    if (action.type === 'returnToRoster') return createSession();
    return action.type === 'restart'
      ? { kind: GameStateKind.Exploring, checkpoint: restartCheckpoint(state.checkpoint, rng) }
      : state;
  },
};

export function transition<K extends GameStateKind>(
  state: SessionStates[K] & { kind: K },
  action: GameCommand,
  rng: RandomSource = Math.random,
  lootRng: RandomSource = Math.random,
  mode: 'adventure' | 'expedition' = 'adventure',
): GameState {
  return states[state.kind](state, action, { rng, lootRng, mode });
}

function moveHero(
  state: Extract<GameState, { kind: 'exploring' }>,
  action: Extract<GameCommand, { type: 'move' }>,
  rng: RandomSource,
  mode: 'adventure' | 'expedition',
): GameState {
  const world = new World(state.checkpoint);
  const position = world.move(action.direction);
  if (position === state.checkpoint.position) return state;
  const encounter = world.encounterAt(position);
  const boss = world.bossRoom.livingBossAt(position);
  if (encounter || boss) {
    const { equipment } = state.checkpoint;
    const loadout = new Equipment(equipment);
    const offense = loadout.offense;
    const hero = equippedCharacter(state.checkpoint);
    const { wave, waveRules } = state.checkpoint;
    const enemy = encounter
      ? {
          species: encounter.species,
          rarity: encounter.rarity,
          affixes: encounter.affixes,
          affixTier: monsterAffixTier(wave),
          stats: new Wave(wave).monsterStats(encounter, waveRules),
        }
      : {
          kind: 'boss' as const,
          bossId: boss!.bossId,
          tier: baseGearTier(wave),
          stats: bossStats(boss!.bossId, wave),
        };
    return {
      kind: GameStateKind.Battle,
      checkpoint: state.checkpoint,
      returnPosition: state.checkpoint.position,
      battle: createBattle({
        wave,
        waveRules,
        level: state.checkpoint.progression.level,
        heroHp: state.checkpoint.hp,
        baseCharacter: hero,
        enemy,
        rng,
        currentResources: state.checkpoint.currentResources,
        army: state.checkpoint.army,
        preparations: state.checkpoint.preparations,
        bankedMomentum: state.checkpoint.bankedMomentum,
        gearActions: loadout.actionTiers,
        items: new Consumables(state.checkpoint).snapshot(),
        weapon: {
          offense,
          tier: readGear(equipment.weapon)?.tier,
          meleeWeapon: !!equipment.weapon && offense === 'melee',
        },
        mode,
      }),
      encounterId: encounter?.id ?? 'boss',
    };
  }
  return { kind: GameStateKind.Exploring, checkpoint: { ...state.checkpoint, position } };
}

type BattleSession = Extract<GameState, { kind: 'battle' }>;
function battleTransition(
  state: BattleSession,
  action: GameCommand,
  rng: RandomSource,
  lootRng: RandomSource,
  mode: 'adventure' | 'expedition',
): GameState {
  if (!isBattleCommand(action)) return state;
  if (action.type === 'selectTarget') {
    const battle = selectTarget(state.battle, action.id);
    return battle === state.battle ? state : { ...state, battle };
  }
  const command = action.type === 'useItem' ? action : action.type;
  const battle = new Battle(state.battle).resolveTurn(command, {
    rng,
    slot: 'slot' in action ? action.slot : undefined,
    amount: 'amount' in action ? action.amount : undefined,
    mode,
  });
  if (battle === state.battle) return state;
  return finishBattleTurn(state, battle, lootRng, mode);
}

function finishBattleTurn(
  state: BattleSession,
  battle: BattleSession['battle'],
  lootRng: RandomSource,
  mode: 'adventure' | 'expedition',
): GameState {
  if (battle.result === 'active') return { ...state, battle };
  const enemy = battle.formation?.encounter ?? battle.enemy;
  const identity = enemy.kind === 'boss' ? { enemyBossId: enemy.bossId } : { enemySpecies: enemy.species };
  const { classAction } = battle;
  const hostState = {
    ...(classAction.kind === 'nuke' && { preparations: battle.preparations }),
    ...(isNecromancer(classAction)
      ? { army: battle.result === 'defeat' ? undefined : saveArmy(classAction.host) }
      : {}),
  };
  const momentum =
    classAction.kind === 'momentum' && classAction.path === 'spellsword'
      ? { bankedMomentum: classAction.stacks.toString() }
      : {};
  const settlement: EncounterSettlement = {
    encounterId: state.encounterId,
    result: battle.result,
    used: battle.consumed,
    ...(battle.stolen?.length && { stolen: battle.stolen }),
    ...hostState,
    ...momentum,
  };
  const items = new Consumables(battle.items).finishEncounter(settlement);
  function changedItems() {
    return (
      battle.consumed.length > 0 ||
      !!battle.stolen?.length ||
      state.checkpoint.warriorCharge > 0 ||
      (battle.result === 'defeat' && state.checkpoint.overextended > 0)
    );
  }
  const resources = {
    ...hostState,
    ...momentum,
    ...(mode === 'expedition' || classAction.kind === 'cleric' || classAction.kind === 'exploit'
      ? { currentResources: classAction.currentResources }
      : {}),
  };
  if (battle.result === 'escaped') return escapeBattle();
  if (battle.result === 'victory') return winBattle();
  return {
    kind: GameStateKind.Defeat,
    ...identity,
    ...(enemy.kind === 'boss' ? {} : { enemyVariant: enemy }),
    checkpoint: clampConsumableCaps({
      ...state.checkpoint,
      ...items,
      ...resources,
      ...(mode === 'expedition' ? { hp: battle.heroHp } : {}),
    }),
    settlement,
    lastTurn: battle.lastTurn,
  };

  function escapeBattle(): GameState {
    const lastTurn =
      enemy.kind === 'boss' ||
      battle.lastTurn?.some(
        (entry) =>
          entry.kind === 'sacrifice' ||
          entry.kind === 'stealth' ||
          entry.kind === 'affixTick' ||
          entry.kind === 'monsterRegenerating' ||
          entry.kind === 'monsterGuarded' ||
          entry.kind === 'monsterFrenzied',
      )
        ? battle.lastTurn
        : null;
    return {
      kind: GameStateKind.Exploring,
      checkpoint: clampConsumableCaps({
        ...state.checkpoint,
        ...items,
        ...resources,
        position: state.returnPosition,
        hp: battle.heroHp,
      }),
      ...(changedItems() ||
      classAction.kind === 'nuke' ||
      momentum.bankedMomentum !== undefined ||
      mode === 'expedition'
        ? { settlement }
        : {}),
      ...(lastTurn ? { lastTurn, ...identity } : {}),
    };
  }
  function winBattle(): GameState {
    const { checkpoint } = state;
    const completed = checkpoint.completedEncounterIds.includes(state.encounterId);
    const { progression, creditedXp } = new Progression(checkpoint.progression).creditXp(
      completed ? 0 : enemy.stats.xp,
    );
    const loot = new LootRoller(checkpoint.wave, lootRng);
    const award: VictoryAward | undefined = completed
      ? undefined
      : {
          encounterId: state.encounterId,
          loot:
            enemy.kind === 'boss'
              ? loot.boss(enemy.stats.xp, enemy.bossId)
              : loot.monster(monsterThreat(enemy), enemy.rarity),
        };
    if (award && classAction.kind === 'exploit' && classAction.muggedStacks) {
      award.loot.mugGold = mugReward(classAction.muggedStacks, checkpoint.wave);
      if (classAction.muggedStacks >= MUG_ITEM_STACKS) award.loot.mugItem = loot.consumable();
    }
    const settled = { ...checkpoint, ...items };
    const rewarded = award ? applyVictoryLoot(settled, award.loot) : settled;
    return {
      kind: GameStateKind.Victory,
      ...identity,
      ...(enemy.kind === 'boss' ? {} : { enemyVariant: enemy }),
      lastTurn: battle.lastTurn,
      xpAwarded: creditedXp,
      levelGained: progression.level > checkpoint.progression.level,
      award,
      settlement,
      checkpoint: clampConsumableCaps({
        ...rewarded,
        ...resources,
        progression,
        position: state.returnPosition,
        hp: battle.heroHp,
        completedEncounterIds: award
          ? [...checkpoint.completedEncounterIds, award.encounterId]
          : checkpoint.completedEncounterIds,
      }),
    };
  }
}
