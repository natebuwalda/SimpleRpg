import type { BattleState, EncounterChild, TurnRolls } from '../game/types';
import type { UndeadKind } from '../game/undead';
import type { OffensiveAction } from '../game/combat-actions';
import { readConsumable } from '../game/consumables';

type Entry = TurnRolls[number];
export type Actor = 'hero' | 'enemy' | EncounterChild | 'squire' | UndeadKind;
export type Cue = {
  kind:
    | OffensiveAction
    | 'acid'
    | 'splash'
    | 'swallow'
    | 'spit'
    | 'airborne'
    | 'heal'
    | 'poison'
    | 'harm'
    | 'split'
    | 'hide'
    | 'flee'
    | 'death';
  from: Actor;
  to: Actor;
  label: string;
};

function strike(
  kind: OffensiveAction | 'acid' | 'splash',
  from: Actor,
  to: Actor,
  damage: number,
  successes = 1,
): Cue {
  return { kind, from, to, label: damage > 0 ? '−' + damage : successes ? 'BLOCK' : 'MISS' };
}

function attackCue(entry: Entry, weapon: OffensiveAction, enemy: Actor): Cue | undefined {
  switch (entry.kind) {
    case 'attack': {
      const hero = entry.attacker === 'hero';
      return strike(
        hero ? weapon : entry.acid || entry.spray ? 'acid' : 'melee',
        hero ? 'hero' : enemy,
        hero ? enemy : 'hero',
        entry.roll.damage - (entry.absorbed ?? 0),
        entry.roll.attack.successes,
      );
    }
    case 'squireAttack':
      return strike('melee', 'squire', enemy, entry.damage, entry.roll.attack.successes);
    case 'squireHit':
      return strike(
        entry.acid || entry.spray ? 'splash' : 'melee',
        enemy,
        'squire',
        entry.damage,
        entry.roll.attack.successes,
      );
    case 'hostHit':
      return strike(
        entry.acid || entry.spray ? 'splash' : 'melee',
        enemy,
        entry.type,
        entry.damage,
        entry.roll.attack.successes,
      );
    case 'nuke':
    case 'explosion':
    case 'torment':
    case 'exploit':
      return strike('magic', 'hero', enemy, entry.damage);
    case 'smite':
      return strike('magic', 'hero', enemy, entry.amount, entry.roll.successes);
    case 'discharge':
      if (entry.slot !== 'celerity') return strike('magic', 'hero', enemy, entry.damage);
      break;
    case 'swarm':
      if (entry.attacks.length) return strike('magic', 'hero', enemy, entry.damage);
      break;
    case 'execute':
      return { kind: 'melee', from: 'hero', to: enemy, label: 'EXECUTE' };
    default:
      break;
  }
  return undefined;
}

function recovery(entry: Entry, enemy: Actor): Cue | undefined {
  function heal(amount: number, to: Actor = 'hero', from: Actor = to): Cue | undefined {
    return amount > 0 ? { kind: 'heal', from, to, label: '+' + amount } : undefined;
  }
  switch (entry.kind) {
    case 'heal':
    case 'rally':
    case 'secondWind':
    case 'bloodFeast':
      return heal(entry.amount);
    case 'hunger':
      return heal(entry.healing);
    case 'paladinStrike':
      return heal(entry.healing);
    case 'squireHeal':
      return heal(entry.amount, 'hero', 'squire');
    case 'squireRevived':
      return heal(entry.hp, 'squire', 'hero');
    case 'spiritStep':
      return heal(entry.healed, 'enemy', enemy);
    case 'mendSly':
      return heal(1, 'Sly', 'Mok');
    case 'monsterRegenerating':
    case 'bossStitchHeal':
      return heal(entry.healed, enemy);
    case 'spellStrike':
      if (entry.enchantment === 'siphon') return heal(entry.amount);
      break;
    case 'banditUse':
      return readConsumable(entry.item)?.kind === 'health-potion' ? heal(entry.amount, 'enemy') : undefined;
    case 'itemUsed':
      if (readConsumable(entry.item)?.kind === 'health-potion') return heal(entry.amount);
      break;
    default:
      break;
  }
  return undefined;
}

