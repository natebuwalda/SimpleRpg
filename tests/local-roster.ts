import { RosterService, type RosterServiceOptions } from '../src/application/roster-service';
import {
  LocalRosterRepository,
  type LocalRosterOptions,
} from '../src/infrastructure/local-roster-repository';

export function localRoster({ storage, locks, key, ...rules }: LocalRosterOptions & RosterServiceOptions) {
  return new RosterService(new LocalRosterRepository({ storage, locks, key }), rules);
}
