import type { BattleClassAction, BattleState } from './types';
import type { CombatCommand, ClassAction } from './combat-actions';
import { MAX_COMBAT_POOL } from './dice';

const SECOND_WIND_PERCENT = 10;
type Raging = Extract<BattleClassAction, { kind: 'momentum' }> & { debt: number };
export function raging(action: BattleClassAction): action is Raging {
  return action.kind === 'momentum' && action.debt !== undefined;
}
export function rageActions(enemyHp: number): readonly ClassAction[] {
  return enemyHp
    ? ['frenzy', 'recklessBlow', 'bloodlust', 'bloodFeast', 'rampage']
    : ['secondWind', 'bloodFeast', 'acceptPain'];
}
export function feastValue(state: BattleState) {
  const harm = state.effects.harm;
  const ticksFirst = state.enemyHp > 0 && !state.heroPending && state.turnOrder[0].combatant === 'enemy';
  return harm ? harm.tier * (harm.remaining - Number(ticksFirst)) : 0;
}
export function windValue(maxHp: number, stacks: bigint) {
  return Math.ceil((maxHp * SECOND_WIND_PERCENT * Number(stacks)) / 100);
}
export function rageReason(state: BattleState, command: CombatCommand, stamina: number) {
  const action = state.classAction;
  if (!raging(action) || !rageActions(state.enemyHp).some((c) => c === command))
    return state.enemyHp ? 'Unavailable in Rage.' : 'Choose a recovery action.';
  if (command === 'bloodFeast' && !feastValue(state)) return 'Requires Harm remaining on your turn.';
  if ((command === 'secondWind' || command === 'bloodlust' || command === 'rampage') && !action.stacks)
    return 'Requires Momentum.';
  if (command === 'secondWind' && !action.debt && state.heroHp >= state.maxHeroHp) return 'Health is full.';
  if ((command === 'recklessBlow' || command === 'bloodlust') && !stamina)
    return 'Requires at least one Stamina.';
  return null;
}
export function rageDice(
  command: CombatCommand | 'useItem',
  attack: number,
  defense: number,
  stacks: bigint,
) {
  if (command === 'frenzy') return Math.floor(attack * 0.75);
  const bonus = command === 'recklessBlow' ? defense : command === 'rampage' ? 3 * Number(stacks) : 0;
  return Math.min(MAX_COMBAT_POOL, attack + bonus);
}
