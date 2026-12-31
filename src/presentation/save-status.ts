import { MAX_CHARACTERS } from '../game/roster';
import type { SaveNotice } from '../application/game-snapshot';
import { SaveResultKind, type SaveFailureKind } from '../application/roster-repository';

const unsaved = 'Progress cannot be saved in this browser. You can still play.';
const failureNotices: Record<SaveFailureKind, string> = {
  [SaveResultKind.Full]: `All ${MAX_CHARACTERS} slots are in use. Return to characters and delete one to make room.`,
  [SaveResultKind.Stale]:
    'This adventure changed in another tab. Return to characters to load the latest save.',
  [SaveResultKind.Missing]: 'This character was deleted in another tab. Return to characters.',
  [SaveResultKind.Invalid]: 'Saved data could not be read or this change is invalid.',
  [SaveResultKind.Unavailable]: unsaved,
  [SaveResultKind.WriteFailed]: unsaved,
};

const messages = {
  none: '',
  rosterUnreadable: 'Your roster could not be read.',
  ready: 'Adventure ready.',
  adventureSaved: 'Adventure saved on this device.',
  expeditionSaved: 'Expedition saved on this device.',
  featurePending: 'This action cannot be saved yet. Retry save or return to characters.',
  expeditionChanged: 'The saved character changed in another tab. Return to characters to reload it.',
  expeditionPending: 'This expedition action cannot be saved yet. Retry save or return to characters.',
  requiresSave: 'This action requires a writable save. Return to characters to reload the adventure.',
  progressPending: 'Progress cannot be saved yet. Retry save before continuing.',
  characterUnavailable: 'This character is no longer available.',
  restartPending: 'Restart could not be saved. Try Restart again when saving is available.',
  trapDetected: 'Trap detected.',
  purchased: 'Item purchased.',
  sold: 'Item sold.',
  equipped: 'Equipment saved.',
  magicPrepared: 'Preparations saved.',
  itemUsed: 'Potion or elixir used.',
  bossUnlocked: 'Boss room unlocked.',
  monstersFound: 'More monsters appeared.',
};

function noticeText(notice: SaveNotice): string {
  switch (notice.kind) {
    case 'failure':
      return failureNotices[notice.reason];
    case 'ratingRaised': {
      const { key, rating, availablePoints } = notice;
      const label = key.charAt(0).toUpperCase() + key.slice(1);
      return `${label} raised to ${rating}. ${availablePoints} points available.`;
    }
    case 'rosterChanged':
      return `${notice.action === 'deleteSlot' ? 'Character and adventure deleted.' : 'Roster reset.'} ${notice.count} / ${MAX_CHARACTERS} slots.`;
    default:
      return messages[notice.kind];
  }
}

export function saveStatus(notice: SaveNotice): string {
  return noticeText(notice) + (notice.trapDetected ? ' Trap detected.' : '');
}
