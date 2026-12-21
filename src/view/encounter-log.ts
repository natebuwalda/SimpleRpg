import type { Action, GameState, TurnRolls } from '../game/types';

export type EncounterLogEntry = {
  kind: 'prelude' | 'round';
  round: number | null;
  pending: boolean;
  rolls: TurnRolls;
};

export function advanceEncounterLog(
  entries: readonly EncounterLogEntry[],
  before: GameState,
  after: GameState,
  action: Action,
): readonly EncounterLogEntry[] {
  if (before === after) return entries;
  if (after.kind !== 'battle' && after.kind !== 'victory' && after.kind !== 'defeat') return [];
  if (before.kind !== 'battle') return [];

  const rolls = after.kind === 'battle' ? after.battle.lastTurn : after.lastTurn;
  if (!rolls?.length || rolls === before.battle.lastTurn) return entries;
  if (action.type === 'openingPrepare')
    return [...entries, { kind: 'prelude', round: null, pending: false, rolls }];

  const last = entries.at(-1);
  const round = last?.round ?? 0;
  const pending = after.kind === 'battle' && after.battle.heroPending;
  if (last?.pending) return [...entries.slice(0, -1), { kind: 'round', round, pending, rolls }];
  return [...entries, { kind: 'round', round: round + 1, pending, rolls }];
}
