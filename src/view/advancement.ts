import { Character } from '../game/character';
import { Progression, type Rating } from '../game/progression';
import { ACTIVE_SKILLS } from '../game/skills';
import type { Checkpoint } from '../game/types';

const advancementRatings: Rating[] = ACTIVE_SKILLS.map((key) => ({ group: 'skills', key }));

export function skillPointIndicator(progression: Checkpoint['progression'], shortcut = false): string {
  const points = new Progression(progression).availablePoints;
  if (points <= 0n) return '';
  const label = `${points} skill point${points === 1n ? '' : 's'}`;
  return shortcut
    ? `<button type="button" class="skill-point-shortcut" data-open-skills>Spend ${label}</button>`
    : `<span class="skill-point-badge">${label} available</span>`;
}

export function advancementControls(
  { character, progression }: Pick<Checkpoint, 'character' | 'progression'>,
  canSpend: boolean,
): string {
  const points = new Progression(progression).availablePoints;
  return canSpend && points > 0
    ? `<div class="advancement-controls" role="group" aria-label="Spend skill points" tabindex="-1">${advancementRatings
        .map((rating) => {
          const { key } = rating;
          const supported = new Character(
            new Progression(new Progression(progression).spendPoint(rating)).applyTo(character),
          ).hasSupportedCombatPools;
          return `<button type="button" data-rating="${key}" ${supported ? '' : 'disabled'}>Raise ${key[0].toUpperCase() + key.slice(1)}</button>`;
        })
        .join('')}</div>`
    : '';
}
