import type { OffensiveAction } from './combat-actions';
import type { BattleState } from './types';

export type Row = 'front' | 'back';
type Position = { row: Row; hiddenAssassin?: boolean };
type Target = { row: Row; hp: number; blocking?: boolean };

export function heroPosition({
  offense,
  classAction,
}: Pick<BattleState, 'offense' | 'classAction'>): Position {
  return {
    row: offense === 'melee' ? 'front' : 'back',
    hiddenAssassin:
      classAction.kind === 'exploit' && classAction.path === 'assassin' && classAction.stealthed,
  };
}

// Supply only otherwise valid targets. A sleeping enemy can be attacked but cannot screen allies.
export function reachableTargets<T extends Target>(
  source: Position | 'companion',
  attack: OffensiveAction | 'area',
  targets: readonly T[],
  noOtherAttack = false,
): T[] {
  const living = targets.filter((target) => target.hp > 0);
  if (source === 'companion' || attack === 'area') return living;
  if ((attack === 'ranged' && source.row === 'front') || (attack === 'melee' && source.row === 'back')) {
    return noOtherAttack ? living : [];
  }
  if (source.row === 'back' || (attack === 'melee' && source.hiddenAssassin)) return living;
  const front = living.filter((target) => target.row === 'front');
  return front.some((target) => target.blocking !== false) ? front : living;
}
