import type { BattleState } from './types';

export type BossAction = 'attack' | 'windUp' | 'charge';
const boarPattern = ['attack', 'windUp', 'charge'] as const;

export function nextBossAction({ enemy, bossTurns }: Pick<BattleState, 'enemy' | 'bossTurns'>): BossAction | null {
  if (enemy.kind !== 'boss') return null;
  if (enemy.bossId === 'dire-boar') return boarPattern[bossTurns % boarPattern.length];
  return 'attack';
}

export const BOAR_CHARGE_DICE = 4;
