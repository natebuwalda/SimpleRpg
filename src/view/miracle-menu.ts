import { Battle } from '../game/battle';
import { CLASS_ACTION_DEFINITIONS, MIRACLES, type Miracle } from '../game/combat-actions';
import { miracleCost, priestPowers } from '../game/priest';
import type { BattleState } from '../game/types';
import type { Submenu } from './submenu';

export function miracleMenu(state: BattleState, onConfirm: Submenu<Miracle>['onConfirm']): Submenu<Miracle> {
  const action = state.classAction;
  if (action.kind !== 'cleric' || action.path !== 'priest') throw Error('Only Priests invoke miracles.');
  const battle = new Battle(state);
  const { currentResources } = battle.heroStart;
  const power = priestPowers({ ...action, currentResources });
  return {
    title: 'Miracles',
    summary: currentResources + ' Devotion at turn start',
    hint: 'Spending weakens Sanctuary',
    choices: MIRACLES.map((value) => {
      const { label, description } = CLASS_ACTION_DEFINITIONS[value];
      const cost = miracleCost(value, action.maxResources);
      const left = currentResources - cost;
      const detail =
        value === 'restoration'
          ? 'Heal up to ' + power.restoration + ' Health.'
          : value === 'divineWrath'
            ? power.divineWrath + ' damage before Defense.'
            : description;
      return {
        value,
        label,
        detail,
        status: 'Cost ' + cost,
        confirm: 'Invoke',
        preview: () => ({
          text:
            left +
            ' Devotion left · Sanctuary ' +
            priestPowers({ ...action, currentResources: Math.max(0, left) }).sanctuary +
            'd10',
          reason: battle.unavailableReason(value),
        }),
      };
    }),
    onConfirm,
  };
}