function effectCue(entry: Entry, enemy: Actor): Cue | undefined {
  function tick(kind: 'harm' | 'poison', amount: number, to: Actor): Cue {
    return { kind, from: to, to, label: amount ? '−' + amount : '0' };
  }
  switch (entry.kind) {
    case 'ironMaw':
      return entry.resisted
        ? { kind: 'hide', from: 'hero', to: 'hero', label: 'ESCAPED' }
        : { kind: 'swallow', from: 'hero', to: 'enemy', label: 'GULP!' };
    case 'regurgitate':
      return { kind: 'spit', from: 'hero', to: 'enemy', label: 'FREE!' };
    case 'digest':
      return tick('harm', entry.amount - entry.absorbed, 'hero');
    case 'airborne':
      return { kind: 'airborne', from: entry.target, to: entry.target, label: 'AIRBORNE' };
    case 'landing':
      return tick('harm', entry.damage, entry.target);
    case 'acidHarm':
      return tick('harm', entry.damage, entry.target);
    case 'affixTick':
      if (entry.affix === 'harm') return tick('harm', entry.amount, enemy);
      if (entry.affix === 'aid' && entry.amount)
        return { kind: 'heal', from: 'hero', to: 'hero', label: '+' + entry.amount };
      break;
    case 'aura':
      if (entry.slot === 'immolation' && entry.amount) return tick('harm', entry.amount, enemy);
      break;
    case 'priest':
      if (entry.healing) return { kind: 'heal', from: 'hero', to: 'hero', label: '+' + entry.healing };
      if (entry.defense) return strike('magic', 'hero', enemy, entry.damage);
      break;
    case 'poison':
      return tick('poison', entry.damage, enemy);
    case 'bossVenomTick':
      return tick('poison', entry.damage, entry.target);
    case 'impale':
      return strike('melee', 'enemy', 'hero', entry.damage, entry.roll.successes >= entry.tier ? 0 : 1);
    case 'split':
      return { kind: 'split', from: 'enemy', to: 'enemy', label: '' };
    case 'shadowstep':
    case 'openingPrepare':
    case 'takeCover':
    case 'prowl':
    case 'prepare':
      return { kind: 'hide', from: 'hero', to: 'hero', label: 'STEALTH' };
    default:
      break;
  }
  return undefined;
}

function unitAttack(type: UndeadKind): OffensiveAction {
  if (type === 'skeletal-archer') return 'ranged';
  return type === 'lich' ? 'magic' : 'melee';
}
function enemyActor(entry: Entry): Actor {
  return entry.opponent &&
    entry.opponent !== 'Flesh Golem' &&
    entry.opponent !== 'Slymok' &&
    entry.opponent !== 'Cave Bear' &&
    entry.opponent !== 'Bandit Lord'
    ? entry.opponent
    : 'enemy';
}

// A unit group shares a sprite. Combine its adjacent attacks without crossing another actor's turn.
export function combatMotion(before: BattleState, turn: TurnRolls | null | undefined): Cue[] {
  if (!turn || turn === before.lastTurn) return [];
  const cues: Cue[] = [];
  let group: { type: UndeadKind; damage: number; successes: number; target: Actor } | undefined;
  const start = before.heroPending ? (before.lastTurn?.length ?? 0) : 0;
  for (const entry of turn.slice(start)) {
    const enemy = enemyActor(entry);
    if (entry.kind === 'servant' && entry.roll) {
      if (group?.type === entry.type && group.target === enemy) cues.pop();
      else group = { type: entry.type, target: enemy, damage: 0, successes: 0 };
      group.damage += entry.damage;
      group.successes += entry.roll.attack.successes;
      const kind = unitAttack(entry.type);
      cues.push(strike(kind, entry.type, enemy, group.damage, group.successes));
      continue;
    }
    group = undefined;
    const cue = attackCue(entry, before.offense, enemy) ?? recovery(entry, enemy) ?? effectCue(entry, enemy);
    if (cue) cues.push(cue);
    if (entry.kind === 'standFirm') {
      if (entry.hero) cues.push({ kind: 'heal', from: 'hero', to: 'hero', label: '+' + entry.hero });
      if (entry.squire) cues.push({ kind: 'heal', from: 'hero', to: 'squire', label: '+' + entry.squire });
    }
  }
  return cues;
}
