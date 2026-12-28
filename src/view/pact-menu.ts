import { Battle } from '../game/battle';
import { CLASS_ACTION_DEFINITIONS, PACTS, type Pact } from '../game/combat-actions';
import { pactPower, upkeep, rankLimit } from '../game/cultist';
import type { BattleState } from '../game/types';
import type { Submenu } from './submenu';

function paymentText(battle: Battle, cost: number) {
  const { state, heroStart } = battle;
  const aid =
    !state.heroPending && state.effects.aid
      ? Math.min(state.effects.aid.tier, state.maxHeroHp - state.heroHp)
      : 0;
  const venom = state.heroHp + aid - heroStart.hp;
  const left = Math.max(0, heroStart.hp - cost);
  return {
    danger: left === 0,
    text:
      state.heroHp +
      ' HP' +
      (aid ? ' +' + aid + ' Aid' : '') +
      (venom ? ' −' + venom + ' Venom' : '') +
      ' −' +
      cost +
      ' upkeep → ' +
      left +
      (left ? ' HP' : ' FATAL'),
  };
}
export function pactPreview(state: BattleState) {
  const action = state.classAction;
  if (action.kind !== 'cleric' || !action.pacts) return '';
  const book = action.pacts;
  const battle = new Battle(state);
  const cost = upkeep(book);
  const forecast = paymentText(battle, cost);
  const names = PACTS.filter((p) => book.ranks[p])
    .map((p) => CLASS_ACTION_DEFINITIONS[p].label + ' ' + book.ranks[p])
    .join(' · ');
  const warning = battle.firstCombatant === 'enemy' ? ' · Enemy first' : '';
  const risky = battle.heroStart.currentResources > 0 && battle.heroStart.hp === cost + 1;
  return (
    '<div role="group" aria-label="Pact forecast" class="equilibrium"><strong>' +
    (names || 'No Pacts') +
    warning +
    '</strong><br><span class="' +
    (forecast.danger ? 'pact-fatal' : '') +
    '">' +
    forecast.text +
    '</span>' +
    (risky ? ' <span class="pact-fatal">Offering fatal</span>' : '') +
    '</div>'
  );
}
export function pactMenu(state: BattleState, onConfirm: Submenu<Pact>['onConfirm']): Submenu<Pact> {
  const action = state.classAction;
  if (action.kind !== 'cleric' || !action.pacts) throw Error('Only Cultists can make Pacts.');
  const book = action.pacts;
  const battle = new Battle(state);
  const used = upkeep(book);
  return {
    title: 'Pacts',
    summary: used + ' / ' + book.capacity + ' ranks',
    hint:
      battle.firstCombatant === 'enemy'
        ? 'Enemy acts first. Health may fall.'
        : 'Aid heals first. Absolution cancels upkeep.',
    choices: PACTS.map((value) => {
      const { label, description } = CLASS_ACTION_DEFINITIONS[value];
      const held = book.ranks[value] ?? 0;
      const max = rankLimit(book, value);
      return {
        value,
        label,
        detail: description,
        status: held ? 'Rank ' + held : '',
        confirm: held ? 'Change Pact' : 'Sign Pact',
        amount: { label: 'Rank · 0 dismisses', min: 0, max, initial: held || Math.min(1, max) },
        preview(rank) {
          const reason = battle.unavailableReason(value, rank);
          const next = {
            ...action,
            currentResources: battle.heroStart.currentResources,
            pacts: { ...book, ranks: { ...book.ranks, [value]: rank } },
          };
          const power = pactPower(next, value);
          const bonus = {
            ruin: '+' + power + ' Magic dice',
            hunger: 'Steal up to ' + power + ' HP',
            torment: power + 'd10 vs Defense',
            dread: '−' + power + ' attack dice',
            corruption: '−' + power + ' Defense dice',
          }[value];
          const forecast = paymentText(battle, used - held + rank);
          return {
            reason: !max ? 'Dismiss or reduce another Pact first.' : reason,
            danger: forecast.danger,
            text: (rank ? bonus : 'Dismiss ' + label) + ' · ' + forecast.text,
          };
        },
      };
    }),
    onConfirm,
  };
}
