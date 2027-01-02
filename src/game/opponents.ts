import { Wave, type WaveRules } from './waves';
import { BESTIARY } from './monsters';
import { commonMonster } from './monster-rarity';
import type { BattleState, BattleEnemy, BattleEffects, InitiativeResult, BattleClassAction } from './types';
import { freshBossEffects, FURY_DICE } from './boss-combat';
import { rankRound } from './battle-rules';
import { heroPosition, reachableTargets } from './formation';
import { MAX_COMBAT_POOL, rollPool, type RandomSource } from './dice';

export type Opponent = {
  id: number;
  enemy: BattleEnemy;
  row: 'front' | 'back';
  hp: number;
  blocking?: boolean;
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
    ...(isSleeping(state) && state.enemy.kind === 'boss' && { blocking: false }),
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

export function focus(state: BattleState, foes: Opponent[], target: Opponent): BattleState {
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
  const foes = enemies.map((enemy, id) => createOpponent(enemy, id, rng));
  return focus(state, foes, foes.find((o) => o.row === 'front') ?? foes.at(0)!);
}
export function createOpponent(enemy: BattleEnemy, id: number, rng: RandomSource): Opponent {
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
}

export function selectTarget(state: BattleState, id: number) {
  if (!state.formation || state.result !== 'active' || state.formation.selected === id) return state;
  const foes = opponents(state);
  const target = reachableTargets(heroPosition(state), state.offense, foes).find((o) => o.id === id);
  return target ? focus(state, foes, target) : state;
}

export function banditFormation(state: BattleState, waveNumber: number, rules: WaveRules, rng: RandomSource) {
  const wave = new Wave(waveNumber);
  const pair = wave.banditGuards;
  const guards = pair.map((species, index) => {
    const child = pair[0] === pair[1] ? (index ? 'Thug II' : 'Thug I') : BESTIARY[species].name;
    return createOpponent(
      {
        ...commonMonster(species),
        child,
        affixTier: 1,
        row: 'front',
        stats: { ...wave.monsterStats(species, rules), xp: 0 },
      },
      index + 1,
      rng,
    );
  });
  const lord = opponents(state).at(0)!;
  lord.enemy = { ...lord.enemy, row: 'back' };
  lord.row = 'back';
  const first = guards.at(0)!;
  return focus(state, [lord, ...guards], first);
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

export function isSleeping(state: BattleState) {
  const boss = state.formation?.encounter;
  return boss?.kind === 'boss' && boss.bossId === 'cave-bear';
}

export function spiritHealing(maxHp: number) {
  return Math.ceil(maxHp / 4);
}

export function slumberRound(state: BattleState, rng: RandomSource): BattleState {
  if (isSleeping(state)) {
    if (
      state.result === 'escaped' ||
      state.result === 'defeat' ||
      (state.formation?.others.some((o) => o.hp > 0) && state.enemyHp > 0)
    )
      return state;
    return {
      ...state,
      formation: undefined,
      lastTurn:
        state.result === 'active' && state.enemyHp > 0
          ? [...(state.lastTurn ?? []), { kind: 'wake' }]
          : state.lastTurn,
    };
  }
  if (
    state.result !== 'active' ||
    state.enemy.kind !== 'boss' ||
    state.enemy.bossId !== 'cave-bear' ||
    state.bossEffects.nextSlumber === null ||
    state.enemyHp * 100 > state.enemy.stats.maxHp * state.bossEffects.nextSlumber
  )
    return state;
  const bear = opponents(state).at(0)!;
  bear.bossEffects.nextSlumber = state.bossEffects.nextSlumber === 50 ? 25 : null;
  // Slumber replaces any pending recovery so the bear always wakes into Maul.
  bear.bossTurns += bear.bossTurns % 2;
  bear.blocking = false;
  const spirits = (['Spirit I', 'Spirit II'] as const).map((child, index) =>
    createOpponent(
      {
        ...commonMonster('ghast'),
        child,
        distance: index + 2,
        affixTier: 1,
        row: 'back',
        stats: { maxHp: Math.ceil(bear.enemy.stats.maxHp / 6), attack: 0, defense: 1, initiative: 0, xp: 0 },
      },
      index + 1,
      rng,
    ),
  );
  return focus(
    { ...state, lastTurn: [...(state.lastTurn ?? []), { kind: 'slumber' }] },
    [bear, ...spirits],
    bear,
  );
}
export function approachBear(spirit: Opponent, bear: Opponent) {
  if (spirit.enemy.kind === 'boss' || !spirit.enemy.distance) return;
  const remaining = spirit.enemy.distance - 1;
  spirit.enemy = { ...spirit.enemy, distance: remaining };
  const healed = remaining
    ? 0
    : Math.min(bear.enemy.stats.maxHp - bear.hp, spiritHealing(bear.enemy.stats.maxHp));
  bear.hp += healed;
  if (!remaining) {
    spirit.hp = 0;
    bear.bossEffects.ancestralFury += FURY_DICE;
  }
  return { kind: 'spiritStep' as const, remaining, healed };
}
