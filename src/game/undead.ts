import type { VenomTarget } from './scorpion';
import type { Corrodible } from './acid';
import type { CharacterData } from './character';
import type { BattleClassAction } from './types';
import { MAX_COMBAT_POOL, rollPool, type RandomSource } from './dice';

export const UNDEAD = {
  skeleton: {
    name: 'Skeleton',
    cost: 2,
    hp: 15,
    attack: 40,
    defense: 15,
    speed: 75,
    weight: 1,
    role: 'Slash · inexpensive melee attacker',
  },
  zombie: {
    name: 'Zombie',
    cost: 3,
    hp: 35,
    attack: 25,
    defense: 20,
    speed: 25,
    weight: 3,
    role: 'Slam · 30% chance to Vomit instead, adding Poison on any success',
  },
  'skeletal-archer': {
    name: 'Skeletal Archer',
    cost: 3,
    hp: 15,
    attack: 45,
    defense: 10,
    speed: 100,
    weight: 1,
    role: 'Shoot · Pinning Shot slows faster enemies on damage',
  },
  wraith: {
    name: 'Wraith',
    cost: 4,
    hp: 20,
    attack: 50,
    defense: 20,
    speed: 125,
    weight: 1,
    role: 'Chill Touch heals · Haunt weakens the next attack',
  },
  'death-knight': {
    name: 'Death Knight',
    cost: 6,
    hp: 60,
    attack: 55,
    defense: 60,
    speed: 75,
    weight: 5,
    role: 'Cleave · Interpose when Health or Concentration runs low',
  },
  lich: {
    name: 'Lich',
    cost: 10,
    hp: 40,
    attack: 100,
    defense: 35,
    speed: 100,
    weight: 2,
    role: 'Death Bolt · Corpse Explosion consumes a fallen servant',
  },
} as const;
export type UndeadKind = keyof typeof UNDEAD;
export const UNDEAD_KINDS = Object.keys(UNDEAD) as UndeadKind[];
export const GROUP_LIMIT = 4;
type ArmyGroup = { kind: UndeadKind; capacity: number; health: number[] };
export type Army = ArmyGroup[];
export type Servant = {
  hp: number;
  initiative: number;
  corpse: boolean;
  airborne?: boolean;
  empowered?: number;
};
export type Company = Corrodible &
  VenomTarget & {
    kind: UndeadKind;
    units: Servant[];
    suppressed?: Pick<ArmyGroup, 'capacity' | 'health'>;
  };
