import type { CharacterData } from '../game/character';
import {
  CLASS_ACTION_DEFINITIONS,
  CLASS_DEFINITIONS,
  getClericPool,
  getNukeDamage,
} from '../game/combat-actions';
import { actionArtIcon } from './ui-art';
import { healthOutcome } from './health-outcome';

export function resourceText(current: number, maximum: number): string {
  return `${current} / ${maximum} Resources`;
}

export function classActionDetails(character: CharacterData): string {
  const actions = CLASS_DEFINITIONS[character.classId].classActions;
  const action = actions[0];
  const { label } = CLASS_ACTION_DEFINITIONS[action];
  const values =
    action === 'nuke'
      ? `<p aria-label="Character Nuke damage">${label} · ${healthOutcome('player-damage', `${getNukeDamage(character)} base damage`)}</p>`
      : action === 'heal'
        ? `<p aria-label="Heal and Smite pool">Heal · ${healthOutcome('player-healing', `${getClericPool(character)}d10`)} · Smite · ${healthOutcome('player-damage', `${getClericPool(character, 'smite')}d10`)}</p>`
        : '';
  return (
    values +
    actions
      .map((action) => {
        const { label, description } = CLASS_ACTION_DEFINITIONS[action];
        return `<p class="class-action-description"><strong>${actionArtIcon(action)}${label}</strong> · ${description}</p>`;
      })
      .join('')
  );
}
