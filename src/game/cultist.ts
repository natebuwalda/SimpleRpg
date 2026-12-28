import { PACTS, type Pact } from './combat-actions';
import { MAX_COMBAT_POOL } from './dice';
import type { BattleClassAction, TurnRolls } from './types';

export type PactBook = { ranks: Partial<Record<Pact, number>>; capacity: number; arcana: number };
type Cleric = Extract<BattleClassAction, { kind: 'cleric' }>;
export function isPact(command: string): command is Pact {
  return PACTS.some((key) => command === key);
}
export function upkeep(book: PactBook) {
  return PACTS.reduce((sum, p) => sum + (book.ranks[p] ?? 0), 0);
}
export function rankLimit(book: PactBook, pact: Pact) {
  return book.capacity - upkeep(book) + (book.ranks[pact] ?? 0);
}
export function cultistReason(
  book: PactBook,
  command: string,
  amount: number | undefined,
  current: number,
  max: number,
  offense: string,
) {
  if (command === 'ruin' && offense !== 'magic' && amount !== 0) return 'Ruin requires a Magic weapon.';
  if (command === 'bloodOffering') return current ? null : 'Devotion is already empty.';
  if (command === 'absolution')
    return current === max && !upkeep(book) ? 'Devotion is full and no Pacts are active.' : null;
  if (!isPact(command)) return 'This action is unavailable for your class.';
  const limit = rankLimit(book, command);
  if (amount === undefined || !Number.isSafeInteger(amount) || amount < 0 || amount > limit)
    return 'Choose a whole rank from 0 to ' + limit + '.';
  if (amount === (book.ranks[command] ?? 0))
    return amount ? 'Change rank or set zero to dismiss.' : 'No Pact selected.';
  return null;
}
export function pactPower(action: BattleClassAction, pact: Pact) {
  if (action.kind !== 'cleric' || !action.pacts) return 0;
  const { pacts, currentResources, maxResources } = action;
  const rank = pacts.ranks[pact] ?? 0;
  const strength = rank * (2 + pacts.arcana / 4) * (2 - currentResources / maxResources);
  if (pact === 'hunger') return Math.floor(strength / 2);
  return Math.min(
    MAX_COMBAT_POOL,
    Math.floor(pact === 'ruin' || pact === 'torment' ? strength : strength / 2),
  );
}

export function settlePacts(
  action: Cleric,
  book: PactBook,
  command: string,
  amount: number | undefined,
  hp: number,
  rolls: TurnRolls[number][],
) {
  if (command === 'absolution') {
    const healing = Math.min(Math.max(0, action.maxHp - hp), Math.ceil(action.maxHp / 4));
    rolls.push({ kind: 'absolution', healing });
    return {
      action: { ...action, currentResources: action.maxResources, pacts: { ...book, ranks: {} } },
      hp: hp + healing,
    };
  }
  let pacts = book;
  if (isPact(command) && amount !== undefined) {
    pacts = { ...book, ranks: { ...book.ranks, [command]: amount } };
    rolls.push({ kind: 'pact', pact: command, rank: amount });
  }
  const offering = Number(command === 'bloodOffering');
  const cost = upkeep(pacts);
  const remaining = Math.max(0, hp - cost - offering);
  if (cost || offering) rolls.push({ kind: 'sacrifice', upkeep: cost, offering, fatal: remaining === 0 });
  const currentResources =
    offering && remaining
      ? Math.max(0, action.currentResources - Math.ceil(action.maxResources / 4))
      : action.currentResources;
  if (offering && remaining) rolls.push({ kind: 'bloodOffering', currentResources });
  return { action: { ...action, pacts, currentResources }, hp: remaining };
}
export function debtCollected(turn: TurnRolls | null | undefined) {
  return turn?.some((entry) => entry.kind === 'sacrifice' && entry.fatal) ?? false;
}
