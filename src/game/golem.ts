import { commonMonster } from './monster-rarity';
import { createOpponent, focus, opponents, type Opponent } from './opponents';
import type { BattleState, BattleBoss } from './types';
import type { RandomSource } from './dice';
import { STITCH_HEAL } from './boss-combat';

export function stitchAmount(body: Opponent, foes: Opponent[]) {
  const canReattach = body.bossEffects.golemPhase === 'severed' && foes.some((o) => o.id === 1 && o.hp > 0);
  return STITCH_HEAL + (canReattach ? Math.ceil(body.enemy.stats.maxHp / 4) : 0);
}

function arm(body: BattleBoss, id: 1 | 2, rng: RandomSource) {
  const { maxHp, attack, defense, initiative } = body.stats;
  return createOpponent(
    {
      ...commonMonster('ghast'),
      child: id === 1 ? 'Left Arm' : 'Right Arm',
      row: 'front',
      affixTier: 1,
      stats: {
        maxHp: Math.ceil(maxHp / 6),
        attack: Math.ceil(attack * 0.8),
        defense: Math.ceil(defense / 2),
        initiative,
        xp: 0,
      },
    },
    id,
    rng,
  );
}

// Resolve thresholds after all actors have moved. A new limb acts next round.
export function golemRound(state: BattleState, rng: RandomSource): BattleState {
  const encounter = state.formation?.encounter ?? state.enemy;
  if (encounter.kind !== 'boss' || encounter.bossId !== 'flesh-golem') return state;
  if (state.result === 'escaped' || state.result === 'defeat') return state;
  if (!state.enemyHp) return { ...state, formation: undefined };
  const foes = opponents(state).filter((o) => o.hp > 0);
  const body = foes.at(0)!;
  const phase = body.bossEffects.golemPhase;
  const final = phase !== 'armless' && body.hp * 4 <= encounter.stats.maxHp;
  const first = phase === 'whole' && body.hp * 4 <= encounter.stats.maxHp * 3;
  if (!first && !final) return foes.length === 1 ? { ...state, formation: undefined } : state;
  if (first || phase === 'stitched') foes.push(arm(encounter, 1, rng));
  if (final) foes.push(arm(encounter, 2, rng));
  body.bossEffects.golemPhase = final ? 'armless' : 'severed';
  const selected = foes.find((o) => o.id === state.formation?.selected) ?? body;
  return focus(
    { ...state, lastTurn: [...(state.lastTurn ?? []), { kind: final ? 'fallApart' : 'detach' }] },
    foes,
    selected,
  );
}
