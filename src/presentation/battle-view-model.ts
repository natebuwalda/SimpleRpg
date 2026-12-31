import { heroPosition } from '../game/formation';
import { isHostCommand } from '../game/undead-commands';
import { raging, rageActions } from '../game/rage';
import { mugReward } from '../game/loot';
import { pactPower } from '../game/cultist';
import { Battle } from '../game/battle';
import { bossCombatPools } from '../game/boss-combat';
import { isWolfAttack, CLASS_ACTION_DEFINITIONS, classActions, nukePower } from '../game/combat-actions';
import type { GameState } from '../game/types';

export function battleViewModel(state: Extract<GameState, { kind: 'battle' }>) {
  const { character } = state.checkpoint;
  const { battle } = state;
  const encounterRules = new Battle(battle);
  const actionState = battle.classAction;
  const wolf = actionState.kind === 'exploit' && !!actionState.wolf;
  const actions = raging(actionState)
    ? rageActions(battle.enemyHp)
    : classActions(character).filter(
        (command) => wolf === (isWolfAttack(command) || command === 'humanForm'),
      );
  const { currentResources: projectedResources, concentration } = encounterRules.heroStart;
  const availability = actions
    .filter((action) => !isHostCommand(action))
    .map((action) => ({
      action,
      label:
        actionState.kind === 'momentum' && !actionState.stacks && actionState.blade?.enchantment === action
          ? 'Release ' + CLASS_ACTION_DEFINITIONS[action].label
          : CLASS_ACTION_DEFINITIONS[action].label,
      reason:
        action === 'raiseDead' || action === 'study' || action === 'discharge'
          ? null
          : encounterRules.unavailableReason(action),
    }));
  return {
    state: battle,
    heroRow: heroPosition(battle).row,
    wolf,
    availability,
    attackReason: encounterRules.unavailableReason(battle.offense),
    projectedConcentration: concentration,
    projectedResources,
    mugGold:
      actionState.kind === 'exploit' && actionState.path === 'masterThief'
        ? mugReward(actionState.muggedStacks ?? actionState.stacks, state.checkpoint.wave)
        : undefined,
    nukeDamage:
      actionState.kind === 'nuke' &&
      actionState.path !== 'necromancer' &&
      actionState.path !== 'abjurer' &&
      actionState.path !== 'evoker'
        ? nukePower(
            actionState.damage,
            actionState.slots.nuke > 0,
            concentration ?? actionState.concentration,
          )
        : undefined,
    maxBind: Math.min(projectedResources, battle.gearActions.bind ?? 0),
    firstCombatant: encounterRules.firstCombatant,
    openingOrder: encounterRules.openingOrder,
    pools: encounterRules.pools,
    enemyDefense: Math.max(0, bossCombatPools(battle).defense - pactPower(actionState, 'corruption')),
  };
}
export type BattleViewModel = ReturnType<typeof battleViewModel>;
