import type { TurnOrder } from './types';
import type { GearAffix } from './affixes';
import type { CharacterData, CharacterRatings } from './character';
import { MAX_COMBAT_POOL } from './dice';
import { PATH_NAMES } from './specialization';

export type OffensiveAction = 'melee' | 'magic' | 'ranged';
export type PaladinStrike = 'consecrate' | 'desecrate' | 'judgment' | 'domination';
export const MIRACLES = ['restoration', 'divineWrath', 'deliverance', 'divineIntervention'] as const;
export type Miracle = (typeof MIRACLES)[number];
export type PriestAction = 'prayer' | 'divineLight' | Miracle;
export const PACTS = ['ruin', 'hunger', 'torment', 'dread', 'corruption'] as const;
export type Pact = (typeof PACTS)[number];
export const POUNCE_BONUS = 4;
export function pounceDice([first, second]: TurnOrder) {
  return first.combatant === 'hero' && first.successes > second.successes ? POUNCE_BONUS : 0;
}
const WOLF_ATTACKS = ['bite', 'savageBite', 'pounce'] as const;
export type WolfAttack = (typeof WOLF_ATTACKS)[number];
export function isWolfAttack(command: string): command is WolfAttack {
  return WOLF_ATTACKS.some((action) => action === command);
}
export type ClassAction =
  | WolfAttack
  | 'prowl'
  | 'wolfForm'
  | 'humanForm'
  | Pact
  | 'bloodOffering'
  | 'absolution'
  | PriestAction
  | PaladinStrike
  | 'rally'
  | 'interpose'
  | 'reprisal'
  | 'standFirm'
  | 'secondWind'
  | 'rage'
  | 'frenzy'
  | 'recklessBlow'
  | 'bloodFeast'
  | 'rampage'
  | 'acceptPain'
  | 'bloodlust'
  | 'flame'
  | 'siphon'
  | 'momentum'
  | 'empower'
  | 'sacrifice'
  | 'raiseDead'
  | 'discharge'
  | 'meditation'
  | 'explosion'
  | 'nuke'
  | 'envenom'
  | 'shadowstep'
  | 'assassinate'
  | 'takeCover'
  | 'pinningShot'
  | 'piercingShot'
  | 'mug'
  | 'exploit'
  | 'heal'
  | 'balance'
  | 'smite'
  | 'execute'
  | 'prepare'
  | 'study';
export type CombatCommand =
  OffensiveAction | ClassAction | GearAffix | 'run' | 'land' | 'wait' | 'avertEyes' | 'openingPrepare';
export const CombatCommand = {
  Melee: 'melee',
  Magic: 'magic',
  Ranged: 'ranged',
  Flame: 'flame',
  Siphon: 'siphon',
  Momentum: 'momentum',
  Empower: 'empower',
  Sacrifice: 'sacrifice',
  RaiseDead: 'raiseDead',
  Discharge: 'discharge',
  Meditation: 'meditation',
  Explosion: 'explosion',
  Nuke: 'nuke',
  Bite: 'bite',
  SavageBite: 'savageBite',
  Pounce: 'pounce',
  Prowl: 'prowl',
  WolfForm: 'wolfForm',
  HumanForm: 'humanForm',
  Envenom: 'envenom',
  Shadowstep: 'shadowstep',
  Assassinate: 'assassinate',
  TakeCover: 'takeCover',
  PinningShot: 'pinningShot',
  PiercingShot: 'piercingShot',
  Mug: 'mug',
  Exploit: 'exploit',
  Heal: 'heal',
  Prayer: 'prayer',
  BloodOffering: 'bloodOffering',
  Absolution: 'absolution',
  Ruin: 'ruin',
  Hunger: 'hunger',
  Torment: 'torment',
  Dread: 'dread',
  Corruption: 'corruption',
  DivineLight: 'divineLight',
  Restoration: 'restoration',
  DivineWrath: 'divineWrath',
  Deliverance: 'deliverance',
  DivineIntervention: 'divineIntervention',
  Consecrate: 'consecrate',
  Desecrate: 'desecrate',
  Judgment: 'judgment',
  Domination: 'domination',
  Balance: 'balance',
  Smite: 'smite',
  Execute: 'execute',
  Rally: 'rally',
  Rage: 'rage',
  Frenzy: 'frenzy',
  RecklessBlow: 'recklessBlow',
  BloodFeast: 'bloodFeast',
  Rampage: 'rampage',
  AcceptPain: 'acceptPain',
  Bloodlust: 'bloodlust',
  Interpose: 'interpose',
  Reprisal: 'reprisal',
  StandFirm: 'standFirm',
  SecondWind: 'secondWind',
  Prepare: 'prepare',
  Study: 'study',
  Aid: 'aid',
  Harm: 'harm',
  Growth: 'growth',
  Bind: 'bind',
  Run: 'run',
  Land: 'land',
  Wait: 'wait',
  AvertEyes: 'avertEyes',
  OpeningPrepare: 'openingPrepare',
} as const satisfies { [K in CombatCommand as Capitalize<K>]: K };
const combatCommands = new Set<string>(Object.values(CombatCommand));

