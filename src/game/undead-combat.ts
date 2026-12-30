import { empoweredDice } from './undead-commands';
import { rollOpposed, rollPool, type RandomSource } from './dice';
import { UNDEAD, unitStats, type Host, type Company, type Servant, type UndeadKind } from './undead';
import type { CharacterData, InitiativeResult, TurnRolls } from './types';

type AllyTurn = {
  combatant: 'ally';
  group: Company;
  unit: Servant;
  index: number;
  successes: number;
  rawInitiative: number;
};
export function actorOrder(order: readonly InitiativeResult[], host: Host | undefined, hero: CharacterData) {
  if (!host) return order;
  const actors: (InitiativeResult | AllyTurn)[] = [...order];
  for (const group of host.groups) {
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
  return actors.sort((a, b) => b.successes - a.successes || b.rawInitiative - a.rawInitiative);
}

type Target = { group: Company; unit: Servant };
function chooseTarget(host: Host, focus: number, rng: RandomSource): Target | undefined {
  const targets: Target[] = [];
  let total = 4;
  for (const group of host.groups)
    for (const unit of group.units)
      if (unit.hp) {
        targets.push({ group, unit });
        total += UNDEAD[group.kind].weight;
      }
  if (!targets.length) return;
  let ticket = rng() * total - 4;
  if (ticket >= 0) return targets.find(({ group }) => (ticket -= UNDEAD[group.kind].weight) < 0);
  if (host.interpose && focus > 0) {
    host.interpose = false;
    return targets.find(({ group }) => group.kind === 'death-knight');
  }
  return undefined;
}

// Defense is rolled once. Excess damage never crosses group boundaries.
export function spillDamage({ group, unit }: Target, amount: number) {
  let left = amount,
    fallen = 0;
  for (const member of [unit, ...group.units.filter((other) => other !== unit)]) {
    if (!left) break;
    if (!member.hp) continue;
    const loss = Math.min(member.hp, left);
    member.hp -= loss;
    left -= loss;
    if (!member.hp) {
      member.corpse = true;
      fallen++;
    }
  }
  return { fallen, damage: amount - left };
}
export function attackHost(
  host: Host,
  hero: CharacterData,
  focus: number,
  attack: number,
  rng: RandomSource,
) {
  const target = chooseTarget(host, focus, rng);
  if (!target) return;
  const type = target.group.kind;
  const roll = rollOpposed(attack, unitStats(type, hero, focus).defense, rng);
  return { kind: 'hostHit' as const, type, roll, ...spillDamage(target, roll.damage) };
}

type Context = {
  host: Host;
  hero: CharacterData;
  focus: number;
  hp: number;
  maxHp: number;
  enemyFirst: boolean;
  rng: RandomSource;
  defense: number;
  hurt: (damage: number) => number;
  poison: () => void;
  pin: () => void;
};
function claimCorpse({ host, hero }: Context) {
  for (const group of host.groups) {
    const body = group.units.find((u) => u.corpse);
    if (body) {
      body.corpse = false;
      return unitStats(group.kind, hero).maxHp;
    }
  }
  return 0;
}
function attackChoice(type: UndeadKind, c: Context) {
  switch (type) {
    case 'zombie':
      return c.rng() < 0.3 ? 'Vomit' : 'Slam';
    case 'skeletal-archer':
      return c.enemyFirst ? 'Pinning Shot' : 'Shoot';
    case 'wraith':
      return 'Chill Touch';
    case 'death-knight':
      return 'Cleave';
    case 'lich':
      return 'Death Bolt';
    case 'skeleton':
      return 'Slash';
  }
}
export function servantTurn({ unit, index, group }: AllyTurn, c: Context): TurnRolls[number] | undefined {
  const { host, focus, rng } = c;
  if (!unit.hp || !focus || !host.groups.includes(group) || group.units[index] !== unit) return;
  const type = group.kind;
  const { attack, maxHp } = unitStats(type, c.hero, focus);
  if (type === 'death-knight' && !host.interpose && (c.hp < c.maxHp * 0.55 || focus < 0.6)) {
    host.interpose = true;
    return { kind: 'servant', type, move: 'Interpose', damage: 0 };
  }
  if (type === 'wraith' && unit.hp === maxHp && !host.haunt && rng() < 0.5) {
    host.haunt = rollPool(attack, rng).successes;
    return { kind: 'servant', type, move: 'Haunt', damage: 0, effect: host.haunt };
  }
  return servantAttack(unit, type, attack, maxHp, c);
}
function servantAttack(
  unit: Servant,
  type: UndeadKind,
  attack: number,
  maxHp: number,
  c: Context,
): TurnRolls[number] {
  const { rng } = c;
  const bonus = type === 'lich' ? claimCorpse(c) : 0;
  const move = bonus ? 'Corpse Explosion' : attackChoice(type, c);
  const empowered = unit.empowered ? empoweredDice(attack) : 0;
  if (unit.empowered) unit.empowered--;
  const roll = rollOpposed(attack + empowered + bonus, c.defense, rng);
  const damage = c.hurt(roll.damage);
  let effect = 0;
  if (move === 'Vomit' && roll.attack.successes) {
    c.poison();
    effect = 1;
  }
  if (move === 'Pinning Shot' && damage) {
    c.pin();
    effect = 2;
  }
  if (move === 'Chill Touch') {
    effect = Math.min(maxHp - unit.hp, damage);
    unit.hp += effect;
  }
  return { kind: 'servant', type, move, roll, damage, effect, ...(empowered && { empowered }) };
}
