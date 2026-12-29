import { resourceName } from '../game/combat-actions';
import { Battle } from '../game/battle';
import { AFFIX_LABELS, GEAR_AFFIXES, type GearAffix } from '../game/affixes';
import { gazeInBindPreview } from '../game/boss-combat';
import { actionArtIcon } from './ui-art';
import type { BattleState } from '../game/types';

export function affixDescription(affix: GearAffix, tier: number, resource: string): string {
  const cost = `${tier} ${resource}`;
  switch (affix) {
    case 'aid':
      return `${cost}. Restore ${tier} Health at the start of each of your next two turns.`;
    case 'harm':
      return `${cost}. Deal ${tier} direct damage at the start of each of the target's next two turns.`;
    case 'growth':
      return `Gain 1 ${resource} at the start of each of your next ${tier} ${tier === 1 ? 'turn' : 'turns'}.`;
    case 'bind':
      return `Spend up to ${cost} to lower the target's initiative successes next round.`;
  }
}

export function bindPreviewText(battle: BattleState, amount: number, enemyName: string): string {
  const order = new Battle(battle).previewBind(amount);
  if (!order) return '';
  const enemy = order.find((entry) => entry.combatant === 'enemy')!;
  const first = order[0].combatant === 'hero' ? 'You' : enemyName;
  const announcedGaze = gazeInBindPreview(battle) && !battle.bossEffects.gazeQueued;
  const condition = announcedGaze ? ' if Petrifying Gaze lands' : '';
  return `${first} would act first next round${condition}. ${enemyName}: ${enemy.successes} ${enemy.successes === 1 ? 'success' : 'successes'}.`;
}

export function gearActionsPanel(battle: BattleState, bindDraft: string, enemyName: string): string {
  const resource = resourceName(battle.baseCharacter);
  const encounterRules = new Battle(battle);
  const { gearActions } = battle;
  const actions = GEAR_AFFIXES.filter((affix) => gearActions[affix] !== undefined);
  if (actions.length === 0) return '';
  const { currentResources } = encounterRules.heroStart;
  const maxBind = Math.min(currentResources, gearActions.bind ?? 0);
  const amount = bindDraft === '' ? NaN : Number(bindDraft);
  const bindReason = encounterRules.unavailableReason('bind', amount);
  const entries = actions.map((affix) => {
    const reason = encounterRules.unavailableReason(affix, amount);
    return `<div><button type="button" data-combat-command data-action="${affix}" aria-describedby="${affix}-effect ${affix}-reason" ${reason ? 'disabled data-unavailable' : ''}>${actionArtIcon(affix)}${AFFIX_LABELS[affix]}</button>
      <p id="${affix}-effect">${affixDescription(affix, gearActions[affix]!, resource)}</p>
      <p id="${affix}-reason" class="action-reason" ${reason ? '' : 'hidden'}>${reason ?? ''}</p></div>`;
  });
  const projectedBalance = `${currentResources} ${resource}`;
  const forecast = battle.bossEffects.venomTicks
    ? `Projected balance at turn start: ${projectedBalance}.`
    : `Growth brings you to ${projectedBalance} at turn start.`;
  const projection =
    currentResources > battle.classAction.currentResources
      ? `<p aria-label="${resource} at turn start">${forecast}</p>`
      : '';
  return `<fieldset class="gear-actions"><legend>Gear actions</legend>
    ${projection}
    <div class="gear-action-grid">${entries.join('')}</div>
    ${
      maxBind > 0
        ? `<label class="study-amount">${resource} to spend <input id="bind-amount" type="number" inputmode="numeric" min="1" max="${maxBind}" step="1" aria-invalid="${!!bindReason}" aria-describedby="bind-preview"></label>
      <div aria-label="Bind preview" role="status"><p id="bind-preview">${bindReason ?? bindPreviewText(battle, amount, enemyName)}</p></div>`
        : ''
    }
  </fieldset>`;
}
