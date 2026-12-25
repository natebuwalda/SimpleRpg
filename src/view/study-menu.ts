import { Battle } from '../game/battle';
import { SLOT_NAMES, type StudySlot } from '../game/preparation';
import type { BattleState } from '../game/types';
import type { Submenu } from './submenu';

const slots = Object.keys(SLOT_NAMES) as StudySlot[];
const effects = {
  shield: 'Block 1 damage per point each hit to protect Concentration.',
  nuke: 'Full power at 1 point. Casting costs 1 more.',
  missile: 'On a Magic success, add 1 die per point before Defense.',
  rest: 'Regain 10% Concentration per point at turn start.',
};

export function studyMenu(
  state: BattleState,
  onConfirm: Submenu<StudySlot>['onConfirm'],
): Submenu<StudySlot> {
  const battle = new Battle(state);
  const action = state.classAction;
  if (action.kind !== 'nuke') throw new Error('Only Wizards can Study.');
  const available = battle.heroStart.currentResources;
  return {
    title: 'Study',
    summary: `${available} / ${action.maxResources} Resources free`,
    hint: 'Confirming uses one turn',
    choices: slots.map((slot) => {
      const label = SLOT_NAMES[slot];
      const held = action.slots[slot];
      return {
        value: slot,
        label,
        detail: effects[slot],
        status: held ? `${held} reserved` : '',
        confirm: (held ? 'Release ' : 'Prepare ') + label,
        amount:
          held || !available || slot === 'nuke'
            ? undefined
            : { label: 'Resources to reserve', max: available },
        preview(value) {
          const reason = battle.unavailableReason('study', value, slot);
          const free = available + held - (held ? 0 : value);
          const change = held
            ? `Return ${held} from ${label}`
            : {
                shield: `Block ${value} per hit`,
                nuke: 'Full Nuke power',
                missile: `+${value}d10 on a Magic success`,
                rest: `+${Math.min(100, value * 10)}% per turn`,
              }[slot];
          const warning = slot === 'nuke' && !held && !free ? ' · No Resource left to cast' : '';
          return { reason, text: `${change} · ${free} free${warning}` };
        },
      };
    }),
    onConfirm(slot, amount) {
      onConfirm(slot, slot === 'nuke' && !action.slots.nuke ? 1 : amount);
    },
  };
}

export function preparationSummary(state: BattleState): string {
  const action = state.classAction;
  if (action.kind !== 'nuke') return '';
  const active = slots.filter((slot) => action.slots[slot]);
  if (!active.length) return '';
  return `<div class="prepared-slots" aria-label="Active preparations">${active.map((slot) => `<span>${SLOT_NAMES[slot]} ${action.slots[slot]}</span>`).join(' ')}</div>`;
}
