import { sanctuaryOffers } from '../game/sanctuary';
import { SANCTUARIES } from '../game/secret-room';
import type { Checkpoint } from '../game/types';

export function sanctuaryPanel(cp: Checkpoint, canChange: boolean) {
  const offers = sanctuaryOffers(cp);
  if (!offers.length) return '';
  const id = cp.character.classId;
  const description = {
    warrior: 'Upgrade your equipped weapon. Keep its attributes and affixes.',
    wizard: 'Receive one piece of Epic equipment for this wave tier.',
    cleric: 'Excess Health lasts until lost. Ordinary healing cannot replenish it.',
    rogue: 'Alchemist · Choose one potion. You have ' + cp.gold + ' gold.',
  }[id];
  return `<section class="nearby-chest" aria-label="Class sanctuary"><h2>${SANCTUARIES[id]}</h2><p>${description}</p>${offers.map((o) => `<button type="button" class="roster-wide" data-action="useSanctuary" data-service="${o.service}" ${!canChange || o.disabled ? 'disabled data-unavailable' : ''}>${o.label}</button>`).join('')}</section>`;
}
