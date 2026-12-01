import { isCombatCommand } from './combat-actions';
import type { Action, GameState } from './types';
import { createCheckpoint, getLivingEncounterAt, move, restartCheckpoint } from './world';
import { deriveStats, isValidCharacter } from './character';
import type { RandomSource } from './dice';
import { createBattle, resolveTurn } from './battle';
import { creditXp } from './progression';
import { equippedCharacter, getGearActionTiers } from './gear';
import { applyVictoryLoot, rollVictoryLoot } from './loot';
import { BESTIARY } from './monsters';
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
      const hero = equippedCharacter(state.checkpoint);
      const { wave, waveRules } = state.checkpoint;
      const enemy = { species: encounter.species, stats: monsterStats(encounter.species, wave, waveRules) };
      return { kind: 'battle', checkpoint: state.checkpoint, returnPosition: state.checkpoint.position, battle: createBattle(state.checkpoint.hp, hero, enemy, rng, state.checkpoint.currentResources, getGearActionTiers(state.checkpoint.equipment)), encounterId: encounter.id };
    }
    return { kind: 'exploring', checkpoint: { ...state.checkpoint, position } };
  }
  if (state.kind === 'battle' && isCombatCommand(action.type)) {
    const battle = resolveTurn(state.battle, action.type, rng, action.type === 'study' || action.type === 'bind' ? action.amount : undefined);
    if (battle === state.battle) return state;
    const resources = battle.classAction.kind === 'cleric' || battle.classAction.kind === 'exploit'
      ? { currentResources: battle.classAction.currentResources } : {};
    if (battle.result === 'escaped') {
      const lastTurn = battle.lastTurn?.some(entry => entry.kind === 'stealth' || entry.kind === 'affixTick') ? battle.lastTurn : null;
      return {
        kind: 'exploring', checkpoint: { ...state.checkpoint, ...resources, position: state.returnPosition, hp: battle.heroHp },
        ...(lastTurn ? { lastTurn, enemySpecies: battle.enemy.species } : {}),
      };
    }
    if (battle.result === 'victory') {
      const { checkpoint } = state;
      const completed = checkpoint.completedEncounterIds.includes(state.encounterId);
      const { progression, creditedXp } = creditXp(checkpoint.progression, completed ? 0 : battle.enemy.stats.xp);
      const award = completed ? undefined : {
        encounterId: state.encounterId,
        loot: rollVictoryLoot(checkpoint.wave, BESTIARY[battle.enemy.species].threat, lootRng),
      };
      const rewarded = award ? applyVictoryLoot(checkpoint, award.loot) : checkpoint;
      return {
        kind: 'victory', enemySpecies: battle.enemy.species, lastTurn: battle.lastTurn, xpAwarded: creditedXp,
        levelGained: progression.level > checkpoint.progression.level, award,
        checkpoint: {
          ...rewarded, ...resources, progression, position: state.returnPosition,
          hp: deriveStats(equippedCharacter({ ...rewarded, progression })).maxHp,
          completedEncounterIds: award ? [...checkpoint.completedEncounterIds, award.encounterId] : checkpoint.completedEncounterIds,
        },
      };
    }
    if (battle.result === 'defeat') return { kind: 'defeat', checkpoint: state.checkpoint, enemySpecies: battle.enemy.species, lastTurn: battle.lastTurn };
    return { ...state, battle };
  }
  if (state.kind === 'victory' && action.type === 'acknowledgeVictory') return { kind: 'exploring', checkpoint: state.checkpoint };
  return state;
}
