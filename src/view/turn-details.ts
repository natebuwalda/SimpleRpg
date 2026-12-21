import type { TurnRolls } from '../game/types';
import { healthOutcome, type HealthOutcomeKind } from './health-outcome';
import type { EncounterLogEntry } from '../application/encounter-log';
import { consumableLabel, describeConsumableUse } from './items';
import { readConsumable } from '../game/consumables';
import { AFFIX_LABELS } from '../game/affixes';
import { CLASS_ACTION_DEFINITIONS } from '../game/combat-actions';
import type { PoolRoll } from '../game/dice';
import {
  GAZE_PENALTY,
  MAUL_DICE,
  MURK_PENALTY,
  OGRE_ATTACK_BONUS,
  OGRE_DEFENSE_PENALTY,
  SLYMOK_DEFENSE_SWING,
  STITCH_INTERRUPT,
} from '../game/boss-combat';

function diceText(label: string, roll: PoolRoll): string {
  return `<p aria-label="${label}"><strong>${label}</strong><br>Original: ${roll.original.join(', ')}. Bonus: ${roll.bonus.join(', ') || 'none'}. Successes: ${roll.successes}.</p>`;
}
function attackEffects({
  attacker,
  resourceGain,
  stacksAdded,
  absorbed,
}: Extract<TurnRolls[number], { kind: 'attack' }>): string {
  return [
    resourceGain ? `Gained ${resourceGain} Resource.` : '',
    stacksAdded ? `Added ${stacksAdded} Exploit stack.` : '',
    attacker === 'enemy' && absorbed ? `Shield absorbed ${absorbed} damage.` : '',
  ]
    .filter(Boolean)
    .join(' ');
}

