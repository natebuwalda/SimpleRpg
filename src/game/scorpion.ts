import type { BattleState } from './types';
import type { CombatCommand } from './combat-actions';
import type { StudySlot } from './preparation';
import { nextBossAction } from './boss-combat';

export type Venom = { stacks: number; remaining: number };
export type VenomTarget = { venom?: Venom };
export function applyVenom(target: VenomTarget) {
  const stacks = (target.venom?.stacks ?? 0) + 1;
  target.venom = { stacks, remaining: 3 };
  return stacks;
}
export function tickVenom(target: VenomTarget) {
  if (!target.venom) return;
  const { stacks, remaining } = target.venom;
  target.venom = remaining > 1 ? { stacks, remaining: remaining - 1 } : undefined;
  return { stacks, remaining: remaining - 1 };
}

// The target must be above ground when the hero actually takes their turn.
export function undergroundOnHeroTurn(state: BattleState) {
  if (!state.enemyHp) return false;
  if (state.heroPending || state.turnOrder[0].combatant === 'hero') return state.bossEffects.burrowed;
  if (state.classAction.kind === 'exploit' && state.classAction.pinned) return false;
  return nextBossAction(state) === 'burrow';
}
const targeted = new Set<CombatCommand>([
  'melee',
  'magic',
  'ranged',
  'execute',
  'momentum',
  'bloodlust',
  'reprisal',
  'frenzy',
  'recklessBlow',
  'rampage',
  'bloodFeast',
  'envenom',
  'assassinate',
  'mug',
  'exploit',
  'pinningShot',
  'piercingShot',
  'bite',
  'pounce',
  'savageBite',
  'smite',
  'divineLight',
  'divineWrath',
  'consecrate',
  'desecrate',
  'judgment',
  'domination',
  'harm',
  'bind',
]);
export function needsTarget(command: CombatCommand, slot?: StudySlot) {
  return command === 'discharge' ? slot !== 'celerity' : targeted.has(command);
}
