import { MAX_COMBAT_POOL } from './dice';
import type { BattleClassAction } from './types';

type Cleric = Extract<BattleClassAction, { kind: 'cleric' }>;

// Distance from the nearer edge gives both central values full power for odd capacities.
export function equilibrium({ path, currentResources, maxResources }: Cleric, base = 1) {
  const half = Math.floor(maxResources / 2);
  if (path !== 'hierophant' || half === 0) return 0;
  // Multiply first so a repeating fraction cannot round a whole bonus die down.
  return (base * Math.min(currentResources, maxResources - currentResources)) / (4 * half);
}

export function devotionPool(action: Cleric, base: number) {
  return Math.min(MAX_COMBAT_POOL, base + Math.floor(equilibrium(action, base)));
}
