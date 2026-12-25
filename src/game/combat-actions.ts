import type { GearAffix } from './affixes';
import type { CharacterData, CharacterRatings } from './character';
import { MAX_COMBAT_POOL } from './dice';
import { WARRIOR_PATHS } from './specialization';

export type OffensiveAction = 'melee' | 'magic' | 'ranged';
export type ClassAction =
  | 'rally'
  | 'secondWind'
  | 'bloodlust'
  | 'momentum'
  | 'nuke'
  | 'exploit'
  | 'heal'
  | 'smite'
  | 'execute'
  | 'prepare'
  | 'study';
export type CombatCommand = OffensiveAction | ClassAction | GearAffix | 'run' | 'openingPrepare';
export const CombatCommand = {
  Melee: 'melee',
  Magic: 'magic',
  Ranged: 'ranged',
  Momentum: 'momentum',
  Nuke: 'nuke',
  Exploit: 'exploit',
  Heal: 'heal',
  Smite: 'smite',
  Execute: 'execute',
  Rally: 'rally',
  Bloodlust: 'bloodlust',
  SecondWind: 'secondWind',
  Prepare: 'prepare',
  Study: 'study',
  Aid: 'aid',
  Harm: 'harm',
  Growth: 'growth',
  Bind: 'bind',
  Run: 'run',
  OpeningPrepare: 'openingPrepare',
} as const satisfies { [K in CombatCommand as Capitalize<K>]: K };
const combatCommands = new Set<string>(Object.values(CombatCommand));

export type ClassId = 'warrior' | 'wizard' | 'rogue' | 'cleric';

export const CLASS_DEFINITIONS = {
  warrior: {
    label: 'Warrior',
    offense: CombatCommand.Melee,
    classActions: [CombatCommand.Momentum, CombatCommand.Execute],
  },
  wizard: {
    label: 'Wizard',
    offense: CombatCommand.Magic,
    classActions: [CombatCommand.Nuke, CombatCommand.Study],
  },
  rogue: {
    label: 'Rogue',
    offense: CombatCommand.Melee,
    classActions: [CombatCommand.Exploit, CombatCommand.Prepare],
  },
  cleric: {
    label: 'Cleric',
    offense: CombatCommand.Melee,
    classActions: [CombatCommand.Heal, CombatCommand.Smite],
  },
} as const satisfies Record<
  ClassId,
  { label: string; offense: OffensiveAction; classActions: readonly ClassAction[] }
>;

export function momentumAttackDice(strikeDice: number): number {
  return Math.max(0, strikeDice - 1);
}

export const CLASS_ACTION_DEFINITIONS = {
  rally: {
    label: 'Rally',
    description: 'Spend all Momentum to restore 5% of max Health per stack, rounded up.',
  },
  bloodlust: {
    label: 'Bloodlust',
    description:
      'Spend all Resources (minimum one) to Strike with at least one Momentum. One attack success, even if blocked, applies Harm at your current stack count for two enemy turns, then grants one Momentum.',
  },
  secondWind: {
    label: 'Second Wind',
    description: 'Spend all Momentum to restore 10% of max Health per stack, rounded up.',
  },
  momentum: {
    label: 'Momentum',
    description:
      'Attack with one fewer die than Strike, then gain a stack even on a miss. Pay one Resource per existing stack and earn none from this attack. Each stack adds one die to Strike and Defense.',
  },
  execute: { label: 'Execute', description: 'Defeat a target with less Health than your current Resources.' },
  nuke: {
    label: 'Nuke',
    description:
      'Spend one Resource. Nuke uses half of Cunning + Arcana unless Nuke is prepared. Concentration scales damage before Defense.',
  },
  study: {
    label: 'Study',
    description:
      'Reserve or release one slot per turn. Shield blocks damage, Nuke unlocks full power, Missile boosts Magic and Rest restores Concentration.',
  },
  exploit: {
    label: 'Exploit',
    description:
      'Act first to convert Exploit stacks into Resources and deal damage equal to the resulting balance.',
  },
  prepare: {
    label: 'Prepare',
    description: 'Spend one Resource to gain Stealth and add one initiative success starting next round.',
  },
  heal: { label: 'Heal', description: 'Restore Health up to current Resources, then spend one Resource.' },
  smite: {
    label: 'Smite',
    description: 'Deal direct damage up to missing Resources, then gain one Resource.',
  },
} as const satisfies Record<ClassAction, { label: string; description: string }>;

export const OFFENSIVE_ACTIONS = {
  melee: { label: 'Strike', skill: 'melee' },
  magic: { label: 'Magic', skill: 'magic' },
  ranged: { label: 'Shoot', skill: 'ranged' },
} as const satisfies Record<OffensiveAction, { label: string; skill: keyof CharacterRatings['skills'] }>;

export function classLabel({ classId, specialization }: CharacterData) {
  return specialization ? WARRIOR_PATHS[specialization] : CLASS_DEFINITIONS[classId].label;
}

export function classActions({
  classId,
  specialization,
}: CharacterData): readonly [ClassAction, ...ClassAction[]] {
  if (specialization === 'champion') return ['momentum', 'execute', 'rally'];
  if (specialization === 'berserker') return ['momentum', 'bloodlust', 'secondWind'];
  return CLASS_DEFINITIONS[classId].classActions;
}

export function isClassId(value: unknown): value is ClassId {
  return typeof value === 'string' && Object.hasOwn(CLASS_DEFINITIONS, value);
}

export function isCombatCommand(value: unknown): value is CombatCommand {
  return typeof value === 'string' && combatCommands.has(value);
}

export function getCombatPools({ attributes, skills }: CharacterRatings, action: OffensiveAction) {
  return {
    attack: attributes.prowess + skills[OFFENSIVE_ACTIONS[action].skill],
    defense: getDefensePool({ attributes, skills }),
  };
}

export function getCappedCombatStats(
  character: CharacterRatings,
  offense: OffensiveAction,
  rawInitiative: number,
) {
  const { attack, defense } = getCombatPools(character, offense);
  return {
    attack: Math.min(attack, MAX_COMBAT_POOL),
    defense: Math.min(defense, MAX_COMBAT_POOL),
    initiativeDice: Math.min(rawInitiative, MAX_COMBAT_POOL),
    rawInitiative,
  };
}

export function getNukeDamage({ attributes, skills }: CharacterRatings): number {
  return attributes.cunning + skills.arcana;
}

export function nukePower(damage: number, prepared: boolean, concentration: number): number {
  const power = damage * (prepared ? 1 : 0.5) * concentration;
  // Avoid losing a whole point when repeated fractional hits leave a near-integer.
  const nearest = Math.round(power);
  return Math.abs(power - nearest) < Math.min(1e-9, Number.EPSILON * power * 4) ? nearest : Math.floor(power);
}

export function getDefensePool({ attributes, skills }: CharacterRatings): number {
  return attributes.resistance + skills.defense;
}

export function getStealthPool({ attributes, skills }: CharacterRatings): number {
  return Math.min(attributes.cunning + skills.stealth, MAX_COMBAT_POOL);
}

export function getClericPool(
  { attributes, skills }: CharacterRatings,
  action: 'heal' | 'smite' = 'heal',
): number {
  return Math.min(attributes.resistance + skills[action === 'heal' ? 'medicine' : 'arcana'], MAX_COMBAT_POOL);
}

export function startingResources(maxResources: number): number {
  return Math.ceil(maxResources / 2);
}
