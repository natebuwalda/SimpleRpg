import { commandReason, isHostCommand } from './undead-commands';
import { GROUP_LIMIT, UNDEAD, isUndead, isNecromancer, raiseReason } from './undead';
import { windValue } from './rage';
import {
  isStudySlot,
  meditationRecovery,
  remainingPreparation,
  studySlots,
  type StudySlot,
} from './preparation';
import { devotionShift, isPaladinStrike } from './paladin';
import { castPrayer, isPriestAction, priestReason } from './priest';
import { cultistReason } from './cultist';
import { devotionPool } from './devotion';
import {
  startingResources,
  isWolfAttack,
  pounceDice,
  classActions,
  CombatCommand,
  explosionPower,
  nukePower,
  auraDice,
} from './combat-actions';
import { rollPool, type RandomSource } from './dice';
import type { BattleClassAction, BattleState, TurnRolls } from './types';

type RogueAction = Extract<BattleClassAction, { kind: 'exploit' }>;

// Convert the entire stack without rounding large counts or exceeding Opportunity capacity.
function convertStacks(action: RogueAction) {
  const space = BigInt(action.maxResources - action.currentResources);
  const resourceGain = Number(action.stacks < space ? action.stacks : space);
  const currentResources = action.currentResources + resourceGain;
  return {
    converted: { ...action, stacks: 0n, currentResources },
    conversion: { stacks: action.stacks, resourceGain, currentResources },
  };
}

export function prepareRogue(action: RogueAction) {
  return {
    ...action,
    currentResources: action.currentResources - 1,
    openingPrepareAvailable: false,
    stealthed: true,
  };
}

export function validResourceAmount(amount: number | undefined, maximum: number): boolean {
  return amount !== undefined && Number.isSafeInteger(amount) && amount >= 1 && amount <= maximum;
}

interface Check {
  slot?: StudySlot;
  state: BattleState;
  command: CombatCommand;
  currentResources: number;
  amount?: number;
}
interface Turn {
  vulnerable: boolean;
  turnOrder: BattleState['turnOrder'];
  slot?: StudySlot;
  command: CombatCommand | 'useItem';
  amount: number | undefined;
  heroHp: number;
  maxHeroHp: number;
  initiative: number;
  defense: () => number;
  rng: RandomSource;
  heroAttack: (extraDice?: number) => { successes: number; damage: number };
  hurtEnemy: (damage: number) => number;
}
interface Outcome {
  action: BattleClassAction;
  entry: TurnRolls[number];
}
interface ClassStrategy<K extends BattleClassAction['kind']> {
  reason(action: Extract<BattleClassAction, { kind: K }>, check: Check): string | null;
  play(action: Extract<BattleClassAction, { kind: K }>, turn: Turn): Outcome | undefined;
}
const unavailable = 'This action is unavailable for your class.';
function momentumReason(
  action: Extract<BattleClassAction, { kind: 'momentum' }>,
  state: BattleState,
  currentResources: number,
) {
  if (!state.meleeWeapon) return 'Momentum requires a Melee weapon.';
  if (action.blade?.enchantment && !action.stacks) return 'Release the enchantment before building Momentum.';
  const cost = action.stacks;
  if (cost <= BigInt(currentResources)) return null;
  return action.blade
    ? 'Momentum requires ' + cost + ' Stamina. Strike to gain Stamina.'
    : 'Momentum costs one Stamina per current stack.';
}