function describeTurnEntry(
  entry: TurnRolls[number],
  enemyName: string,
  format: 'plain' | 'compact' | 'detailed' = 'plain',
): string {
  const compact = format === 'compact';
  const health = (kind: HealthOutcomeKind, amount: number, text: string) =>
    format !== 'plain' && amount > 0 ? healthOutcome(kind, text) : text;
  const describeAttack = (entry: Extract<TurnRolls[number], { kind: 'attack' }>) => {
    const { attacker, roll, absorbed = 0 } = entry;
    const effects = attackEffects(entry);
    const name = attacker === 'hero' ? 'You' : enemyName;
    const damage = roll.damage - absorbed;
    const applied = health(
      attacker === 'hero' ? 'player-damage' : 'monster-damage',
      damage,
      compact && !damage ? 'no damage' : `${damage} damage`,
    );
    const outcome = compact ? applied : `${roll.attack.successes} vs ${roll.defense.successes} → ${applied}`;
    const { attack, defense } = roll;
    if (!compact) return `${name}: ${outcome}.${effects ? ' ' + effects : ''}`;
    const attackText = `${attack.successes} attack ${attack.successes === 1 ? 'success' : 'successes'}`;
    const defenseText = `${defense.successes} defense ${defense.successes === 1 ? 'success' : 'successes'}`;
    return `<span class="turn-attacker">${name}:</span> <span class="turn-damage">${outcome}.</span> <span class="turn-rolls"><span>${attackText}</span> <span class="turn-versus">vs</span> <span>${defenseText}</span><span class="turn-roll-period">.</span></span>${effects ? ` <span class="turn-effects">${effects}</span>` : ''}`;
  };
  switch (entry.kind) {
    case 'exploit':
      return `Exploit: ${health('player-damage', entry.damage, `${entry.damage} direct damage`)}. Converted ${entry.stacks} stacks and gained ${entry.resourceGain} Resources. ${entry.currentResources} remaining.`;
    case 'momentum':
      return `Momentum: 1 stack gained (${entry.stacks} total). Spent ${entry.cost} Resources. ${entry.currentResources} remaining.`;
    case 'nuke':
      return `Nuke: ${health('player-damage', entry.damage, `${entry.damage} damage`)}. ${enemyName} blocked ${Math.min(entry.baseDamage, entry.defense.successes)} of ${entry.baseDamage} with Defense. Spent 1 Resource. ${entry.currentResources} remaining.`;
    case 'monsterGuarded':
      return `${enemyName} used Guarded to absorb ${entry.absorbed} damage.`;
    case 'monsterRegenerating':
      return `${enemyName} regenerated ${health('monster-healing', entry.healed, `${entry.healed} Health`)}. ${entry.remaining} ${entry.remaining === 1 ? 'heal' : 'heals'} left.`;
    case 'monsterFrenzied':
      return `${enemyName} became Frenzied and gained ${entry.bonus} attack dice.`;
    case 'bossWindUp':
      return `${enemyName} paws the ground. Charge is next.`;
    case 'bossCharge':
      return `${enemyName} Charges with +${entry.bonus} attack dice.`;
    case 'bossMurk':
      return `${enemyName} creates fog. Your next basic attack loses ${MURK_PENALTY} dice.`;
    case 'bossFogCleared':
      return 'Murk cleared.';
    case 'bossParry':
      return `${enemyName} takes a Parry stance.`;
    case 'bossCounter':
      return `${enemyName} counters your basic attack.`;
    case 'bossMaul':
      return `${enemyName} uses Maul with +${MAUL_DICE} attack dice.`;
    case 'bossRecover':
      return `${enemyName} recovers and skips its attack.`;
    case 'bossVenomApplied':
      return `${enemyName} applies Venom for your next two turns.`;
    case 'bossVenomTick':
      return `Venom: ${health('monster-damage', entry.damage, `${entry.damage} damage`)}. ${entry.remaining} ticks left.${entry.absorbed ? ' Shield absorbed the tick.' : ''}${entry.resourceGain ? ' Gained 1 Resource.' : ''}`;
    case 'bossGazeWarning':
      return `${enemyName} fixes its gaze on you. Petrifying Gaze is next.`;
    case 'bossGaze':
      return `Petrifying Gaze lowers your initiative successes by ${GAZE_PENALTY} next round.`;
    case 'bossGazeExpired':
      return 'Petrifying Gaze expired.';
    case 'bossStitchPrep':
      return `${enemyName} prepares Stitch Flesh. Deal ${STITCH_INTERRUPT} Health damage to interrupt it.`;
    case 'bossStitchHeal':
      return format !== 'plain'
        ? `Stitch Flesh: ${health('monster-healing', entry.healed, `${entry.healed} Health restored`)}.`
        : `Stitch Flesh restores ${entry.healed} Health.`;
    case 'bossStitchInterrupted':
      return 'Stitch Flesh interrupted. The Flesh Golem attacks instead.';
    case 'bossBreakChains':
      return `Break Chains: +${OGRE_ATTACK_BONUS} attack and −${OGRE_DEFENSE_PENALTY} Defense dice for the encounter.`;
    case 'bossPuffUp':
      return `Slymok puffs up. +${SLYMOK_DEFENSE_SWING} Defense dice for your next action.`;
    case 'bossDeflate':
      return `Slymok deflates. −${SLYMOK_DEFENSE_SWING} Defense dice for your next action.`;
    case 'bossSlymokDefenseExpired':
      return 'Slymok returns to normal Defense.';
    case 'execute':
      return 'Execute: Target defeated.';
    case 'openingPrepare':
      return `Opening Prepare: ${entry.successes} initiative successes for round one. Stealth active. Spent 1 Resource. ${entry.currentResources} remaining.`;
    case 'prepare':
      return `Prepare: ${entry.successes} initiative successes next round. Stealth active. Spent 1 Resource. ${entry.currentResources} remaining.`;
    case 'stealth': {
      const outcome = entry.detected
        ? `${enemyName} detects you and acts.`
        : `${enemyName} skips its action.`;
      return `Stealth: ${entry.cunning.successes} vs ${entry.detection.successes}. ${outcome}`;
    }
    case 'study':
      return entry.released
        ? `Study: Released ${entry.released} reserved Resources. ${entry.currentResources} available.`
        : `Study: Reserved ${entry.reservedResources} Resources for Shield. ${entry.currentResources} available.`;
    case 'heal':
      return `Heal: ${health('player-healing', entry.amount, `${entry.amount} Health restored`)}. Spent 1 Resource. ${entry.currentResources} remaining.`;
    case 'smite':
      return `Smite: ${health('player-damage', entry.amount, `${entry.amount} direct damage`)}. Gained 1 Resource. ${entry.currentResources} remaining.`;
    case 'affixCast': {
      if (entry.affix === 'bind')
        return `Bind: Spent ${entry.cost} to reduce ${enemyName}'s initiative successes next round.`;
      const spent = entry.cost ? ` Spent ${entry.cost} ${entry.cost === 1 ? 'Resource' : 'Resources'}.` : '';
      return `${AFFIX_LABELS[entry.affix]}: Active for ${entry.duration} ${entry.duration === 1 ? 'turn' : 'turns'}.${spent}`;
    }
    case 'affixTick': {
      const effect =
        entry.affix === 'aid'
          ? health('player-healing', entry.amount, `${entry.amount} Health restored`)
          : entry.affix === 'harm'
            ? `${health('player-damage', entry.amount, `${entry.amount} direct damage`)} to ${enemyName}`
            : `${entry.amount} Resource gained`;
      return `${AFFIX_LABELS[entry.affix]}: ${effect}.${entry.remaining ? '' : ' Effect expired.'}`;
    }
    case 'bindExpired':
      return 'Bind expired.';
    case 'itemUsed':
      return format !== 'plain' && readConsumable(entry.item)?.kind === 'health-potion'
        ? `${consumableLabel(entry.item)}: ${health('player-healing', entry.amount, `${entry.amount} Health restored`)}.`
        : describeConsumableUse(entry.item, entry.amount);
    case 'attack':
      return describeAttack(entry);
  }
}

