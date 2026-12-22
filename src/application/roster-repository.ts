import type { RosterObservation, RosterSave, RosterSlot } from '../game/roster';
import type { MapFeatureOutcome } from '../game/map-features';

export const SaveResultKind = {
  Saved: 'saved',
  Full: 'full',
  Stale: 'stale',
  Missing: 'missing',
  Invalid: 'invalid',
  Unavailable: 'unavailable',
  WriteFailed: 'write-failed',
} as const;
export type SaveResultKind = (typeof SaveResultKind)[keyof typeof SaveResultKind];
export type SaveFailureKind = Exclude<SaveResultKind, typeof SaveResultKind.Saved>;
export type RosterResult =
  | {
      kind: typeof SaveResultKind.Saved;
      roster: RosterSave;
      slot: RosterSlot | null;
      featureOutcome?: MapFeatureOutcome;
    }
  | {
      kind: SaveFailureKind;
      observation: RosterObservation;
    };

export type RosterChange = (current: RosterObservation) => RosterResult;

export interface RosterRepository {
  read(): RosterObservation;
  // Read, validate the revision and commit under the same lock.
  commit(change: RosterChange): Promise<RosterResult>;
}
