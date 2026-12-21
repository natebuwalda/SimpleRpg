import type { CharacterId, RosterObservation } from '../game/roster';
import type { UiAction } from '../game/types';
import type { GameSnapshot, SaveNotice } from './game-snapshot';

export type GameEvent =
  | { type: 'rosterObserved'; roster: RosterObservation; canMutate: boolean }
  | { type: 'saveFailed' | 'rosterMessage'; notice: SaveNotice }
  | { type: 'adventureEntered' | 'mapChanged' | 'expeditionMapEntered' | 'discardRequested' }
  | { type: 'characterCreated'; id: CharacterId };

export interface GameResponse {
  readonly snapshot: GameSnapshot;
  readonly events: readonly GameEvent[];
}

export interface GameService {
  snapshot(): GameSnapshot;
  refresh(): GameResponse | null;
  execute(command: UiAction): Promise<GameResponse>;
}
