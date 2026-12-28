import { pactPreview } from './pact-menu';
import { priestPowers } from '../game/priest';
import { presencePool, devotionShift } from '../game/paladin';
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

export function devotionPreview({ state, projectedResources }: BattleViewModel) {
  const { classAction, heroPools } = state;
  if (classAction.kind !== 'cleric') return '';
  if (classAction.path === 'cultist') return pactPreview(state);
  if (classAction.path === 'priest') {
    const now = priestPowers(classAction);
    const next = priestPowers({ ...classAction, currentResources: projectedResources });
    return (
      '<div role="group" aria-label="Priest powers" class="equilibrium"><strong>Sanctuary · ' +
      now.sanctuary +
      'd10</strong> · Divine Light ' +
      next.divineLight +
      '<br>Prayer +' +
      next.gain +
      ' Devotion · +' +
      next.prayer +
      ' Health</div>'
    );
  }
  if (classAction.path === 'paladin') {
    const pool = presencePool(state);
    const pending = state.heroPending && state.lastTurn?.find((e) => e.kind === 'presence');
    const title = pending
      ? pending.effect + ' · ' + pending.roll.successes + ' successes'
      : pool
        ? pool.effect + ' · ' + pool.dice + 'd10'
        : 'Presence · Neutral';
    const cost = -devotionShift('judgment', projectedResources, classAction.maxResources);
    const gain = devotionShift('domination', projectedResources, classAction.maxResources);
    const detail = cost
      ? 'Judgment +' + 2 * cost + ' dice · −' + cost
      : gain
        ? 'Domination heals up to ' + gain + ' · +' + gain
        : 'Consecrate / Desecrate ±' +
          devotionShift('consecrate', projectedResources, classAction.maxResources);
    return (
      '<div role="group" aria-label="Divine Presence" class="equilibrium"><strong>' +
      title +
      '</strong><br>' +
      detail +
      ' Devotion</div>'
    );
  }
  if (classAction.path !== 'hierophant') return '';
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
