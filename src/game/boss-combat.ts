import type { BattleState } from './types';
import { MAX_COMBAT_POOL } from './dice';

const patterns = {
  'dire-boar': ['attack', 'windUp', 'charge'],
  'black-dragon': ['attack', 'murk', 'attack'],
  'bandit-lord': ['attack', 'parry', 'attack'],
  'cave-bear': ['maul', 'recover'],
  'stone-basilisk': ['attack', 'gazeWarning', 'gaze'],
  slymok: ['attack', 'puffUp', 'deflate'],
} as const;
type PatternAction = (typeof patterns)[keyof typeof patterns][number];
export type BossAction = PatternAction | 'stitchPrep' | 'stitchHeal' | 'stitchInterrupted';
export const BOAR_CHARGE_DICE = 4;
export const MAUL_DICE = 3;
export const MURK_PENALTY = 2;
export const GAZE_PENALTY = 2;
export const STITCH_HEAL = 5;
export const STITCH_INTERRUPT = 3;
export const OGRE_ATTACK_BONUS = 3;
export const OGRE_DEFENSE_PENALTY = 2;
export const SLYMOK_DEFENSE_SWING = 2;

export function freshBossEffects() {
  return {
    fog: false,
    parry: false,
    venomApplied: false,
    venomTicks: 0,
    gazeActive: false,
    gazeQueued: false,
    stitchUsed: false,
    stitchDamage: null as number | null,
    chainsBroken: false,
    slymokDefense: 0,
  };
}

export function nextBossAction({
  enemy,
  enemyHp,
  bossTurns,
  bossEffects,
}: Pick<BattleState, 'enemy' | 'enemyHp' | 'bossTurns' | 'bossEffects'>): BossAction | null {
  if (enemy.kind !== 'boss') return null;
  if (enemy.bossId === 'flesh-golem') {
    if (bossEffects.stitchDamage !== null)
      return bossEffects.stitchDamage >= STITCH_INTERRUPT ? 'stitchInterrupted' : 'stitchHeal';
    if (!bossEffects.stitchUsed && enemyHp * 2 <= enemy.stats.maxHp) return 'stitchPrep';
  }
  if (enemy.bossId === 'ogre-hulk' || enemy.bossId === 'toxic-scorpion' || enemy.bossId === 'flesh-golem')
    return 'attack';
  const pattern = patterns[enemy.bossId];
  return pattern[bossTurns % pattern.length];
}

export function gazeInBindPreview(state: BattleState): boolean {
  return state.bossEffects.gazeQueued || (!state.heroPending && nextBossAction(state) === 'gaze');
}

export function bossCombatPools({ enemy, bossEffects }: Pick<BattleState, 'enemy' | 'bossEffects'>) {
  return {
    attack: Math.min(
      MAX_COMBAT_POOL,
      enemy.stats.attack + (bossEffects.chainsBroken ? OGRE_ATTACK_BONUS : 0),
    ),
    defense: Math.min(
      MAX_COMBAT_POOL,
      Math.max(
        0,
        enemy.stats.defense +
          bossEffects.slymokDefense -
          (bossEffects.chainsBroken ? OGRE_DEFENSE_PENALTY : 0),
      ),
    ),
  };
}