export type ClassId = 'warrior' | 'wizard' | 'rogue' | 'cleric';

export const CLASS_DEFINITIONS = {
  warrior: {
    resource: 'Stamina',
    label: 'Warrior',
    offense: CombatCommand.Melee,
    classActions: [CombatCommand.Momentum, CombatCommand.Execute],
  },
  wizard: {
    resource: 'Mana',
    label: 'Wizard',
    offense: CombatCommand.Magic,
    classActions: [CombatCommand.Nuke, CombatCommand.Study],
  },
  rogue: {
    resource: 'Opportunity',
    label: 'Rogue',
    offense: CombatCommand.Melee,
    classActions: [CombatCommand.Exploit, CombatCommand.Prepare],
  },
  cleric: {
    resource: 'Devotion',
    label: 'Cleric',
    offense: CombatCommand.Melee,
    classActions: [CombatCommand.Heal, CombatCommand.Smite],
  },
} as const satisfies Record<
  ClassId,
  { label: string; resource: string; offense: OffensiveAction; classActions: readonly ClassAction[] }
>;

export function assassinateBladeDice(hero: CharacterRatings, tier: number) {
  return Math.min(MAX_COMBAT_POOL, hero.attributes.prowess + hero.skills.stealth + tier);
}

export function momentumAttackDice(strikeDice: number): number {
  return Math.max(0, strikeDice - 1);
}

