import { Progression } from './progression';
import { isCombatCommand } from './combat-actions';
import { GameStateKind, type BattleCommand, type UiAction, type GameCommand, type GameState } from './types';
import { World, createCheckpoint, restartCheckpoint } from './world';
import {
  clampConsumableCaps,
  consumableState,
  finishConsumableEncounter,
  type EncounterSettlement,
} from './consumable-effects';
import { isValidCharacter } from './character';
import type { RandomSource } from './dice';
import { Battle, createBattle } from './battle';
import { Equipment, equippedCharacter } from './gear';
import { applyVictoryLoot, rollBossVictoryLoot, rollVictoryLoot } from './loot';
import { monsterAffixTier, monsterThreat } from './monster-rarity';
import { bossStats } from './bosses';
import { livingBossAt } from './boss-room';
import { monsterStats } from './waves';

export function isBattleCommand(action: UiAction | GameCommand): action is BattleCommand {
  return action.type === 'useItem' || isCombatCommand(action.type);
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
  const boss = livingBossAt(state.checkpoint, position);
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
          stats: monsterStats(encounter, wave, waveRules),
        }
      : { kind: 'boss' as const, bossId: boss!.bossId, stats: bossStats(boss!.bossId, wave) };
    return {
      kind: GameStateKind.Battle,
      checkpoint: state.checkpoint,
      returnPosition: state.checkpoint.position,
      battle: createBattle({
        heroHp: state.checkpoint.hp,
        baseCharacter: hero,
        enemy,
        rng,
        currentResources: state.checkpoint.currentResources,
        gearActions: loadout.actionTiers,
        items: consumableState(state.checkpoint),
        weapon: { offense, meleeWeapon: !!equipment.weapon && offense === 'melee' },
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
  const command = action.type === 'useItem' ? action : action.type;
  const battle = new Battle(state.battle).resolveTurn(command, {
    rng,
    amount: action.type === 'study' || action.type === 'bind' ? action.amount : undefined,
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
  const { enemy } = battle;
  const identity = enemy.kind === 'boss' ? { enemyBossId: enemy.bossId } : { enemySpecies: enemy.species };
  const settlement: EncounterSettlement = {
    encounterId: state.encounterId,
    result: battle.result,
    used: battle.consumed,
  };
  const items = finishConsumableEncounter(battle.items, settlement);
  const changedItems =
    battle.consumed.length > 0 ||
    state.checkpoint.warriorCharge > 0 ||
    (battle.result === 'defeat' && state.checkpoint.overextended > 0);
  const { classAction } = battle;
  const resources =
    mode === 'expedition' || classAction.kind === 'cleric' || classAction.kind === 'exploit'
      ? {
          currentResources:
            classAction.currentResources +
            (mode === 'expedition' && classAction.kind === 'nuke' ? classAction.reservedResources : 0),
        }
      : {};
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
      ...(changedItems || mode === 'expedition' ? { settlement } : {}),
      ...(lastTurn ? { lastTurn, ...identity } : {}),
    };
  }
  function winBattle(): GameState {
    const { checkpoint } = state;
    const completed = checkpoint.completedEncounterIds.includes(state.encounterId);
    const { progression, creditedXp } = new Progression(checkpoint.progression).creditXp(
      completed ? 0 : battle.enemy.stats.xp,
    );
    const award = completed
      ? undefined
      : {
          encounterId: state.encounterId,
          loot:
            enemy.kind === 'boss'
              ? rollBossVictoryLoot(checkpoint.wave, enemy.stats.xp, lootRng, enemy.bossId)
              : rollVictoryLoot(checkpoint.wave, monsterThreat(enemy), lootRng, enemy.rarity),
        };
    const rewarded = award ? applyVictoryLoot(checkpoint, award.loot) : checkpoint;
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
        ...items,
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
