import { Battle } from '../game/battle';
import { explosionPower, auraDice } from '../game/combat-actions';
import {
  SLOT_NAMES,
  studySlots,
  reservedPoints,
  remainingPreparation,
  type StudySlot,
} from '../game/preparation';
import type { BattleState } from '../game/types';
import type { Submenu } from './submenu';

const effects = {
  explosion: 'Add 1 damage per point before Concentration. Each cast costs 1.',
  immolation: 'Roll at enemy turn start. Any success deals 1 damage total.',
  enfeeblement: 'Roll before each enemy attack. Each success removes one attack die.',
  retribution: 'Each damaging attack adds one Arcane Bomb stack per point. Release clears stacks.',
  celerity: 'Roll extra initiative dice for the next round. Bonuses do not accumulate.',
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
  const reservable = Math.min(available, remainingPreparation(action.damage, action.slots));
  const focus = battle.heroStart.concentration ?? action.concentration;
  return {
    title: 'Study',
    summary: `${available} / ${action.maxResources} Resources free · Preparation ${reservedPoints(action.slots)} / ${action.damage}`,
    hint:
      action.path === 'abjurer' ? 'One turn · Concentration scales aura dice' : 'Confirming uses one turn',
    choices: studySlots(action.path).map((slot) => {
      const label = SLOT_NAMES[slot];
      const held = action.slots[slot];
      return {
        value: slot,
        label,
        detail: effects[slot],
        status: held ? `${held} reserved` : '',
        confirm: (held ? 'Release ' : 'Prepare ') + label,
        amount:
          held || !reservable || slot === 'nuke'
            ? undefined
            : { label: 'Resources to reserve', max: reservable },
        preview(value) {
          const reason = battle.unavailableReason('study', value, slot);
          const free = available + held - (held ? 0 : value);
          const power = auraDice(value, focus, slot === 'celerity' ? state.initiative.hero.rawInitiative : 0);
          const change = held
            ? `Return ${held} from ${label}`
            : {
                explosion: `${explosionPower(action.damage, value, focus)} before Defense`,
                immolation: `${power}d10 to burn`,
                celerity: `+${power}d10 initiative`,
                retribution: `+${value} stacks per hit`,
                enfeeblement: `${power}d10 to weaken`,
                shield: `Block ${value} per hit`,
                nuke: 'Full Nuke power',
                missile: `+${value}d10 on a Magic success`,
                rest: `+${Math.min(100, value * 10)}% per turn`,
              }[slot];
          const warning =
            (slot === 'nuke' || slot === 'explosion') && !held && !free ? ' · No Resource left to cast' : '';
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
  const active = studySlots(action.path).filter((slot) => action.slots[slot]);
  if (!active.length) return '';
  return `<div class="prepared-slots" aria-label="Active preparations">${active.map((slot) => `<span>${SLOT_NAMES[slot]} ${action.slots[slot]}</span>`).join(' ')}</div>`;
}
export function dischargeMenu(
  state: BattleState,
  onConfirm: Submenu<StudySlot>['onConfirm'],
): Submenu<StudySlot> {
  const action = state.classAction;
  if (action.kind !== 'nuke' || action.path !== 'abjurer') throw Error('Only Abjurers can Discharge.');
  const battle = new Battle(state);
  const focus = battle.heroStart.concentration ?? action.concentration;
  const bursts = {
    retribution: 'Spend all Arcane Bomb stacks as damage against Defense.',
    immolation: 'Roll the aura against Defense. Each unblocked success deals damage.',
    celerity: 'Act first next round.',
  };
  return {
    title: 'Discharge',
    summary: 'Spend one aura and its reserved Resources',
    hint: 'Study releases it for a refund instead',
    choices: (['retribution', 'immolation', 'celerity'] as const).map((slot) => {
      const held = action.slots[slot];
      const power =
        slot === 'retribution'
          ? (action.bombs ?? 0) + ' damage'
          : slot === 'immolation'
            ? auraDice(held, focus) + 'd10'
            : 'First next round';
      return {
        value: slot,
        label: SLOT_NAMES[slot],
        detail: bursts[slot],
        status: held ? held + ' reserved' : '',
        confirm: 'Discharge ' + SLOT_NAMES[slot],
        preview: () => ({
          text: power + ' · Spend ' + held,
          reason: battle.unavailableReason('discharge', undefined, slot),
        }),
      };
    }),
    onConfirm,
  };
}
