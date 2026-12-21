import type { GameState } from '../game/types';
import type { RosterSlot } from '../game/roster';
import type { ExpeditionDifficulty } from '../game/expedition-routes';
import type { EncounterLogEntry } from './encounter-log';

export interface SaveNotice {
  readonly message: string;
  readonly retryable?: boolean;
  readonly restartPending?: boolean;
}

export type ExpeditionScreen = 'overview' | 'preview' | 'route' | 'summary' | 'map';

export interface GameSnapshot {
  readonly state: GameState;
  readonly selected: RosterSlot | null;
  readonly history: readonly EncounterLogEntry[];
  readonly saveNotice: SaveNotice;
  readonly canSave: boolean;
  readonly dirty: boolean;
  readonly gatePending: boolean;
  readonly pendingFeature: boolean;
  readonly pendingExpedition: boolean;
  readonly expeditionScreen: ExpeditionScreen | null;
  readonly previewDifficulty: ExpeditionDifficulty;
}
