import { World } from '../game/world';
import { BossRoomAccess } from '../game/boss-room';
import type { Checkpoint } from '../game/types';
import { projectAdventure, type RosterSlot } from '../game/roster';
import { characterVitals } from './adventure-view-model';

const title = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);
function waveProgress(checkpoint: Checkpoint): string {
  const count = checkpoint.world.encounters.length;
  const room = new BossRoomAccess(checkpoint).status;
  const status =
    room === 'none'
      ? ''
      : room === 'defeated'
        ? ' · Boss defeated'
        : room === 'open'
          ? ' · Boss room unlocked'
          : ' · Boss room sealed';
  return `${count - new World(checkpoint).remainingMonsterCount} / ${count} monsters defeated${status}`;
}

export function rosterSlotViewModel(slot: RosterSlot) {
  const checkpoint = projectAdventure(slot);
  const defeated = slot.adventure?.status === 'defeated';
  const progress = checkpoint ? waveProgress(checkpoint) : '';
  const location = checkpoint ? title(checkpoint.world.tileset) : '';
  const maxHp = checkpoint ? characterVitals(checkpoint).maxHp : 0;
  const status = checkpoint
    ? `${defeated ? 'Defeated' : location} · ${progress}`
    : 'Adventure ready to start';
  const [playLabel, shortLabel] = slot.needsSkillRespec
    ? ['Choose Skills', 'Choose Skills']
    : defeated
      ? ['Restart adventure', 'Restart']
      : checkpoint
        ? ['Resume adventure', 'Resume']
        : ['New Adventure', 'New Adventure'];

  return { progress, location, maxHp, status, defeated, playLabel, shortLabel, checkpoint };
}
