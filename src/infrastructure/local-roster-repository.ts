import type { RosterObservation } from '../game/roster';
import { createSaveCoordinator, type SaveLocks } from '../game/save-coordinator';
import { loadRoster, writeRoster } from '../game/save';
import {
  SaveResultKind,
  type RosterChange,
  type RosterRepository,
  type RosterResult,
} from '../application/roster-repository';

export interface LocalRosterOptions {
  readonly storage: Pick<Storage, 'getItem' | 'setItem'> | null;
  readonly locks?: SaveLocks;
  readonly key: string;
}

export class LocalRosterRepository implements RosterRepository {
  private readonly coordinator: ReturnType<typeof createSaveCoordinator>;

  constructor(private readonly options: LocalRosterOptions) {
    this.coordinator = createSaveCoordinator(options.locks, options.key.replace(/\.v\d+$/, ''));
  }

  read(): RosterObservation {
    const { storage, key } = this.options;
    return storage ? loadRoster(storage, key) : { status: 'unavailable', raw: null, roster: null };
  }

  commit(change: RosterChange): Promise<RosterResult> {
    const { storage, key } = this.options;
    return this.coordinator.run<RosterResult>((canWrite) => {
      const observation = this.read();
      if (!canWrite || !storage || observation.status === 'unavailable')
        return { kind: SaveResultKind.Unavailable, observation };
      const result = change(observation);
      if (result.kind !== SaveResultKind.Saved) return result;
      if (!writeRoster(storage, result.roster, key)) return { kind: SaveResultKind.WriteFailed, observation };
      return {
        ...result,
        roster: structuredClone(result.roster),
        slot: result.slot ? structuredClone(result.slot) : null,
      };
    });
  }
}
