import type { ExpeditionStoreAction } from '../game/expedition-transactions';
import type { MapFeatureAction } from '../game/map-features';
import type { RosterSlot } from '../game/roster';
import type { GameState } from '../game/types';
import type { EncounterLogEntry } from './encounter-log';
import { SaveResultKind, type SaveFailureKind } from './roster-repository';
import type { SlotRevision } from './roster-service';

export type PendingFeature = MapFeatureAction & SlotRevision;
export type PendingAction =
  | { kind: 'feature'; command: PendingFeature }
  | {
      kind: 'expedition';
      action: ExpeditionStoreAction;
      play?: GameState;
      log?: readonly EncounterLogEntry[];
    };

type RecoveryState =
  { kind: 'ready' } | { kind: 'progress' } | { kind: 'conflict'; dirty: boolean } | PendingAction;

// Each selection or committed revision starts a fresh recovery session.
export class SaveRecovery {
  private state: RecoveryState = { kind: 'ready' };

  constructor(readonly slot: RosterSlot | null) {}

  get stale() {
    return this.state.kind === 'conflict';
  }

  get dirty() {
    return this.state.kind === 'progress' || (this.state.kind === 'conflict' && this.state.dirty);
  }

  get pendingFeature() {
    return this.state.kind === 'feature' ? this.state.command : null;
  }

  get pendingExpedition() {
    return this.state.kind === 'expedition' ? this.state : null;
  }

  markProgress() {
    this.state = this.stale ? { kind: 'conflict', dirty: true } : { kind: 'progress' };
  }

  static isRetryable(reason: SaveFailureKind) {
    return reason === SaveResultKind.WriteFailed || reason === SaveResultKind.Unavailable;
  }

  fail(reason: SaveFailureKind, canMutate: boolean, pending?: PendingAction) {
    if (!this.slot) return;
    if (reason === SaveResultKind.Stale || reason === SaveResultKind.Missing) {
      this.state = { kind: 'conflict', dirty: this.dirty };
    } else if (pending) {
      this.state = canMutate && SaveRecovery.isRetryable(reason) ? pending : { kind: 'ready' };
    }
  }
}