export function rollDetails(turn: TurnRolls | null | undefined, enemyName: string): string {
  if (!turn) return '';
  const exchanges = turn
    .map((entry) => {
      if (entry.kind === 'momentum')
        return `<p>Momentum gained. No roll.</p><p>${describeTurnEntry(entry, enemyName, 'detailed')}</p>`;
      if (entry.kind === 'nuke')
        return (
          diceText(`${enemyName} defense dice`, entry.defense) +
          `<p>${describeTurnEntry(entry, enemyName, 'detailed')}</p>`
        );
      if (entry.kind === 'stealth')
        return (
          diceText('Your Stealth dice', entry.cunning) +
          diceText(`${enemyName} detection dice`, entry.detection) +
          `<p>${describeTurnEntry(entry, enemyName, 'detailed')}</p>`
        );
      if (entry.kind === 'heal' || entry.kind === 'smite') {
        return (
          diceText(`${CLASS_ACTION_DEFINITIONS[entry.kind].label} dice`, entry.roll) +
          `<p>${describeTurnEntry(entry, enemyName, 'detailed')}</p>`
        );
      }
      if (entry.kind !== 'attack')
        return `<p>${describeTurnEntry(entry, enemyName, 'detailed')} No roll.</p>`;
      const hero = entry.attacker === 'hero';
      const effects = attackEffects(entry);
      return (
        diceText(hero ? 'Your attack dice' : `${enemyName} attack dice`, entry.roll.attack) +
        diceText(hero ? `${enemyName} defense dice` : 'Your defense dice', entry.roll.defense) +
        (effects ? `<p>${effects}</p>` : '')
      );
    })
    .join('');
  const noCounterattack = turn.length === 1 && turn[0].kind === 'attack' && turn[0].attacker === 'hero';
  return `<details class="game-details combat-inspection" name="combat-inspection" data-roll-details><summary>Roll details</summary><div class="detail-content" tabindex="0">
    <h2>Turn result</h2><p aria-label="Full turn result">${formattedTurnSummary(turn, enemyName)}</p>${exchanges}${noCounterattack ? '<p>No counterattack.</p>' : ''}
    <p>8–10 succeeds. Each original 10 adds one bonus die. Bonus dice never add another. Ties favor the defender.</p>${turn.some((entry) => entry.kind === 'stealth') ? `<p>${enemyName} detects Stealth on a tie.</p>` : ''}</div></details>`;
}
export function turnSummary(turn: TurnRolls, enemyName: string): string {
  return turn.map((entry) => describeTurnEntry(entry, enemyName)).join(' ');
}

function formattedTurnSummary(turn: TurnRolls, enemyName: string): string {
  return turn.map((entry) => describeTurnEntry(entry, enemyName, 'detailed')).join('<br>');
}

export function turnResult(turn: TurnRolls, enemyName: string): string {
  if (!turn.length) return '';
  return `<ol class="description combat-result turn-result" role="list" aria-label="Last turn">${turn
    .map((entry) => `<li>${describeTurnEntry(entry, enemyName, 'compact')}</li>`)
    .join('')}</ol>`;
}

export function combatHistory(
  history: readonly EncounterLogEntry[],
  enemyName: string,
  open: boolean,
): string {
  return `<details class="game-details combat-inspection" name="combat-inspection" data-combat-log ${open ? 'open' : ''}><summary>Combat log</summary><div class="detail-content" tabindex="0">${
    history.length
      ? history
          .map(
            (entry) =>
              `<section><h2>${entry.kind === 'prelude' ? 'Before round one' : `Round ${entry.round}${entry.pending ? ' · in progress' : ''}`}</h2><p>${formattedTurnSummary(entry.rolls, enemyName)}</p></section>`,
          )
          .join('')
      : '<p>Resolved turns will appear here.</p>'
  }</div></details>`;
}
