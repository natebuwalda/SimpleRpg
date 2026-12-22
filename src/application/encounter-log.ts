import { GameStateKind, type GameCommand, type GameState, type TurnRolls } from '../game/types';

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
  action: GameCommand,
): readonly EncounterLogEntry[] {
  if (before === after) return entries;
  if (
    after.kind !== GameStateKind.Battle &&
    after.kind !== GameStateKind.Victory &&
    after.kind !== GameStateKind.Defeat
  )
    return [];
  if (before.kind !== GameStateKind.Battle) return [];

  const rolls = after.kind === GameStateKind.Battle ? after.battle.lastTurn : after.lastTurn;
  if (!rolls?.length || rolls === before.battle.lastTurn) return entries;
  if (action.type === 'openingPrepare')
    return [...entries, { kind: 'prelude', round: null, pending: false, rolls }];

  const last = entries.at(-1);
  const round = last?.round ?? 0;
  const pending = after.kind === GameStateKind.Battle && after.battle.heroPending;
  if (last?.pending) return [...entries.slice(0, -1), { kind: 'round', round, pending, rolls }];
  return [...entries, { kind: 'round', round: round + 1, pending, rolls }];
}
