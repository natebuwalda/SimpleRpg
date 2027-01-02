import type { Venom } from './scorpion';
import type { ConsumableId } from './consumables';
import type { Corrosion } from './acid';
import type { BossId } from './bosses';
import type { BattleState } from './types';
import { MAX_COMBAT_POOL } from './dice';

type PatternAction =
  | 'attack'
  | 'windUp'
  | 'charge'
  | 'gore'
  | 'openWide'
  | 'ironMaw'
  | 'digest'
  | 'murk'
  | 'acidBreath'
  | 'venomSpray'
  | 'burrow'
  | 'impale'
  | 'pickpocket'
  | 'banditUse'
  | 'parry'
  | 'maul'
  | 'recover'
  | 'gazeWarning'
  | 'gaze'
  | 'puffUp'
  | 'deflate';
export type BossAction = PatternAction | 'stitchPrep' | 'stitchHeal' | 'stitchInterrupted';
export const BOAR_CHARGE_DICE = 4;
export const FURY_DICE = 2;
export function maulBonus(effects: BattleState['bossEffects']) {
  return 3 + effects.ancestralFury;
}
export const MURK_PENALTY = 2;
export const PETRIFIED = 5;
export const MAX_GAZE_STACKS = 3;

export function petrifiedPool(pool: number, stacks: number) {
  return Math.floor((pool * (PETRIFIED - stacks)) / PETRIFIED);
}
export const STITCH_HEAL = 5;
export const STITCH_INTERRUPT = 3;
export const OGRE_ATTACK_BONUS = 3;
export const OGRE_DEFENSE_PENALTY = 2;
export const SLYMOK_DEFENSE_SWING = 2;

export function freshBossEffects() {
  return {
    acid: undefined as Corrosion | undefined,
    charge: undefined as
      { front: 'hero' | 'death-knight'; frontHurt: boolean; rearHurt: boolean } | undefined,
    nextSlumber: 50 as 50 | 25 | null,
    ancestralFury: 0,
    airborne: false,
    fog: false,
    loot: undefined as ConsumableId | undefined,
    banditAttack: 0,
    banditDefense: 0,
    parry: false,
    venom: undefined as Venom | undefined,
    burrowed: false,
    petrification: 0,
    golemPhase: 'whole' as 'whole' | 'severed' | 'stitched' | 'armless',
    stitchUsed: false,
    stitchDamage: null as number | null,
    chainsBroken: false,
    ogreNext: 'attack' as 'attack' | 'openWide' | 'ironMaw',
    swallowed: undefined as { progress: number; threshold: number; digestion: number } | undefined,
    slymokDefense: 0,
  };
}

type BossTurn = Pick<BattleState, 'enemyHp' | 'bossTurns' | 'bossEffects'> & {
  maxHp: number;
  hpBeforeTurn: number;
};
type BossStrategy = (turn: BossTurn) => BossAction;

function cycle(pattern: readonly [PatternAction, ...PatternAction[]]): BossStrategy {
  return ({ bossTurns }) => pattern[bossTurns % pattern.length] ?? pattern[0];
}

const strategies: Record<BossId, BossStrategy> = {
  'dire-boar': cycle(['attack', 'windUp', 'charge', 'gore']),
  'black-dragon': cycle(['attack', 'murk', 'acidBreath']),
  'bandit-lord'({ bossTurns, bossEffects }) {
    switch (bossTurns % 4) {
      case 0:
        return 'pickpocket';
      case 1:
        return 'parry';
      case 2:
        return bossEffects.loot ? 'banditUse' : 'attack';
      default:
        return 'attack';
    }
  },
  'cave-bear': cycle(['maul', 'recover']),
  'stone-basilisk': cycle(['attack', 'gazeWarning', 'gaze']),
  slymok: cycle(['attack', 'puffUp', 'deflate']),
  'ogre-hulk'({ bossEffects }) {
    if (bossEffects.swallowed) return 'digest';
    return bossEffects.chainsBroken ? bossEffects.ogreNext : 'attack';
  },
  'toxic-scorpion': cycle(['attack', 'venomSpray', 'burrow', 'impale']),
  'flesh-golem'({ enemyHp, maxHp, hpBeforeTurn, bossEffects }) {
    if (bossEffects.stitchDamage !== null)
      return bossEffects.stitchDamage >= STITCH_INTERRUPT ? 'stitchInterrupted' : 'stitchHeal';
    return !bossEffects.stitchUsed && Math.max(enemyHp, hpBeforeTurn) * 2 <= maxHp ? 'stitchPrep' : 'attack';
  },
};

export function blockedInside(command: string) {
  return ['run', 'pinningShot', 'piercingShot'].includes(command);
}

export function nextBossAction(
  {
    enemy,
    enemyHp,
    bossTurns,
    bossEffects,
  }: Pick<BattleState, 'enemy' | 'enemyHp' | 'bossTurns' | 'bossEffects'>,
  hpBeforeTurn = enemyHp,
): BossAction | null {
  if (enemy.kind !== 'boss') return null;
  return strategies[enemy.bossId]({
    enemyHp,
    hpBeforeTurn,
    maxHp: enemy.stats.maxHp,
    bossTurns,
    bossEffects,
  });
}

export function canAvertEyes(state: BattleState) {
  return state.enemyHp > 0 && !state.heroPending && nextBossAction(state) === 'gaze';
}

function bodyAttack(attack: number, phase: BattleState['bossEffects']['golemPhase']) {
  if (phase === 'armless') return Math.ceil(attack / 2);
  if (phase === 'severed') return Math.ceil(attack * 0.75);
  return attack;
}
export function bossCombatPools({ enemy, bossEffects }: Pick<BattleState, 'enemy' | 'bossEffects'>) {
  return {
    attack: Math.min(
      MAX_COMBAT_POOL,
      bodyAttack(enemy.stats.attack, bossEffects.golemPhase) +
        bossEffects.banditAttack +
        (bossEffects.chainsBroken ? OGRE_ATTACK_BONUS : 0),
    ),
    defense: Math.min(
      MAX_COMBAT_POOL,
      Math.max(
        0,
        enemy.stats.defense +
          bossEffects.banditDefense +
          bossEffects.slymokDefense -
          (bossEffects.chainsBroken ? OGRE_DEFENSE_PENALTY : 0),
      ),
    ),
  };
}
