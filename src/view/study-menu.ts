import { mapWizard } from '../game/wizard';
import { studyReason } from '../game/class-combat';
import { raiseReason } from '../game/undead';
import type { Checkpoint } from '../game/types';
import {
  UNDEAD,
  UNDEAD_KINDS,
  unitStats,
  isUndead,
  isNecromancer,
  living,
  type UndeadKind,
} from '../game/undead';
import { withElixir } from '../game/consumable-effects';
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

function menuContext(state: BattleState | Checkpoint) {
  if ('classAction' in state) {
    const battle = new Battle(state);
    return {
      action: state.classAction,
      hero: withElixir(state.baseCharacter, state.items.activeElixir),
      initiative: state.initiative.hero.rawInitiative,
      heroStart: battle.heroStart,
      unavailableReason: battle.unavailableReason.bind(battle),
      map: false,
    };
  }
  const context = mapWizard(state);
  const { action } = context;
  return {
    ...context,
    map: true,
    heroStart: action,
    unavailableReason: (cmd: string, n?: number, slot: StudySlot = 'shield') =>
      cmd === 'study' ? studyReason(action, slot, action.currentResources, n) : raiseReason(action, slot),
  };
}
function reserveChoice(
  battle: ReturnType<typeof menuContext>,
  slot: UndeadKind,
  available: number,
  held: number,
  free: number,
): Submenu<StudySlot>['choices'][number] {
  const { name, cost, role } = UNDEAD[slot];
  const max = Math.floor(available / cost);
  const suppressed = isNecromancer(battle.action)
    ? battle.action.host.groups.find((g) => g.kind === slot)?.suppressed?.capacity
    : undefined;
  const dismiss = Boolean(held || suppressed);

  return {
    value: slot,
    label: name,
    detail: role,
    status: dismiss
      ? held + ' Mana · ×' + held / cost + (suppressed ? ' · ' + suppressed + ' suppressed' : '')
      : cost + ' Mana each',
    confirm: (dismiss ? 'Dismiss ' : 'Prepare ') + name,
    amount: dismiss || !max ? undefined : { label: 'Number of servants', max },
    preview(n) {
      const reason = battle.unavailableReason('study', n * cost, slot);
      const text = dismiss
        ? 'Dismiss all ' +
          name +
          ' units' +
          (suppressed ? ' including suppressed servants' : '') +
          ' and recover ' +
          held +
          ' Mana.'
        : 'Reserve ' + n * cost + ' Mana · ' + (free - n * cost) + ' free. Use Raise Dead next.';
      return { reason, text };
    },
  };
}
export function raiseMenu(
  state: BattleState | Checkpoint,
  onConfirm: Submenu<StudySlot>['onConfirm'],
): Submenu<StudySlot> {
  const rules = menuContext(state);
  const a = rules.action;
  if (!isNecromancer(a)) throw Error('Only Necromancers can raise servants.');

  const focus = rules.heroStart.concentration ?? a.concentration;
  const hero = rules.hero;
  const types = a.host.groups.length ? a.host.groups.map((g) => g.kind) : UNDEAD_KINDS;
  return {
    title: 'Raise Dead',
    summary: Math.round(focus * 100) + '% Concentration · No extra Mana',
    hint: rules.map ? 'Fill vacancies before combat' : 'One turn · New servants act next round',
    onConfirm,
    choices: types.map((kind) => {
      const g = a.host.groups.find((group) => group.kind === kind);
      const count = g ? living(g) : 0;
      const size = g?.units.length ?? 0;
      const { name, role } = UNDEAD[kind],
        stats = unitStats(kind, hero, focus);
      return {
        value: kind,
        label: name,
        detail: role,
        status: size ? count + ' / ' + size + ' alive' : 'Suppressed',
        confirm: 'Raise ' + name,
        preview: () => ({
          reason: rules.unavailableReason('raiseDead', undefined, kind),
          text:
            'Raise ' +
            (size - count) +
            ' at ' +
            Math.ceil(stats.maxHp * focus) +
            ' Health each · ' +
            stats.attack +
            'd10 attack · ' +
            stats.defense +
            'd10 Defense',
        }),
      };
    }),
  };
}
export function studyMenu(
  state: BattleState | Checkpoint,
  onConfirm: Submenu<StudySlot>['onConfirm'],
): Submenu<StudySlot> {
  const battle = menuContext(state);
  const action = battle.action;
  if (action.kind !== 'nuke') throw new Error('Only Wizards can Study.');
  const available = battle.heroStart.currentResources;
  const reservable = Math.min(available, remainingPreparation(action.damage, action.slots));
  const focus = battle.heroStart.concentration ?? action.concentration;
  return {
    title: 'Study',
    summary: `${available} / ${action.maxResources} Mana free · Preparation ${reservedPoints(action.slots)} / ${action.damage}`,
    hint: battle.map
      ? 'Free on the map · Preparations carry between fights'
      : action.path === 'necromancer'
        ? 'Four types · Study first, then Raise Dead'
        : action.path === 'abjurer'
          ? 'One turn · Concentration scales aura dice'
          : 'Confirming uses one turn',
    choices: studySlots(action.path).map((slot) => {
      const label = SLOT_NAMES[slot];
      const held = action.slots[slot];
      if (isUndead(slot)) return reserveChoice(battle, slot, reservable, held, available);
      return {
        value: slot,
        label,
        detail: effects[slot],
        status: held ? `${held} reserved` : '',
        confirm: (held ? 'Release ' : 'Prepare ') + label,
        amount:
          held || !reservable || slot === 'nuke' ? undefined : { label: 'Mana to reserve', max: reservable },
        preview(value) {
          const reason = battle.unavailableReason('study', value, slot);
          const free = available + held - (held ? 0 : value);
          const power = auraDice(value, focus, slot === 'celerity' ? battle.initiative : 0);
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
            (slot === 'nuke' || slot === 'explosion') && !held && !free ? ' · No Mana left to cast' : '';
          return { reason, text: `${change} · ${free} free${warning}` };
        },
      };
    }),
    onConfirm(slot, amount) {
      if (isUndead(slot))
        return onConfirm(slot, amount === undefined ? undefined : amount * UNDEAD[slot].cost);
      onConfirm(slot, slot === 'nuke' && !action.slots.nuke ? 1 : amount);
    },
  };
}

export function preparationSummary(state: BattleState): string {
  const action = state.classAction;
  if (action.kind !== 'nuke') return '';
  if (isNecromancer(action))
    return (
      '<div class="prepared-slots" aria-label="Active preparations"><span>' +
      action.host.groups.length +
      '/4 groups · ' +
      reservedPoints(action.slots) +
      ' Mana reserved' +
      (action.slots.rest ? ' · Rest ' + action.slots.rest : '') +
      '</span></div>'
    );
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
    summary: 'Spend one aura and its reserved Mana',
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
