import type { CharacterData } from '../game/character';
import { CLASS_ACTION_DEFINITIONS, classActions, getClericPool, getNukeDamage } from '../game/combat-actions';
import { actionArtIcon } from './ui-art';
import { healthOutcome } from './health-outcome';

export function battleMeter(value: number, maximum: number, kind: 'health' | 'resources') {
  const fill = maximum > 0 ? Math.max(0, Math.min(100, (100 * value) / maximum)) : 0;
  return `<span class="battle-meter battle-meter-${kind}" aria-hidden="true" style="--battle-meter-fill:${fill}%"></span>`;
}

export function classActionValues(character: CharacterData): string {
  const actions = classActions(character);
  if (character.specialization === 'scout')
    return '<p>Wild Senses · +2 Navigation and Detection dice. Beat enemy initiative successes with Cunning + Detection to start with one Exploit stack.</p>';
  const action = actions[0];
  const { label } = CLASS_ACTION_DEFINITIONS[action];
  return action === 'nuke'
    ? `<p aria-label="Character Nuke damage">${label} · ${healthOutcome('player-damage', `${getNukeDamage(character)} base damage`)}</p>`
    : action === 'heal'
      ? `<p aria-label="Heal and Smite pool">Heal · ${healthOutcome('player-healing', `${getClericPool(character)}d10`)} · Smite · ${healthOutcome('player-damage', `${getClericPool(character, 'smite')}d10`)}</p>`
      : '';
}

export function classActionDetails(character: CharacterData): string {
  const actions = classActions(character);
  return (
    classActionValues(character) +
    (character.classId === 'wizard'
      ? `<p>Preparation · ${getNukeDamage(character)} total across all slots (Cunning + Arcana).</p>`
      : '') +
    (character.specialization === 'cultist'
      ? '<p>Pacts · ' +
        (1 + character.skills.willpower) +
        ' total ranks (1 + Willpower). Pay 1 Health per rank each turn, including the turn you sign. Arcana increases power. Empty Devotion doubles it. Aid heals before upkeep. Set rank 0 to dismiss.</p>'
      : '') +
    (character.specialization === 'priest'
      ? '<p>Sanctuary · After Defense, each success blocks one damage. At full Devotion roll half of Resistance + Medicine, rounded down. Spending Devotion weakens this shield.</p>'
      : '') +
    (character.specialization === 'paladin'
      ? '<p>Divine Presence · Roll once each round. Inspiration adds attack and Defense dice per success. Fear removes enemy attack and Defense dice instead. At full or empty Devotion roll half Resistance or Prowess respectively, plus twice Arcana. The pool fades to zero at midpoint.</p>'
      : '') +
    (character.specialization === 'hierophant'
      ? '<p>Equilibrium · At half Devotion, add 25% to base Heal, Smite and Defense dice. Both middle values qualify. The bonus fades toward either end. Extra dice round down.</p>'
      : '') +
    (character.specialization === 'champion'
      ? '<p>Attack and Defense tens grant two more dice, including bonus tens.</p>'
      : '') +
    actions
      .map((action) => {
        const { label, description: standard } = CLASS_ACTION_DEFINITIONS[action];
        if (action === 'study' && character.specialization === 'necromancer')
          return '<p class="class-action-description"><strong>Study</strong> · Reserve Mana for up to four undead types or Rest. Release a group to dismiss it and reclaim Mana. Survivors keep injuries between encounters.</p>';
        if (action === 'study' && character.specialization === 'evoker')
          return '<p class="class-action-description"><strong>Study</strong> · Reserve Mana for Explosion or Rest. Rest restores 10% Concentration per point each turn.</p>';
        if (action === 'study' && character.specialization === 'abjurer')
          return '<p class="class-action-description"><strong>Study</strong> · Sustain Enfeeblement, Retribution, Immolation and Celerity. Rest restores Concentration. Release an aura to recover its points.</p>';
        if (action === 'momentum' && character.specialization === 'guardian')
          return '<p class="class-action-description"><strong>Momentum</strong> · Attack with one fewer die to gain a stack. Each stack adds two Defense dice. Pay one Stamina per current stack.</p>';
        if (action === 'momentum' && character.specialization === 'spellsword')
          return '<p class="class-action-description"><strong>Momentum</strong> · Attack with one fewer die. Strike to build Stamina. Momentum builds a stack even on a miss. It costs one Stamina per existing stack, so the first is free. Release an empty enchantment for free to Strike again.</p>';
        const description =
          action === 'momentum' && character.specialization === 'berserker'
            ? 'Attack with one fewer die than Strike, then gain a stack even on a miss. Pay one Stamina per existing stack and earn none from this attack. Each stack adds two Strike dice and no Defense. Attack or use Momentum to avoid losing half your stacks, rounded up.'
            : standard;
        return `<p class="class-action-description"><strong>${actionArtIcon(action)}${label}</strong> · ${description}</p>`;
      })
      .join('')
  );
}
