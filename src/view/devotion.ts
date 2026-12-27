import { devotionPool, equilibrium } from '../game/devotion';
import type { BattleClassAction } from '../game/types';
import type { BattleViewModel } from '../presentation/battle-view-model';

function percent(value: number) {
  return Math.round(value * 1000) / 10 + '%';
}

export function devotionMeter(action: BattleClassAction) {
  if (action.kind !== 'cleric') return '';
  const { currentResources: current, maxResources: max } = action;
  const fill = max ? current / max : 0;
  return `<div class="devotion"><span>Devotion</span><strong>${percent(fill)}</strong>
 <div class="devotion-track" role="meter" aria-label="Devotion" aria-valuemin="0" aria-valuemax="${max}" aria-valuenow="${current}" aria-valuetext="${current} of ${max}, ${percent(fill)}">
 <i style="width:${fill * 100}%"></i></div></div>`;
}

export function equilibriumPreview({ state, projectedResources }: BattleViewModel) {
  const { classAction, heroPools } = state;
  if (classAction.kind !== 'cleric' || classAction.path !== 'hierophant') return '';
  const next = { ...classAction, currentResources: projectedResources };
  const pool = (name: string, base: number) => {
    const total = devotionPool(next, base);
    return `<span>${name} <b>${total}d10</b> <em>(+${total - base})</em></span>`;
  };
  const forecast = projectedResources === classAction.currentResources ? '' : ' after Growth';
  return `<div role="group" aria-label="Equilibrium" class="equilibrium">
 <strong>Equilibrium +${percent(equilibrium(next))}${forecast}</strong>
 <div>${pool('Smite', classAction.smitePool)}${pool('Heal', classAction.pool)}${pool('Defense', heroPools.defense)}</div></div>`;
}
