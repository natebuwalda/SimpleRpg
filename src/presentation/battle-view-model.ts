import { Battle } from '../game/battle';
import { bossCombatPools } from '../game/boss-combat';
import { CLASS_ACTION_DEFINITIONS, CLASS_DEFINITIONS } from '../game/combat-actions';
import type { GameState } from '../game/types';

export function battleViewModel(state: Extract<GameState, { kind: 'battle' }>, studyDraft: string) {
  const { character } = state.checkpoint;
  const { battle } = state;
  const encounterRules = new Battle(battle);
  const actionState = battle.classAction;
  const actions = CLASS_DEFINITIONS[character.classId].classActions;
  const releaseShield = actionState.kind === 'nuke' && actionState.reservedResources > 0;
  const projectedResources = encounterRules.heroStart.currentResources;
  const canSelectAmount = actionState.kind === 'nuke' && !releaseShield && projectedResources > 0;
  const studyAmount = studyDraft === '' ? undefined : Number(studyDraft);
  const availability = actions.map((action) => ({
    action,
    label: action === 'study' && releaseShield ? 'Release Shield' : CLASS_ACTION_DEFINITIONS[action].label,
    icon: action === 'study' && releaseShield ? ('releaseShield' as const) : action,
    reason: encounterRules.unavailableReason(action, studyAmount),
  }));

  return {
    state: battle,
    availability,
    projectedResources,
    canSelectAmount,
    maxBind: Math.min(projectedResources, battle.gearActions.bind ?? 0),
    firstCombatant: encounterRules.firstCombatant,
    openingOrder: encounterRules.openingOrder,
    pools: encounterRules.pools,
    enemyDefense: bossCombatPools(battle).defense,
  };
}
export type BattleViewModel = ReturnType<typeof battleViewModel>;
