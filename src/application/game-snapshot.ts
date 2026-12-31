import type { SaveFailureKind } from './roster-repository';
import type { GameState } from '../game/types';
import type { RosterSlot } from '../game/roster';
import type { ExpeditionDifficulty } from '../game/expedition-routes';
import type { EncounterLogEntry } from './encounter-log';

export type SaveNotice = {
  readonly retryable?: boolean;
  readonly trapDetected?: boolean;
} & (
  | {
      kind:
        | 'none'
        | 'rosterUnreadable'
        | 'ready'
        | 'adventureSaved'
        | 'expeditionSaved'
        | 'featurePending'
        | 'expeditionChanged'
        | 'expeditionPending'
        | 'requiresSave'
        | 'progressPending'
        | 'characterUnavailable'
        | 'restartPending'
        | 'trapDetected'
        | 'purchased'
        | 'sold'
        | 'equipped'
        | 'magicPrepared'
        | 'itemUsed'
        | 'bossUnlocked'
        | 'monstersFound';
    }
  | { kind: 'failure'; reason: SaveFailureKind }
  | { kind: 'ratingRaised'; key: string; rating: number; availablePoints: string }
  | { kind: 'rosterChanged'; action: 'deleteSlot' | 'resetRoster'; count: number }
);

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