export type Host = { groups: Company[]; haunt: number; interpose: boolean };
export type Necromancer = Extract<BattleClassAction, { kind: 'nuke' }> & { host: Host };
export function isNecromancer(a: BattleClassAction): a is Necromancer {
  return a.kind === 'nuke' && a.path === 'necromancer' && !!a.host;
}
export function unitStats(kind: UndeadKind, { skills, attributes }: CharacterData, focus = 1) {
  const spec = UNDEAD[kind];
  const pool = (base: number, pct: number) =>
    Math.min(MAX_COMBAT_POOL, Math.floor(Math.floor((base * pct) / 100) * focus));
  return {
    maxHp: Math.ceil(((attributes.prowess + attributes.resistance) * spec.hp) / 100),
    attack: pool(attributes.cunning + skills.arcana, spec.attack),
    defense: pool(attributes.resistance + skills.defense, spec.defense),
    speed: Math.min(MAX_COMBAT_POOL, Math.floor(((attributes.cunning + skills.speed) * spec.speed) / 100)),
  };
}
export function living(g: Company) {
  return g.units.filter((u) => u.hp > 0).length;
}
export function clearVacantConditions(group: Company) {
  if (group.units.some((unit) => unit.hp > 0)) return;
  delete group.acid;
  delete group.venom;
}
export function armyCost(host?: Host) {
  return host?.groups.reduce((n, g) => n + g.units.length * UNDEAD[g.kind].cost, 0) ?? 0;
}
export function validArmy(value: unknown, path?: string): value is Army | undefined {
  if (value === undefined) return true;
  if (path !== 'necromancer' || !Array.isArray(value) || value.length > GROUP_LIMIT) return false;
  const seen = new Set<string>();
  for (const g of value) {
    if (!g || typeof g.kind !== 'string' || !Object.hasOwn(UNDEAD, g.kind) || seen.has(g.kind)) return false;
    if (
      !Number.isSafeInteger(g.capacity) ||
      g.capacity < 1 ||
      !Array.isArray(g.health) ||
      g.health.length > g.capacity
    )
      return false;
    if (!g.health.every((hp: number) => Number.isSafeInteger(hp) && hp > 0)) return false;
    seen.add(g.kind);
  }
  return true;
}
export function saveArmy(host: Host): Army {
  return host.groups.map(({ kind, units, suppressed }) => ({
    kind,
    capacity: units.length + (suppressed?.capacity ?? 0),
    health: units
      .filter((u) => u.hp > 0)
      .map((u) => u.hp)
      .concat(suppressed?.health ?? []),
  }));
}
function recruit(kind: UndeadKind, hero: CharacterData, rng: RandomSource, hp: number): Servant {
  const stats = unitStats(kind, hero);
  return {
    hp: Math.min(hp, stats.maxHp),
    initiative: hp ? rollPool(stats.speed, rng).successes : 0,
    corpse: false,
  };
}
export function muster(army: Army, hero: CharacterData, budget: number, rng: RandomSource): Host {
  const groups: Company[] = [];
  for (const group of army) {
    const { kind, capacity, health } = group;
    const size = Math.min(capacity, Math.floor(budget / UNDEAD[kind].cost));
    budget -= size * UNDEAD[kind].cost;
    const units = Array.from({ length: size }, (_, i) => recruit(kind, hero, rng, health[i] ?? 0));
    groups.push({
      kind,
      units,
      ...(size < capacity && { suppressed: { capacity: capacity - size, health: health.slice(size) } }),
    });
  }
  return { groups, haunt: 0, interpose: false };
}

export function isUndead(kind: string): kind is UndeadKind {
  return Object.hasOwn(UNDEAD, kind);
}
// Capacity loss benches servants without creating corpses or releasing their group.
export function suppressExcess(host: Host, kind: UndeadKind, cost: number) {
  const group = host.groups.find((g) => g.kind === kind);
  const size = cost / UNDEAD[kind].cost;
  if (!group || group.units.length <= size) return;
  const removed = group.units.splice(size);
  group.suppressed = {
    capacity: removed.length + (group.suppressed?.capacity ?? 0),
    health: removed
      .filter((unit) => unit.hp)
      .map((unit) => unit.hp)
      .concat(group.suppressed?.health ?? []),
  };
  if (!size && kind === 'death-knight') host.interpose = false;
}
export function resizeGroup(host: Host, kind: UndeadKind, cost: number) {
  const size = cost / UNDEAD[kind].cost;
  const group = host.groups.find((g) => g.kind === kind);
  if (!size) {
    host.groups = host.groups.filter((g) => g.kind !== kind);
    if (kind === 'death-knight') host.interpose = false;
  } else if (group) {
    group.units.length = Math.min(size, group.units.length);
    clearVacantConditions(group);
  } else
    host.groups.push({
      kind,
      units: Array.from({ length: size }, () => ({ hp: 0, initiative: 0, corpse: false })),
    });
}
export function raiseReason(action: BattleClassAction, slot: string) {
  if (!isNecromancer(action) || !isUndead(slot)) return 'Select a prepared group.';
  const g = action.host.groups.find((group) => group.kind === slot);
  if (!g) return 'Study this group first.';
  if (!g.units.length) return 'Restore Mana or Preparation capacity to activate this group.';
  if (living(g) === g.units.length) return 'Group is full.';
  return null;
}
export function raiseGroup(action: Necromancer, kind: UndeadKind, hero: CharacterData, rng: RandomSource) {
  const group = action.host.groups.find((g) => g.kind === kind)!;
  const hp = Math.ceil(unitStats(kind, hero).maxHp * action.concentration);
  const count = hp ? group.units.length - living(group) : 0;
  if (hp) group.units = group.units.map((u) => (u.hp ? u : recruit(kind, hero, rng, hp)));
  return { kind: 'raiseDead' as const, type: kind, count, hp };
}
