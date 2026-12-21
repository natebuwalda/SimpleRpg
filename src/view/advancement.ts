import { Character } from '../game/character';
import { availablePoints, effectiveCharacter, spendPoint, type Rating } from '../game/progression';
import { SKILL_KEYS } from '../game/skills';
import type { Checkpoint } from '../game/types';

const advancementRatings: Rating[] = SKILL_KEYS.map((key) => ({ group: 'skills', key }));

export function advancementControls(
  { character, progression }: Pick<Checkpoint, 'character' | 'progression'>,
  canSpend: boolean,
): string {
  const points = availablePoints(progression);
  return canSpend && points > 0
    ? `<div class="advancement-controls">${advancementRatings
        .map((rating) => {
          const { key } = rating;
          const supported = new Character(effectiveCharacter(character, spendPoint(progression, rating)))
            .hasSupportedCombatPools;
          return `<button type="button" data-rating="${key}" ${supported ? '' : 'disabled'}>Raise ${key[0].toUpperCase() + key.slice(1)}</button>`;
        })
        .join('')}</div>`
    : '';
}