export const CLASS_ACTION_DEFINITIONS = {
  rally: {
    label: 'Rally',
    description: 'Spend all Momentum to restore 5% of max Health per stack, rounded up.',
  },
  rage: {
    label: 'Rage',
    description:
      'Enter freely with a Melee weapon. Each stack adds three attack dice. Defer damage as Debt. Healing pays Debt first. Rampage to leave, or win for one recovery turn.',
  },
  frenzy: {
    label: 'Frenzy',
    description: 'Two attacks at 75% dice each. Gain one Momentum if either damages Health.',
  },
  recklessBlow: {
    label: 'Reckless Blow',
    description:
      'Spend one Stamina. Add Defense to attack and lose Defense this round. Gain one Momentum on Health damage.',
  },
  bloodFeast: { label: 'Blood Feast', description: 'Consume remaining Harm to recover its total value.' },
  rampage: {
    label: 'Rampage',
    description:
      'Strike with six bonus dice per Momentum. Spend all stacks and settle Debt immediately, even on victory.',
  },
  acceptPain: { label: 'Accept the Pain', description: 'Settle Damage Debt without healing.' },
  bloodlust: {
    label: 'Bloodlust',
    description:
      'Spend all Stamina (minimum one) to Strike with at least one Momentum. On any attack success, even if blocked, apply Harm at your current stack count for two enemy turns, then gain one Momentum.',
  },
  interpose: {
    label: 'Interpose',
    description: 'Free action. Spend one Momentum to take the next ordinary attack aimed at your Squire.',
  },
  reprisal: {
    label: 'Reprisal',
    description: 'Spend all Momentum for a melee attack with two extra dice per stack.',
  },
  standFirm: {
    label: 'Stand Firm',
    description:
      'Spend one Momentum to heal both allies for 15% of maximum Health. A fallen Squire halves your Defense. Spend three instead to revive them at 25% Health and end Wounded Distraction.',
  },
  secondWind: {
    label: 'Second Wind',
    description: 'Spend all Momentum to restore 10% of max Health per stack, rounded up.',
  },
  flame: {
    label: 'Flame',
    description:
      'Toggle freely. Each Strike spends one Momentum, even on a miss. Any attack success applies weapon-tier Harm for two enemy turns, even if blocked.',
  },
  siphon: {
    label: 'Siphon',
    description:
      'Toggle freely. Each Strike spends one Momentum, even on a miss. Recover Health equal to Health damage dealt, up to weapon tier.',
  },
  momentum: {
    label: 'Momentum',
    description:
      'Attack with one fewer die than Strike, then gain a stack even on a miss. Pay one Stamina per existing stack and earn none from this attack. Each stack adds one die to Strike and Defense.',
  },
  execute: { label: 'Execute', description: 'Defeat a target with less Health than your current Stamina.' },
  empower: {
    label: 'Empower',
    description:
      'Spend 2 Mana. Each living servant in the group adds 50% more dice to its next two attacks, rounded up. Recasting refreshes the effect.',
  },
  sacrifice: {
    label: 'Sacrifice',
    description:
      'Consume the weakest servant in a group. Recover up to its Mana cost and 25 percentage points of Concentration. Its place stays reserved.',
  },
  raiseDead: {
    label: 'Raise Dead',
    description:
      'Restore every vacant place in one prepared group. New servants act next round. Concentration scales their starting Health, attack and Defense.',
  },
  discharge: {
    label: 'Discharge',
    description: 'Spend a prepared aura for a burst of power. Study releases it for a refund instead.',
  },
  meditation: {
    label: 'Meditation',
    description:
      'Spend a turn restoring 25% of maximum Mana, rounded up, within unreserved capacity. Keep all preparations active.',
  },
  explosion: {
    label: 'Explosion',
    description:
      'Spend one Mana to cast. Resolves next turn after Rest. Start at half of (Cunning + Arcana). Each point reserved for Explosion adds 1 damage. Concentration scales damage before Defense.',
  },
  nuke: {
    label: 'Nuke',
    description:
      'Spend one Mana to cast. Resolves next turn after Rest. Nuke uses half of Cunning + Arcana unless Nuke is prepared. Concentration scales damage before Defense.',
  },
  study: {
    label: 'Study',
    description:
      'Reserve or release one slot per turn. All slots share a limit of Cunning + Arcana. Shield blocks damage, Nuke unlocks full power, Missile boosts Magic and Rest restores Concentration.',
  },
  prowl: {
    label: 'Prowl',
    description:
      'Convert all Exploit stacks into Opportunity and enter Stealth. Requires one or more stacks.',
  },
  wolfForm: {
    label: 'Wolf Form',
    description:
      'Transform for free with a Melee weapon. Each attack spends one Exploit stack or, if none remain, one Opportunity. Attacking from Stealth adds 2 dice.',
  },
  humanForm: {
    label: 'Human Form',
    description:
      'Return for free to use items, gear, basic attacks or Run. Revert automatically when both stacks and Opportunity run out.',
  },
  bite: { label: 'Bite', description: 'Melee attack with 2 extra dice.' },
  savageBite: {
    label: 'Savage Bite',
    description: 'Deal Health damage after Defense and Guarded to apply tier 1 Harm.',
  },
  pounce: {
    label: 'Pounce',
    description: `Gain ${POUNCE_BONUS} attack dice with more initiative successes than the enemy. Any attack success reduces enemy initiative by one success next round, even if blocked.`,
  },
  shadowstep: {
    label: 'Shadowstep',
    description:
      'Requires a Melee weapon. Convert all Exploit stacks into Opportunity and enter Stealth. Requires at least one stack. Hidden Strike and Envenom leave a blade after attacking, even on a miss.',
  },
  envenom: {
    label: 'Envenom',
    description:
      'Spend 1 Opportunity for a Melee attack. Any attack success, even if blocked, adds Poison and refreshes all stacks for four enemy turns. Keeps Stealth and leaves a poisonous blade when hidden.',
  },
  assassinate: {
    label: 'Assassinate',
    description:
      'Spend 2 Opportunity from Stealth for a Melee attack. Consume the swarm, rolling Prowess + Stealth + weapon tier per blade. Keep Stealth if the target is Poisoned, Harmed or Bound when you attack.',
  },
  takeCover: {
    label: 'Take Cover',
    description:
      'Requires a Ranged weapon and at least one Exploit stack. Convert all stacks into Opportunity and enter Stealth, even when acting second.',
  },
  pinningShot: {
    label: 'Pinning Shot',
    description:
      'Spend 2 Opportunity to Shoot. Deal Health damage to skip the next enemy action. Breaks Stealth. Requires a Ranged weapon.',
  },
  piercingShot: {
    label: 'Piercing Shot',
    description:
      'Spend 2 Opportunity to Shoot without a Defense roll. Guarded still absorbs damage. Breaks Stealth. Requires a Ranged weapon.',
  },
  mug: {
    label: 'Mug',
    description:
      'Act first to convert all Exploit stacks and attack with your weapon. Deal damage to earn gold on victory equal to stacks × wave tier, plus a consumable at 3+ stacks. Once per enemy.',
  },
  exploit: {
    label: 'Exploit',
    description:
      'Act first to convert Exploit stacks into Opportunity and deal damage equal to the resulting balance.',
  },
  prepare: {
    label: 'Prepare',
    description: 'Spend one Opportunity to gain Stealth and add one initiative success starting next round.',
  },
  bloodOffering: {
    label: 'Blood Offering',
    description: 'Sacrifice 1 Health to lower Devotion by a quarter of capacity. Can be fatal.',
  },
  absolution: {
    label: 'Absolution',
    description: 'Break all Pacts before payment. Restore full Devotion and up to 25% of maximum Health.',
  },
  ruin: { label: 'Ruin', description: 'Add dice to basic Magic attacks.' },
  hunger: { label: 'Hunger', description: 'Steal Health on basic attacks, up to actual damage.' },
  torment: { label: 'Torment', description: 'Roll a free attack against Defense each paid turn.' },
  dread: { label: 'Dread', description: 'Remove enemy attack dice.' },
  corruption: { label: 'Corruption', description: 'Remove enemy Defense dice.' },
  prayer: { label: 'Prayer', description: 'Restore a quarter of Devotion capacity and a little Health.' },
  divineLight: {
    label: 'Divine Light',
    description: 'Deal damage against Defense for free. Power rises with Resistance, Arcana and Devotion.',
  },
  restoration: {
    label: 'Restoration',
    description: 'Recover Health based on Resistance, Medicine and Devotion.',
  },
  divineWrath: { label: 'Divine Wrath', description: 'Deal double Divine Light damage before Defense.' },
  deliverance: {
    label: 'Deliverance',
    description: 'Cleanse Venom, Murk and Petrification. Block the next damaging attack.',
  },
  divineIntervention: {
    label: 'Divine Intervention',
    description: 'Survive the next lethal hit at 1 Health this fight.',
  },
  heal: {
    label: 'Heal',
    description: 'Roll Resistance + Medicine. Current Devotion limits healing. Spend one Devotion.',
  },
  consecrate: {
    label: 'Consecrate',
    description: 'Strike and gain 15% of Devotion capacity, rounded up, even on a miss.',
  },
  desecrate: {
    label: 'Desecrate',
    description: 'Strike and lose 15% of Devotion capacity, rounded up, even on a miss.',
  },
  judgment: {
    label: 'Judgment',
    description: 'Above midpoint, spend one step toward center for two extra Strike dice per Devotion spent.',
  },
  domination: {
    label: 'Domination',
    description:
      'Below midpoint, restore one step toward center. Heal Health taken by your Strike, up to Devotion restored.',
  },
  balance: { label: 'Balance', description: 'Spend a turn to reset Devotion to half capacity, rounded up.' },
  smite: {
    label: 'Smite',
    description: 'Roll Resistance + Arcana. Missing Devotion limits direct damage. Gain one Devotion.',
  },
} as const satisfies Record<ClassAction, { label: string; description: string }>;

