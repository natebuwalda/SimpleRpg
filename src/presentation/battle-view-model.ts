import { SLOT_NAMES, type StudySlot } from '../game/preparation';
import { Battle } from '../game/battle';
import { bossCombatPools } from '../game/boss-combat';
import { CLASS_ACTION_DEFINITIONS, CLASS_DEFINITIONS, nukePower } from '../game/combat-actions';
import type { GameState } from '../game/types';

export function battleViewModel(
  state: Extract<GameState, { kind: 'battle' }>,
  studyDraft: string,
  slot: StudySlot = 'shield',
) {
  const { character } = state.checkpoint;
  const { battle } = state;
  const encounterRules = new Battle(battle);
  const actionState = battle.classAction;
  const actions = CLASS_DEFINITIONS[character.classId].classActions;
  const releasing = actionState.kind === 'nuke' && actionState.slots[slot] > 0;
  const { currentResources: projectedResources, concentration } = encounterRules.heroStart;
  const canSelectAmount = actionState.kind === 'nuke' && !releasing && projectedResources > 0;
  const studyAmount = studyDraft === '' ? undefined : Number(studyDraft);
  const availability = actions.map((action) => ({
    action,
    label:
      action === 'study' && releasing
        ? `Release ${SLOT_NAMES[slot]}`
        : CLASS_ACTION_DEFINITIONS[action].label,
    icon: action === 'study' && releasing ? ('releaseShield' as const) : action,
    reason: encounterRules.unavailableReason(action, studyAmount, slot),
  }));

  return {
    state: battle,
    availability,
    slot,
    projectedResources,
    nukeDamage:
      actionState.kind === 'nuke'
        ? nukePower(
            actionState.damage,
            actionState.slots.nuke > 0,
            concentration ?? actionState.concentration,
          )
        : undefined,
    canSelectAmount,
    maxBind: Math.min(projectedResources, battle.gearActions.bind ?? 0),
    firstCombatant: encounterRules.firstCombatant,
    openingOrder: encounterRules.openingOrder,
    pools: encounterRules.pools,
    enemyDefense: bossCombatPools(battle).defense,
  };
}
export type BattleViewModel = ReturnType<typeof battleViewModel>;
