import type { CharacterData } from '../game/character';
import { CLASS_ACTION_DEFINITIONS, classActions, getClericPool, getNukeDamage } from '../game/combat-actions';
import { actionArtIcon } from './ui-art';
import { healthOutcome } from './health-outcome';

export function resourceText(current: number, maximum: number): string {
  return `${current} / ${maximum} Resources`;
}

export function classActionDetails(character: CharacterData): string {
  const actions = classActions(character);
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
    (character.specialization === 'champion'
      ? '<p>Attack and Defense tens grant two more dice, including bonus tens.</p>'
      : '') +
    actions
      .map((action) => {
        const { label, description: standard } = CLASS_ACTION_DEFINITIONS[action];
        const description =
          action === 'momentum' && character.specialization === 'berserker'
            ? 'Attack with one fewer die than Strike, then gain a stack even on a miss. Pay one Resource per existing stack and earn none from this attack. Each stack adds two Strike dice and no Defense. Attack or use Momentum to avoid losing half your stacks, rounded up.'
            : standard;
        return `<p class="class-action-description"><strong>${actionArtIcon(action)}${label}</strong> · ${description}</p>`;
      })
      .join('')
  );
}
