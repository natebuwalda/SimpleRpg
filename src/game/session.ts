import { isCombatCommand } from './combat-actions';
import type { Action, GameState } from './types';
import { createCheckpoint, getLivingEncounterAt, move, restartCheckpoint } from './world';
import { clampConsumableCaps, consumableState, finishConsumableEncounter, type EncounterSettlement } from './consumable-effects';
import { isValidCharacter } from './character';
import type { RandomSource } from './dice';
import { createBattle, resolveTurn } from './battle';
import { creditXp } from './progression';
import { attackForLoadout, equippedCharacter, getGearActionTiers } from './gear';
import { applyVictoryLoot, rollVictoryLoot } from './loot';
import { monsterAffixTier, monsterThreat } from './monster-rarity';
import { monsterStats } from './waves';

export function createSession(): GameState { return { kind: 'title' }; }
export function transition(state: GameState, action: Action, rng: RandomSource = Math.random, lootRng: RandomSource = Math.random): GameState {
  if(action.type==='returnToRoster'&&['exploring','victory','defeat'].includes(state.kind))return {kind:'title'};
  if(action.type==='resumeDefeat'&&state.kind==='title')return {kind:'defeat',checkpoint:action.checkpoint};
  if (action.type === 'newGame' && state.kind === 'title' && isValidCharacter(action.character)) return { kind: 'exploring', checkpoint: createCheckpoint(action.world, action.character, rng) };
  if (action.type === 'restart' && state.kind === 'defeat') return { kind: 'exploring', checkpoint: restartCheckpoint(state.checkpoint, rng) };
  if (action.type === 'continue' && state.kind === 'title') return { kind: 'exploring', checkpoint: action.checkpoint };
  if (action.type === 'move' && state.kind === 'exploring') {
    const position = move(state.checkpoint.world, state.checkpoint.position, action.direction);
    if (position === state.checkpoint.position) return state;
    const encounter = getLivingEncounterAt(state.checkpoint, position);
    if (encounter) {
      const { equipment } = state.checkpoint;
      const offense = attackForLoadout(equipment);
      const hero = equippedCharacter(state.checkpoint);
      const { wave, waveRules } = state.checkpoint;
      const enemy = { species: encounter.species, rarity: encounter.rarity, affixes: encounter.affixes,
        affixTier: monsterAffixTier(wave), stats: monsterStats(encounter, wave, waveRules) };
      return { kind: 'battle', checkpoint: state.checkpoint, returnPosition: state.checkpoint.position, battle: createBattle(state.checkpoint.hp, hero, enemy, rng, state.checkpoint.currentResources, getGearActionTiers(state.checkpoint.equipment), consumableState(state.checkpoint), { offense, meleeWeapon: !!equipment.weapon && offense === 'melee' }), encounterId: encounter.id };
    }
    return { kind: 'exploring', checkpoint: { ...state.checkpoint, position } };
  }
  if (state.kind === 'battle' && (action.type === 'useItem' || isCombatCommand(action.type))) {
    const command = action.type === 'useItem' ? action : action.type;
    const battle = resolveTurn(state.battle, command, rng, action.type === 'study' || action.type === 'bind' ? action.amount : undefined);
    if (battle === state.battle) return state;
    if (battle.result === 'active') return { ...state, battle };
    const settlement: EncounterSettlement = { encounterId: state.encounterId, result: battle.result, used: battle.consumed };
    const items = finishConsumableEncounter(battle.items, settlement);
    const changedItems = battle.consumed.length > 0 || state.checkpoint.warriorCharge > 0
      || (battle.result === 'defeat' && state.checkpoint.overextended > 0);
    const resources = battle.classAction.kind === 'cleric' || battle.classAction.kind === 'exploit'
      ? { currentResources: battle.classAction.currentResources } : {};
    if (battle.result === 'escaped') {
      const lastTurn = battle.lastTurn?.some(entry => entry.kind === 'stealth' || entry.kind === 'affixTick' || entry.kind === 'monsterRegenerating'
        || entry.kind === 'monsterGuarded' || entry.kind === 'monsterFrenzied') ? battle.lastTurn : null;
      return {
        kind: 'exploring', checkpoint: clampConsumableCaps({ ...state.checkpoint, ...items, ...resources, position: state.returnPosition, hp: battle.heroHp }),
        ...(changedItems ? { settlement } : {}),
        ...(lastTurn ? { lastTurn, enemySpecies: battle.enemy.species } : {}),
      };
    }
    if (battle.result === 'victory') {
      const { checkpoint } = state;
      const completed = checkpoint.completedEncounterIds.includes(state.encounterId);
      const { progression, creditedXp } = creditXp(checkpoint.progression, completed ? 0 : battle.enemy.stats.xp);
      const award = completed ? undefined : {
        encounterId: state.encounterId,
        loot: rollVictoryLoot(checkpoint.wave, monsterThreat(battle.enemy), lootRng, battle.enemy.rarity),
      };
      const rewarded = award ? applyVictoryLoot(checkpoint, award.loot) : checkpoint;
      return {
        kind: 'victory', enemySpecies: battle.enemy.species, enemyVariant: battle.enemy, lastTurn: battle.lastTurn, xpAwarded: creditedXp,
        levelGained: progression.level > checkpoint.progression.level, award, settlement,
        checkpoint: clampConsumableCaps({
          ...rewarded, ...items, ...resources, progression, position: state.returnPosition, hp: battle.heroHp,
          completedEncounterIds: award ? [...checkpoint.completedEncounterIds, award.encounterId] : checkpoint.completedEncounterIds,
        }),
      };
    }
    return { kind: 'defeat', enemyVariant: battle.enemy, checkpoint: clampConsumableCaps({ ...state.checkpoint, ...items, ...resources }),
      settlement, enemySpecies: battle.enemy.species, lastTurn: battle.lastTurn };
  }
  if (state.kind === 'victory' && action.type === 'acknowledgeVictory') return { kind: 'exploring', checkpoint: state.checkpoint };
  return state;
}
