import { Battle } from '../game/battle';
import { withElixir } from '../game/consumable-effects';
import {
  EMPOWER_COST,
  EMPOWER_ATTACKS,
  empoweredDice,
  sacrificeGain,
  weakest,
  type HostCommand,
} from '../game/undead-commands';
import { isNecromancer, living, UNDEAD, unitStats, type UndeadKind } from '../game/undead';
import type { BattleState } from '../game/types';
import type { Submenu } from './submenu';

type Order = { type: HostCommand; slot: UndeadKind };
export function undeadMenu(state: BattleState, onConfirm: Submenu<Order>['onConfirm']): Submenu<Order> {
  const action = state.classAction;
  if (!isNecromancer(action)) throw Error('Only Necromancers command undead.');
  const battle = new Battle(state);
  const { currentResources: mana, concentration } = battle.heroStart;
  const focus = concentration ?? action.concentration;
  const hero = withElixir(state.baseCharacter, state.items.activeElixir);
  const choices: Submenu<Order>['choices'] = [];
  for (const group of action.host.groups) {
    const victim = weakest(group);
    if (!victim) continue;
    const slot = group.kind,
      name = UNDEAD[slot].name;
    const { attack } = unitStats(slot, hero, focus);
    const gain = sacrificeGain(action, slot, mana, focus);
    const boosted = group.units.filter((u) => u.hp && u.empowered).length;
    choices.push(
      {
        value: { type: 'empower', slot },
        label: 'Empower ' + name,
        status: EMPOWER_COST + ' Mana · ' + living(group) + ' alive',
        detail: 'Each living servant gains 50% more dice for its next ' + EMPOWER_ATTACKS + ' attacks.',
        confirm: 'Empower ' + name,
        preview: () => ({
          reason: battle.unavailableReason('empower', undefined, slot),
          text:
            attack +
            'd10 → ' +
            (attack + empoweredDice(attack)) +
            'd10 each at projected Concentration.' +
            (boosted ? ' Refreshes ' + boosted + ' empowered.' : ''),
        }),
      },
      {
        value: { type: 'sacrifice', slot },
        label: 'Sacrifice ' + name,
        status: 'Weakest · ' + victim.hp + ' HP',
        detail:
          'Consume one servant. Recover up to ' +
          UNDEAD[slot].cost +
          ' Mana and 25% Concentration. Its place stays reserved.',
        confirm: 'Sacrifice ' + name,
        preview: () => ({
          danger: true,
          reason: battle.unavailableReason('sacrifice', undefined, slot),
          text:
            '+' +
            gain.mana +
            ' Mana · +' +
            Math.round(gain.focus * 100) +
            '% Concentration · ' +
            (living(group) - 1) +
            ' left. Raise Dead can replace it.',
        }),
      },
    );
  }
  return {
    title: 'Command',
    summary: mana + ' Mana free · ' + Math.round(focus * 100) + '% Concentration',
    hint: 'One turn · Choose a group and action',
    choices,
    onConfirm,
  };
}
