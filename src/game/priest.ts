import { MIRACLES, type Miracle, type PriestAction } from './combat-actions';
import { rollPool, type RandomSource } from './dice';
import type { BattleClassAction, TurnRolls } from './types';

type Cleric = Extract<BattleClassAction, { kind: 'cleric' }>;
export function isMiracle(command: string): command is Miracle {
  return MIRACLES.some((m) => m === command);
}
export function isPriestAction(command: string): command is PriestAction {
  return command === 'prayer' || command === 'divineLight' || isMiracle(command);
}
const costInQuarters = { restoration: 2, divineWrath: 2, deliverance: 1, divineIntervention: 3 };
export function miracleCost(command: Miracle, max: number) {
  return Math.ceil((max * costInQuarters[command]) / 4);
}
export function priestPowers({ pool, smitePool, currentResources: d, maxResources: max }: Cleric) {
  const light = Math.max(1, Math.floor((smitePool * (max + d)) / (4 * max)));
  return {
    sanctuary: Math.floor((pool * d) / (2 * max)),
    divineLight: light,
    divineWrath: 2 * light,
    restoration: Math.ceil((pool * d) / max),
    prayer: Math.ceil(pool / 10),
    gain: Math.min(max - d, Math.ceil(max / 4)),
  };
}
export function priestReason(action: Cleric, command: string, current: number) {
  if (!isPriestAction(command)) return 'This action is unavailable for your class.';
  if (!isMiracle(command)) return null;
  if (command === 'divineIntervention' && action.intervention)
    return 'Divine Intervention is already active.';
  if (command === 'deliverance' && action.ward) return 'Deliverance is already active.';
  const cost = miracleCost(command, action.maxResources);
  return current < cost ? 'Requires ' + cost + ' Devotion.' : null;
}
export function castPrayer(
  action: Cleric,
  command: PriestAction,
  turn: { heroHp: number; rng: RandomSource; defense: () => number; hurtEnemy: (damage: number) => number },
) {
  const power = priestPowers(action);
  const cost = isMiracle(command) ? miracleCost(command, action.maxResources) : 0;
  const currentResources = action.currentResources - cost + (command === 'prayer' ? power.gain : 0);
  const healing =
    command === 'prayer' || command === 'restoration'
      ? Math.min(Math.max(0, action.maxHp - turn.heroHp), power[command])
      : 0;
  const attack = command === 'divineLight' || command === 'divineWrath' ? power[command] : 0;
  const defense = attack ? rollPool(turn.defense(), turn.rng) : undefined;
  const damage = defense ? turn.hurtEnemy(Math.max(0, attack - defense.successes)) : 0;
  return {
    action: {
      ...action,
      currentResources,
      ...(command === 'divineIntervention' && { intervention: true }),
      ...(command === 'deliverance' && { ward: true }),
    },
    entry: { kind: 'priest' as const, command, healing, currentResources, power: attack, defense, damage },
  };
}

export function priestProtection(
  action: Cleric,
  hp: number,
  incoming: number,
  attack: boolean,
  rng: RandomSource,
  rolls: TurnRolls[number][],
) {
  let damage = incoming;
  if (attack && action.ward) {
    rolls.push({ kind: 'miracleTriggered', command: 'deliverance' });
    return { action: { ...action, ward: false }, damage: 0 };
  }
  if (attack) {
    const size = priestPowers(action).sanctuary;
    if (size) {
      const roll = rollPool(size, rng);
      const blocked = Math.min(roll.successes, damage);
      rolls.push({ kind: 'sanctuary', roll, blocked });
      damage -= blocked;
    }
  }
  if (damage >= hp && action.intervention) {
    rolls.push({ kind: 'miracleTriggered', command: 'divineIntervention' });
    return { action: { ...action, intervention: false }, damage: hp - 1 };
  }
  return { action, damage };
}
