import { startingResources, type PaladinStrike } from './combat-actions';
import { withElixir } from './consumable-effects';
import { MAX_COMBAT_POOL, rollPool, type RandomSource } from './dice';
import type { BattleState, TurnRolls } from './types';

export function isPaladinStrike(command: string): command is PaladinStrike {
  return (
    command === 'consecrate' || command === 'desecrate' || command === 'judgment' || command === 'domination'
  );
}

export function devotionShift(command: PaladinStrike, current: number, max: number) {
  const step = Math.ceil((max * 15) / 100);
  if (command === 'consecrate') return Math.min(step, max - current);
  if (command === 'desecrate') return -Math.min(step, current);
  const distance = startingResources(max) - current;
  return command === 'judgment'
    ? Math.max(-step, Math.min(0, distance))
    : Math.min(step, Math.max(0, distance));
}

export function presencePool(state: BattleState) {
  const { currentResources: current, maxResources: max } = state.classAction;
  const middle = startingResources(max);
  if (current === middle) return null;
  const { attributes, skills } = withElixir(state.baseCharacter, state.items.activeElixir);
  const high = current > middle;
  const attribute = high ? attributes.resistance : attributes.prowess;
  const full = attribute / 2 + 2 * skills.diplomacy;
  const dice = Math.floor((full * Math.abs(current - middle)) / (high ? max - middle : middle));
  return {
    effect: high ? ('Inspiration' as const) : ('Fear' as const),
    dice: Math.min(MAX_COMBAT_POOL, dice),
  };
}

export function roundPresence(state: BattleState, rolls: TurnRolls[number][], rng: RandomSource) {
  if (state.baseCharacter.specialization !== 'paladin') return 0;
  // An invalidated item can leave the hero waiting to finish this same round.
  let entry = rolls.find((e) => e.kind === 'presence');
  if (!state.heroPending) {
    const pool = presencePool(state);
    if (!pool) return 0;
    entry = { kind: 'presence', effect: pool.effect, roll: rollPool(pool.dice, rng) };
    rolls.push(entry);
  }
  if (!entry) return 0;
  return entry.effect === 'Inspiration' ? entry.roll.successes : -entry.roll.successes;
}