export const OFFENSIVE_ACTIONS = {
  melee: { label: 'Strike', skill: 'melee' },
  magic: { label: 'Magic', skill: 'magic' },
  ranged: { label: 'Shoot', skill: 'ranged' },
} as const satisfies Record<OffensiveAction, { label: string; skill: keyof CharacterRatings['skills'] }>;

export function resourceName(character: Pick<CharacterData, 'classId'>) {
  return CLASS_DEFINITIONS[character.classId].resource;
}

export function classLabel({ classId, specialization }: CharacterData) {
  return specialization ? PATH_NAMES[specialization] : CLASS_DEFINITIONS[classId].label;
}

export function classActions({
  classId,
  specialization,
}: CharacterData): readonly [ClassAction, ...ClassAction[]] {
  if (specialization === 'scout') return ['prowl', 'wolfForm', ...WOLF_ATTACKS, 'humanForm'];
  if (specialization === 'assassin') return ['shadowstep', 'envenom', 'assassinate'];
  if (specialization === 'archer') return ['takeCover', 'pinningShot', 'piercingShot'];
  if (specialization === 'masterThief') return ['exploit', 'prepare', 'mug'];
  if (specialization === 'cultist') return ['bloodOffering', 'absolution', ...PACTS];
  if (specialization === 'priest') return ['prayer', 'divineLight', ...MIRACLES];
  if (specialization === 'paladin') return ['consecrate', 'desecrate', 'judgment', 'domination'];
  if (specialization === 'hierophant') return ['heal', 'smite', 'balance'];
  if (specialization === 'archmage') return ['nuke', 'study', 'meditation'];
  if (specialization === 'evoker') return ['explosion', 'study'];
  if (specialization === 'necromancer') return ['study', 'raiseDead', 'empower', 'sacrifice'];
  if (specialization === 'abjurer') return ['study', 'discharge'];
  if (specialization === 'spellsword') return ['momentum', 'flame', 'siphon'];
  if (specialization === 'champion') return ['momentum', 'execute', 'rally'];
  if (specialization === 'guardian') return ['momentum', 'interpose', 'reprisal', 'standFirm'];
  if (specialization === 'berserker') return ['momentum', 'bloodlust', 'secondWind', 'rage'];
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
  return scaledPower(damage * (prepared ? 1 : 0.5), concentration);
}
export function explosionPower(damage: number, points: number, concentration: number) {
  return scaledPower(damage / 2 + points, concentration);
}
export function auraDice(points: number, concentration: number, existingDice = 0) {
  return Math.min(Math.max(0, MAX_COMBAT_POOL - existingDice), scaledPower(points, concentration));
}
function scaledPower(base: number, concentration: number) {
  const power = base * concentration;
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
