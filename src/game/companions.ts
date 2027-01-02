import type { VenomTarget } from './scorpion';
import type { Corrodible } from './acid';
import { rollPool, type RandomSource } from './dice';
import { unitStats, isNecromancer, type Company, type Servant } from './undead';
import type { BattleClassAction, CharacterData, InitiativeResult, TurnOrder } from './types';
import type { MonsterStats } from './monsters';

export type Squire = Omit<MonsterStats, 'xp'> &
  Corrodible &
  VenomTarget & {
    hp: number;
    successes: number;
    airborne?: boolean;
    healed: boolean;
    interpose: boolean;
    stance?: 'Cower' | 'Bravery';
  };
export function createSquire(
  hp: number,
  attack: number,
  defense: number,
  initiative: number,
  rng: RandomSource,
): Squire {
  const maxHp = Math.ceil(hp / 2);
  return {
    hp: maxHp,
    maxHp,
    attack: Math.ceil(attack / 2),
    defense: Math.ceil(defense / 2),
    initiative,
    successes: rollPool(initiative, rng).successes,
    healed: false,
    interpose: false,
  };
}
export function chooseSquireMove(squire: Squire, rng: RandomSource) {
  const roll = rng();
  if (roll < 0.1) squire.stance = 'Cower';
  else if (roll >= 0.9) squire.stance = 'Bravery';
  else return 'Attack';
  return squire.stance;
}

export function targetsSquire(squire: Squire, rng: RandomSource) {
  const threshold = squire.stance === 'Cower' ? 0.75 : squire.stance === 'Bravery' ? 0.25 : 0.5;
  delete squire.stance;
  return rng() >= threshold;
}
export type AllyTurn = {
  combatant: 'ally';
  group: Company;
  unit: Servant;
  index: number;
  successes: number;
  rawInitiative: number;
};
type SquireTurn = { combatant: 'squire'; successes: number; rawInitiative: number };
type Actor = (InitiativeResult & { targetId?: number }) | AllyTurn | SquireTurn;
// Stable sorting keeps exact ties in hero, enemy, companion order.
export function actorOrder(
  order: TurnOrder,
  action: BattleClassAction,
  hero: CharacterData,
  resuming = false,
  enemies?: readonly (InitiativeResult & { targetId: number })[],
): readonly Actor[] {
  const squire = action.kind === 'momentum' ? action.squire : undefined;
  const host = isNecromancer(action) ? action.host : undefined;
  if (!enemies && !host && !squire?.hp)
    return resuming ? order.slice(order.findIndex((actor) => actor.combatant === 'hero')) : order;
  const actors: Actor[] = enemies ? [...order.filter((a) => a.combatant === 'hero'), ...enemies] : [...order];
  if (squire?.hp)
    actors.push({ combatant: 'squire', successes: squire.successes, rawInitiative: squire.initiative });
  for (const group of host?.groups ?? []) {
    const { speed } = unitStats(group.kind, hero);
    for (const [index, unit] of group.units.entries())
      if (unit.hp > 0)
        actors.push({
          combatant: 'ally',
          unit,
          index,
          group,
          successes: unit.initiative,
          rawInitiative: speed,
        });
  }
  actors.sort((a, b) => b.successes - a.successes || b.rawInitiative - a.rawInitiative);
  return resuming ? actors.slice(actors.findIndex((actor) => actor.combatant === 'hero')) : actors;
}