function enchantmentReason(
  action: Extract<BattleClassAction, { kind: 'momentum' }>,
  state: BattleState,
  command: 'flame' | 'siphon',
) {
  if (!state.meleeWeapon || !action.blade) return 'Requires a Melee weapon.';
  return action.blade.enchantment === command || action.stacks > 0n ? null : 'Requires Momentum.';
}
function guardianReason(
  state: BattleState,
  action: Extract<BattleClassAction, { kind: 'momentum' }>,
  command: string,
) {
  const s = action.squire;
  if (command === 'standFirm' && s?.hp === 0)
    return action.stacks >= 3n ? null : 'Reviving your Squire requires three Momentum.';
  if (command === 'interpose') {
    if (!s?.hp) return 'Squire incapacitated.';
    if (s.interpose) return 'Already protecting your Squire.';
    return action.stacks ? null : 'Requires one Momentum.';
  }
  if (!action.stacks) return 'Requires Momentum.';
  if (command === 'reprisal') return state.meleeWeapon ? null : 'Requires a Melee weapon.';
  return state.heroHp < state.maxHeroHp || (s?.hp && s.hp < s.maxHp) ? null : 'Requires missing Health.';
}
const warrior: ClassStrategy<'momentum'> = {
  reason(action, { state, command, currentResources }) {
    if (!classActions(state.baseCharacter).some((available) => available === command)) return unavailable;
    if (action.path === 'guardian' && command !== 'momentum') return guardianReason(state, action, command);
    if (command === 'rage') return state.meleeWeapon ? null : 'Requires a Melee weapon.';
    if (command === 'flame' || command === 'siphon') return enchantmentReason(action, state, command);
    if (['rally', 'secondWind'].includes(command)) {
      if (state.heroHp >= state.maxHeroHp) return 'Requires missing Health.';
      return action.stacks ? null : 'Requires Momentum.';
    }
    if (command === CombatCommand.Bloodlust) {
      if (!state.meleeWeapon) return 'Bloodlust requires a Melee weapon.';
      if (!action.stacks) return 'Requires Momentum.';
      return currentResources > 0 ? null : 'Bloodlust requires at least one Stamina.';
    }
    if (command === CombatCommand.Momentum) return momentumReason(action, state, currentResources);
    if (command === CombatCommand.Execute)
      return state.enemyHp < currentResources
        ? null
        : 'Execute requires less target Health than your current Stamina.';
    return unavailable;
  },
  play(action, { command, heroHp, maxHeroHp, heroAttack }) {
    if (command === CombatCommand.Bloodlust) {
      const hit = heroAttack().successes > 0;
      return {
        action: { ...action, stacks: hit ? action.stacks + 1n : action.stacks, currentResources: 0 },
        entry: { kind: 'bloodlust', cost: action.currentResources, tier: hit ? Number(action.stacks) : 0 },
      };
    }
    if (command === 'rally' || command === 'secondWind') {
      const recovery =
        command === 'secondWind'
          ? windValue(maxHeroHp, action.stacks)
          : Math.ceil((maxHeroHp * Number(action.stacks)) / 20);
      const amount = Math.min(maxHeroHp - heroHp, recovery);
      return { action: { ...action, stacks: 0n }, entry: { kind: command, amount } };
    }
    if (command === CombatCommand.Execute) return { action, entry: { kind: 'execute' } };
    if (command !== CombatCommand.Momentum) return;
    heroAttack();
    const cost = Number(action.stacks);
    const stacks = action.stacks + 1n;
    const currentResources = action.currentResources - cost;
    return {
      action: { ...action, stacks, currentResources },
      entry: { kind: 'momentum', stacks, currentResources, cost },
    };
  },
};
const scout: ClassStrategy<'exploit'> = {
  reason(action, { command, state }) {
    if (action.wolf) return command === 'humanForm' || isWolfAttack(command) ? null : unavailable;
    if (command === 'prowl') return action.stacks > 0n ? null : 'Prowl requires an Exploit stack.';
    if (command !== 'wolfForm') return unavailable;
    if (!state.meleeWeapon || state.offense !== 'melee') return 'Wolf Form requires a Melee weapon.';
    return action.stacks > 0n || action.currentResources > 0
      ? null
      : 'Wolf Form needs a stack or 1 Opportunity.';
  },
  play(action, { command, heroAttack, turnOrder }) {
    if (command === 'prowl') {
      const { converted, conversion } = convertStacks(action);
      return { action: { ...converted, stealthed: true }, entry: { kind: 'prowl', ...conversion } };
    }
    if (!isWolfAttack(command)) return;
    const fromStack = action.stacks > 0n;
    const stacks = action.stacks - (fromStack ? 1n : 0n);
    const currentResources = action.currentResources - (fromStack ? 0 : 1);
    const attackBonus = command === 'bite' ? 2 : command === 'pounce' ? pounceDice(turnOrder) : 0;
    const extraDice = attackBonus + (action.stealthed ? 2 : 0);
    const hit = heroAttack(extraDice);
    const success = command === 'savageBite' ? hit.damage > 0 : hit.successes > 0;
    const wolf = stacks > 0n || currentResources > 0;
    return {
      action: { ...action, stacks, currentResources, wolf, stealthed: false },
      entry: { kind: 'wolfAttack', attack: command, success, extraDice, fromStack, reverted: !wolf },
    };
  },
};
const assassin: ClassStrategy<'exploit'> = {
  reason(action, { state, command, currentResources }) {
    if (command !== 'shadowstep' && command !== 'envenom' && command !== 'assassinate') return unavailable;
    if (!state.meleeWeapon || state.offense !== 'melee') return 'Assassin skills require a Melee weapon.';
    if (command === 'shadowstep')
      return action.stacks > 0n ? null : 'Shadowstep requires at least one Exploit stack.';
    if (command === 'envenom') return currentResources >= 1 ? null : 'Envenom requires one Opportunity.';
    if (!action.stealthed) return 'Assassinate requires Stealth.';
    return currentResources >= 2 ? null : 'Assassinate requires two Opportunity.';
  },
  play(action, { command, heroAttack, vulnerable }) {
    if (command === 'shadowstep') {
      const { converted, conversion } = convertStacks(action);
      return {
        action: { ...converted, stealthed: true },
        entry: { kind: 'shadowstep', ...conversion },
      };
    }
    if (command === 'envenom') {
      const applied = heroAttack().successes > 0;
      return {
        action: { ...action, currentResources: action.currentResources - 1 },
        entry: { kind: 'envenom', applied, tier: action.toxinTier ?? 1 },
      };
    }
    if (command !== 'assassinate') return;
    const cost = 2;
    const currentResources = action.currentResources - cost;
    heroAttack();
    return {
      action: { ...action, currentResources, stealthed: vulnerable },
      entry: { kind: 'assassinate', cost, currentResources, stealthed: vulnerable },
    };
  },
};
const archer: ClassStrategy<'exploit'> = {
  reason(action, { state, command, currentResources }) {
    if (command !== 'takeCover' && command !== 'pinningShot' && command !== 'piercingShot')
      return unavailable;
    if (state.offense !== 'ranged') return 'Archer skills require a Ranged weapon.';
    if (command === 'takeCover')
      return action.stacks > 0n ? null : 'Take Cover requires at least one Exploit stack.';
    return currentResources >= 2 ? null : 'This shot requires two Opportunity.';
  },
  play(action, { command, heroAttack }) {
    if (command === 'takeCover') {
      const { converted, conversion } = convertStacks(action);
      return { action: { ...converted, stealthed: true }, entry: { kind: 'takeCover', ...conversion } };
    }
    if (command !== 'pinningShot' && command !== 'piercingShot') return;
    const { damage } = heroAttack();
    const pinned = command === 'pinningShot' && damage > 0;
    const currentResources = action.currentResources - 2;
    return {
      action: { ...action, currentResources, stealthed: false, ...(pinned && { pinned: true }) },
      entry: { kind: 'archerShot', shot: command, pinned, currentResources },
    };
  },
};
const rogue: ClassStrategy<'exploit'> = {
  reason(action, { state, command, currentResources }) {
    if (command === CombatCommand.OpeningPrepare && !action.openingPrepareAvailable)
      return 'Opening Prepare is available before the first round.';
    if (command === CombatCommand.Prepare || command === CombatCommand.OpeningPrepare)
      return currentResources > 0 ? null : 'Prepare requires one Opportunity.';
    if (command === CombatCommand.Mug) {
      if (action.path !== 'masterThief') return unavailable;
      if (action.muggedStacks) return 'Already mugged. Collect the bonus on victory.';
      if (state.turnOrder[0].combatant !== 'hero') return 'Mug requires acting before the target.';
      return action.stacks > 0n ? null : 'Mug requires at least one stack.';
    }
    if (command === CombatCommand.Exploit) {
      if (state.turnOrder[0].combatant !== 'hero') return 'Exploit requires acting before the target.';
      return action.stacks > 0n ? null : 'Exploit requires at least one stack.';
    }
    return unavailable;
  },
  play(action, { command, initiative, hurtEnemy, heroAttack }) {
    if (command === CombatCommand.Prepare) {
      const prepared = prepareRogue(action);
      return {
        action: prepared,
        entry: { kind: 'prepare', successes: initiative + 1, currentResources: prepared.currentResources },
      };
    }
    if (command !== CombatCommand.Exploit && command !== CombatCommand.Mug) return;
    const { converted, conversion } = convertStacks(action);
    if (command === CombatCommand.Mug) {
      const earned = heroAttack().damage > 0;
      return {
        action: { ...converted, stealthed: false, ...(earned && { muggedStacks: action.stacks }) },
        entry: { kind: 'mug', ...conversion, earned },
      };
    }
    return {
      action: { ...converted, stealthed: false },
      entry: { kind: 'exploit', ...conversion, damage: hurtEnemy(converted.currentResources) },
    };
  },
};
type WizardAction = Extract<BattleClassAction, { kind: 'nuke' }>;
function discharge(action: WizardAction, { slot, defense, rng, hurtEnemy }: Turn): Outcome {
  if (slot !== 'immolation' && slot !== 'retribution' && slot !== 'celerity') throw Error('Invalid aura');
  const spent = action.slots[slot];
  const power = slot === 'retribution' ? (action.bombs ?? 0) : auraDice(spent, action.concentration);
  const attack = slot === 'immolation' ? rollPool(power, rng) : undefined;
  const block = slot === 'celerity' ? undefined : rollPool(defense(), rng);
  const damage = block ? hurtEnemy(Math.max(0, (attack?.successes ?? power) - block.successes)) : 0;
  return {
    action: { ...action, slots: { ...action.slots, [slot]: 0 }, ...(slot === 'retribution' && { bombs: 0 }) },
    entry: { kind: 'discharge', slot, spent, power, damage, attack, defense: block },
  };
}
function dischargeReason(action: WizardAction, slot: StudySlot) {
  if (action.path !== 'abjurer' || (slot !== 'immolation' && slot !== 'celerity' && slot !== 'retribution'))
    return unavailable;
  if (!action.slots[slot]) return 'Prepare this aura first.';
  return slot === 'retribution' && !action.bombs ? 'Take a damaging hit to charge Arcane Bomb.' : null;
}
function heldGroup(action: WizardAction, slot: StudySlot) {
  return isNecromancer(action) && action.host.groups.some((g) => g.kind === slot);
}
export function study(action: WizardAction, slot: StudySlot, amount?: number) {
  const released = action.slots[slot];
  const reservedResources = released > 0 || heldGroup(action, slot) ? 0 : amount!;
  const currentResources = action.currentResources + released - reservedResources;
  return {
    action: {
      ...action,
      slots: { ...action.slots, [slot]: reservedResources },
      ...(slot === 'retribution' && { bombs: 0 }),
      currentResources,
    },
    entry: { kind: 'study' as const, slot, reservedResources, released, currentResources },
  };
}
export function studyReason(
  action: WizardAction,
  slot: StudySlot,
  currentResources: number,
  amount?: number,
) {
  if (!isStudySlot(slot) || !studySlots(action.path).includes(slot)) return unavailable;
  if (action.slots[slot] > 0 || heldGroup(action, slot)) return null;
  if (isUndead(slot)) {
    if (!isNecromancer(action) || action.host.groups.length >= GROUP_LIMIT)
      return 'Release one of your four groups first.';
    if (!amount || amount % UNDEAD[slot].cost) return 'Reserve Mana for whole servants.';
  }
  if (currentResources === 0) return 'Study requires available Mana.';
  const remaining = remainingPreparation(action.damage, action.slots);
  if (!remaining) return 'Preparation full. Release a slot to make room.';
  if (amount !== undefined && amount > remaining && remaining < currentResources)
    return 'Only ' + remaining + ' Preparation remaining.';
  if (slot === 'nuke' && amount !== 1) return 'Nuke reserves exactly one Mana.';
  return validResourceAmount(amount, currentResources)
    ? null
    : 'Enter a whole number within your available Mana.';
}
const wizard: ClassStrategy<'nuke'> = {
  reason(action, { command, currentResources, amount, slot = 'shield' }) {
    if (isHostCommand(command)) return commandReason(action, command, slot, currentResources);
    if (command === 'raiseDead') return raiseReason(action, slot);
    if (command === 'discharge') return dischargeReason(action, slot);
    if (command === 'meditation') {
      if (action.path !== 'archmage') return unavailable;
      return meditationRecovery(action.maxResources, currentResources, action.slots) > 0
        ? null
        : 'No unreserved Mana to restore.';
    }
    if (command === 'explosion')
      return action.path !== 'evoker'
        ? unavailable
        : currentResources > 0
          ? null
          : 'Explosion requires one available Mana.';
    if (command === CombatCommand.Nuke) {
      if (action.path && action.path !== 'archmage') return unavailable;
      return currentResources > 0 ? null : 'Nuke requires one available Mana.';
    }
    if (command === CombatCommand.Study) return studyReason(action, slot, currentResources, amount);
    return unavailable;
  },
  play(action, turn) {
    if (turn.command === 'discharge') return discharge(action, turn);
    const { command, amount, slot = 'shield' } = turn;
    if (command === CombatCommand.Study) {
      return study(action, slot, amount);
    }
    if (command === 'meditation') {
      const amount = meditationRecovery(action.maxResources, action.currentResources, action.slots);
      const currentResources = action.currentResources + amount;
      return {
        action: { ...action, currentResources },
        entry: { kind: 'meditation', amount, currentResources },
      };
    }
    if (command !== CombatCommand.Nuke && command !== 'explosion') return;
    const currentResources = action.currentResources - 1;
    return {
      action: { ...action, casting: command, currentResources },
      entry: { kind: 'casting', spell: command, currentResources },
    };
  },
};
export function spellPower(action: WizardAction, focus: number) {
  return action.casting === 'explosion'
    ? explosionPower(action.damage, action.slots.explosion, focus)
    : nukePower(action.damage, action.slots.nuke > 0, focus);
}
const cleric: ClassStrategy<'cleric'> = {
  reason(action, { command, currentResources, state, amount }) {
    const { maxResources } = action;
    if (action.pacts)
      return cultistReason(action.pacts, command, amount, currentResources, maxResources, state.offense);
    if (action.path === 'priest') return priestReason(action, command, currentResources);
    if (action.path === 'paladin') {
      if (!isPaladinStrike(command)) return unavailable;
      if (!state.meleeWeapon || state.offense !== 'melee') return 'Paladin strikes require a Melee weapon.';
      if (
        (command === 'judgment' || command === 'domination') &&
        !devotionShift(command, currentResources, maxResources)
      )
        return command === 'judgment'
          ? 'Judgment requires Devotion above midpoint.'
          : 'Domination requires Devotion below midpoint.';
      return null;
    }
    if (command === CombatCommand.Balance) {
      if (action.path !== 'hierophant') return unavailable;
      return currentResources === startingResources(maxResources)
        ? 'Devotion is already at the Balance target.'
        : null;
    }
    if (command === CombatCommand.Heal)
      return currentResources > 0 ? null : 'Heal requires at least one Devotion.';
    if (command === CombatCommand.Smite) return currentResources < maxResources ? null : 'Devotion is full.';
    return unavailable;
  },
  play(action, turn): Outcome | undefined {
    const { command, heroHp, rng, hurtEnemy, heroAttack } = turn;
    if (action.path === 'priest' && isPriestAction(command)) return castPrayer(action, command, turn);
    if (action.path === 'paladin' && isPaladinStrike(command)) {
      const shift = devotionShift(command, action.currentResources, action.maxResources);
      const { damage } = heroAttack(command === 'judgment' ? -2 * shift : 0);
      const healing =
        command === 'domination' ? Math.min(shift, damage, Math.max(0, action.maxHp - heroHp)) : 0;
      const currentResources = action.currentResources + shift;
      return {
        action: { ...action, currentResources },
        entry: { kind: 'paladinStrike', command, currentResources, healing },
      };
    }
    if (command === CombatCommand.Balance && action.path === 'hierophant') {
      const currentResources = startingResources(action.maxResources);
      return { action: { ...action, currentResources }, entry: { kind: 'balance', currentResources } };
    }
    if (command !== CombatCommand.Heal && command !== CombatCommand.Smite) return;
    const healing = command === CombatCommand.Heal;
    const roll = rollPool(devotionPool(action, healing ? action.pool : action.smitePool), rng);
    const limit = healing ? action.currentResources : action.maxResources - action.currentResources;
    const power = Math.min(roll.successes, limit);
    const amount = healing ? Math.min(power, Math.max(0, action.maxHp - heroHp)) : hurtEnemy(power);
    const currentResources = action.currentResources + (healing ? -1 : 1);
    return {
      action: { ...action, currentResources },
      entry: { kind: command, roll, amount, currentResources },
    };
  },
};

function rogueStrategy(action: RogueAction) {
  if (action.path === 'scout') return scout;
  if (action.path === 'assassin') return assassin;
  return action.path === 'archer' ? archer : rogue;
}
export function classActionReason(check: Check) {
  const action = check.state.classAction;
  switch (action.kind) {
    case 'momentum':
      return warrior.reason(action, check);
    case 'exploit':
      return rogueStrategy(action).reason(action, check);
    case 'nuke':
      return wizard.reason(action, check);
    case 'cleric':
      return cleric.reason(action, check);
  }
}
export function playClassAction(action: BattleClassAction, turn: Turn) {
  switch (action.kind) {
    case 'momentum':
      return warrior.play(action, turn);
    case 'exploit':
      return rogueStrategy(action).play(action, turn);
    case 'nuke':
      return wizard.play(action, turn);
    case 'cleric':
      return cleric.play(action, turn);
  }
}
