import { resourceName } from '../game/combat-actions';
import { GameStateKind, type GameState, type TurnRolls } from '../game/types';
import { rewardText } from './outcome-screen';
import { turnSummary } from './turn-details';

export function createTurnAnnouncer(region: Element) {
  let announcedTurn: TurnRolls | null = null;
  let turnNumber = 0;

  return function announceTurn(state: GameState, turn: TurnRolls | null | undefined, enemyName: string) {
    if (!turn) {
      announcedTurn = null;
      turnNumber = 0;
      if (region.textContent) region.textContent = '';
      return;
    }
    if (turn === announcedTurn) return;
    announcedTurn = turn;

    const summary = turnSummary(
      turn,
      enemyName,
      'checkpoint' in state ? resourceName(state.checkpoint.character) : 'Resources',
    );
    if (
      turn[0]?.kind === 'openingPrepare' ||
      (state.kind === GameStateKind.Battle && state.battle.heroPending)
    ) {
      region.textContent = summary;
      return;
    }

    turnNumber++;
    const reward = state.kind === GameStateKind.Victory ? rewardText(state, 'plain') : '';
    region.textContent = `Turn ${turnNumber}. ${summary}${reward ? ' ' + reward : ''}`;
  };
}
