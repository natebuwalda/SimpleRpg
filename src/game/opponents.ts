import { commonMonster } from './monster-rarity';
import type { BattleState, BattleEnemy, BattleEffects, InitiativeResult, BattleClassAction } from './types';
import { freshBossEffects } from './boss-combat';
import { rankRound } from './battle-rules';
import { heroPosition, reachableTargets } from './formation';
import { MAX_COMBAT_POOL, rollPool, type RandomSource } from './dice';

export type Opponent = {
  id: number;
  enemy: BattleEnemy;
  row: 'front' | 'back';
  hp: number;
  initiative: InitiativeResult;
  effects: Pick<BattleEffects, 'harm' | 'poison'>;
  bossEffects: BattleState['bossEffects'];
  bossTurns: number;
  monsterEffects: BattleState['monsterEffects'];
  activeBind: number;
  healed?: boolean;
  stacks: bigint;
  pinned: boolean;
};

// The selected enemy stays in the duel fields. Store only the other opponents here.
export type EnemyFormation = {
  selected: number;
  healed?: boolean;
  others: Opponent[];
  encounter: BattleEnemy;
};

function rogueEffects(action: BattleClassAction) {
  return action.kind === 'exploit'
    ? { stacks: action.stacks, pinned: !!action.pinned }
    : { stacks: 0n, pinned: false };
}
export function opponents(state: BattleState): Opponent[] {
  const { harm, poison } = state.effects;
  const current: Opponent = {
    id: state.formation?.selected ?? 0,
    enemy: state.enemy,
    row: state.enemy.row ?? 'front',
    hp: state.enemyHp,
    healed: state.formation?.healed,
    initiative: state.initiative.enemy,
    effects: { ...(harm && { harm }), ...(poison && { poison }) },
    bossEffects: { ...state.bossEffects },
    bossTurns: state.bossTurns,
    monsterEffects: { ...state.monsterEffects },
    activeBind: state.activeBind,
    ...rogueEffects(state.classAction),
  };
  const others =
    state.formation?.others.map((o) => ({
      ...o,
      effects: { ...o.effects },
      bossEffects: { ...o.bossEffects },
      monsterEffects: { ...o.monsterEffects },
    })) ?? [];
  return [current, ...others].sort((a, b) => a.id - b.id);
}

export function targetAction(action: BattleClassAction, foe: Opponent): BattleClassAction {
  return action.kind === 'exploit' ? { ...action, stacks: foe.stacks, pinned: foe.pinned } : action;
}

function focus(state: BattleState, foes: Opponent[], target: Opponent): BattleState {
  const { aid, growth } = state.effects;
  const initiative = { hero: state.initiative.hero, enemy: target.initiative };
  const hero = state.turnOrder.find((actor) => actor.combatant === 'hero') ?? initiative.hero;
  return {
    ...state,
    formation: {
      selected: target.id,
      healed: target.healed,
      others: foes.filter((o) => o !== target),
      encounter: state.formation?.encounter ?? state.enemy,
    },
    enemy: target.enemy,
    enemyHp: target.hp,
    initiative,
    turnOrder: rankRound({ ...initiative, hero }, target.activeBind),
    effects: { ...(aid && { aid }), ...(growth && { growth }), ...target.effects },
    classAction: targetAction(state.classAction, target),
    activeBind: target.activeBind,
    bossEffects: target.bossEffects,
    bossTurns: target.bossTurns,
    monsterEffects: target.monsterEffects,
  };
}

export function withEnemies(
  state: BattleState,
  enemies: readonly [BattleEnemy, ...BattleEnemy[]],
  rng: RandomSource,
) {
  const foes = enemies.map((enemy, id): Opponent => {
    const affixes = enemy.kind === 'boss' ? [] : enemy.affixes;
    const speed = enemy.stats.initiative * (affixes.includes('swift') ? 2 : 1);
    return {
      id,
      enemy,
      row: enemy.row ?? 'front',
      hp: enemy.stats.maxHp,
      initiative: {
        combatant: 'enemy',
        rawInitiative: enemy.stats.initiative,
        successes: rollPool(Math.min(speed, MAX_COMBAT_POOL), rng).successes,
      },
      bossEffects: freshBossEffects(),
      bossTurns: 0,
      monsterEffects: {
        guarded: affixes.includes('guarded'),
        frenzied: false,
        regeneration: affixes.includes('regenerating') ? 'waiting' : 0,
      },
      effects: {},
      activeBind: 0,
      stacks: 0n,
      pinned: false,
    };
  });
  return focus(state, foes, foes.find((o) => o.row === 'front') ?? foes.at(0)!);
}

export function selectTarget(state: BattleState, id: number) {
  if (!state.formation || state.result !== 'active' || state.formation.selected === id) return state;
  const foes = opponents(state);
  const target = reachableTargets(heroPosition(state), state.offense, foes).find((o) => o.id === id);
  return target ? focus(state, foes, target) : state;
}

export function splitSlymok(state: BattleState, rng: RandomSource) {
  const base = { ...commonMonster('slime'), affixTier: 1 as const };
  return withEnemies(
    state,
    [
      {
        ...base,
        child: 'Sly',
        row: 'front',
        stats: { maxHp: 3, attack: 3, defense: 1, initiative: 3, xp: 0 },
      },
      {
        ...base,
        child: 'Mok',
        row: 'back',
        stats: { maxHp: 2, attack: 2, defense: 1, initiative: 1, xp: 0 },
      },
    ],
    rng,
  );
}
export function mendSly(actor: Opponent, foes: Opponent[]) {
  if (actor.enemy.kind === 'boss' || actor.enemy.child !== 'Mok' || actor.healed) return false;
  const sly = foes.find((o) => o.enemy.kind !== 'boss' && o.enemy.child === 'Sly');
  if (!sly || !sly.hp || sly.hp >= sly.enemy.stats.maxHp) return false;
  sly.hp++;
  actor.healed = true;
  return true;
}

export function enemyTurns(foes: readonly Opponent[]) {
  return foes
    .filter((o) => o.hp > 0)
    .map((o) => ({
      ...o.initiative,
      targetId: o.id,
      successes: Math.max(0, o.initiative.successes - o.activeBind),
    }));
}

// Losing Stealth can put a previously legal target behind a living defender.
export function checkFocus(state: BattleState) {
  if (!state.formation || !state.enemyHp || state.enemy.row !== 'back') return state;
  const foes = opponents(state);
  const valid = reachableTargets(heroPosition(state), state.offense, foes);
  const first = valid.at(0);
  return first && !valid.some((o) => o.id === state.formation?.selected) ? focus(state, foes, first) : state;
}
