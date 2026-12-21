import type { RosterSave, RosterObservation } from '../game/roster';
import { CURRENT_ROSTER_VERSION, getSaveKeys, previousSaveKeys } from '../game/save-keys';
import { parseRoster, parseVersionedRoster } from '../game/save';

export const ROSTER_KEY = getSaveKeys(import.meta.env.BASE_URL).current;
export function loadRoster(storage: Pick<Storage, 'getItem'>, key = ROSTER_KEY): RosterObservation {
  try {
    const raw = storage.getItem(key);
    if (raw !== null) {
      const roster = parseRoster(raw);
      return { status: roster ? 'ready' : 'invalid', raw, roster };
    }
    for (const { key: previousKey, version } of previousSaveKeys(key)) {
      const previous = storage.getItem(previousKey);
      if (previous !== null) {
        const roster = parseVersionedRoster(previous, version);
        return { status: roster ? 'ready' : 'invalid', raw: previous, source: version, roster };
      }
    }
    return { status: 'empty', raw, roster: { version: CURRENT_ROSTER_VERSION, slots: [] } };
  } catch {
    return { status: 'unavailable', raw: null, roster: null };
  }
}
export function writeRoster(storage: Pick<Storage, 'setItem'>, save: RosterSave, key = ROSTER_KEY): boolean {
  try {
    const canonical = parseRoster(JSON.stringify(save));
    if (!canonical) return false;
    storage.setItem(key, JSON.stringify(canonical));
    return true;
  } catch {
    return false;
  }
}
