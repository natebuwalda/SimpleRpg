import {
  isNecromancer,
  clearVacantConditions,
  isUndead,
  UNDEAD,
  living,
  type Company,
  type Necromancer,
  type UndeadKind,
} from './undead';
import { reservedPoints } from './preparation';
import type { BattleClassAction, TurnRolls } from './types';
import { MAX_COMBAT_POOL } from './dice';

export const EMPOWER_COST = 2;
export const EMPOWER_ATTACKS = 2;
export type HostCommand = 'empower' | 'sacrifice';
export function isHostCommand(command: string): command is HostCommand {
  return command === 'empower' || command === 'sacrifice';
}
export function commandReason(
  action: BattleClassAction,
  command: HostCommand,
  slot: string,
  available: number,
) {
  if (!isNecromancer(action) || !isUndead(slot)) return 'Select a prepared group.';
  const group = action.host.groups.find((g) => g.kind === slot);
  if (!group || !living(group)) return 'Raise a servant in this group first.';
  if (command === 'empower' && available < EMPOWER_COST) return 'Empower requires 2 free Mana.';
  return null;
}
export function weakest(group: Company) {
  let victim: Company['units'][number] | undefined;
  for (const unit of group.units) if (unit.hp && (!victim || unit.hp < victim.hp)) victim = unit;
  return victim;
}
export function sacrificeGain(action: Necromancer, kind: UndeadKind, mana: number, focus: number) {
  const freeCapacity = action.maxResources - reservedPoints(action.slots);
  return {
    mana: Math.max(0, Math.min(freeCapacity - mana, UNDEAD[kind].cost)),
    focus: Math.min(0.25, 1 - focus),
  };
}
export function empoweredDice(attack: number) {
  return Math.min(MAX_COMBAT_POOL - attack, Math.ceil(attack / 2));
}
export function commandHost(action: Necromancer, command: HostCommand, type: UndeadKind): TurnRolls[number] {
  const group = action.host.groups.find((g) => g.kind === type);
  // A faster enemy can wipe out the selected group before the caster acts.
  const unit = group && weakest(group);
  if (!group || !unit) return { kind: 'lostGroup', type };
  if (command === 'empower') {
    action.currentResources -= EMPOWER_COST;
    for (const unit of group.units) if (unit.hp) unit.empowered = EMPOWER_ATTACKS;
    return { kind: 'empower', type, count: living(group), cost: EMPOWER_COST };
  }

  unit.hp = 0;
  unit.corpse = true;
  clearVacantConditions(group);
  const gain = sacrificeGain(action, type, action.currentResources, action.concentration);
  action.currentResources += gain.mana;
  action.concentration += gain.focus;
  return { kind: 'servantSacrifice', type, ...gain };
}
