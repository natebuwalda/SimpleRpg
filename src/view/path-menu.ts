import type { CharacterData } from '../game/character';
import { CLASS_DEFINITIONS } from '../game/combat-actions';
import { PATH_NAMES, pathsFor, type ClassPath } from '../game/specialization';
import type { Submenu } from './submenu';

const descriptions: Record<ClassPath, { detail: string; preview: string }> = {
  scout: {
    detail:
      'Wild Senses adds 2 dice to Navigation and Detection. Beat enemy initiative with Cunning + Detection to start with one Exploit stack.',
    preview:
      'Prowl to bank stacks and enter Stealth. Transform freely with a Melee weapon. Wolf attacks spend stacks first, then Opportunity.',
  },
  assassin: {
    detail:
      'Ambush grants Stealth when you act first. With a Melee weapon, Shadowstep converts stacks into Opportunity and restores Stealth.',
    preview:
      'Attack from Stealth to leave shadow blades. Envenom creates poisonous blades. Assassinate consumes the swarm for a burst.',
  },
  archer: {
    detail: 'Requires a Ranged weapon. Replace Prepare and Exploit with Take Cover and two special shots.',
    preview:
      'Shoot to build stacks. Take Cover converts them to Opportunity and grants Stealth, even when acting second.',
  },
  masterThief: {
    detail: 'Keep Prepare and Exploit. Mug converts stacks and makes a weapon attack.',
    preview:
      'Act first. Damage earns stacks × wave tier in gold, plus a consumable at 3+ stacks. Paid once on victory.',
  },
  spellsword: {
    detail:
      'Trade Execute and passive Momentum dice for melee enchantments. Carry Momentum between victories.',
    preview:
      'Strike builds Stamina. Your first Momentum stack is free. Flame burns enemies and Siphon restores Health.',
  },
  champion: {
    detail:
      'Keep Execute and balanced Momentum. Every 10 on attack or Defense rolls two more dice, even on bonus rolls.',
    preview: 'Rally spends all Momentum to restore 5% of max Health per stack.',
  },
  guardian: {
    detail:
      'Fight alongside a Squire. Each Momentum stack grants two Defense dice. Interpose spends one Momentum to protect your Squire without taking a turn.',
    preview:
      'Trade Execute for Reprisal and Stand Firm. Spend Momentum on a heavy melee attack or heal both of you. A fallen Squire halves Defense until revived for three Momentum.',
  },
  berserker: {
    detail:
      'Trade Execute for Rage, Bloodlust and Second Wind. Each stack adds two Strike dice and no Defense.',
    preview:
      'Bloodlust spends all Stamina to inflict Harm on any attack success, even if blocked. Second Wind trades all stacks for 10% Health each. Interruptions halve stacks outside Rage. Rage defers damage until Rampage or one final recovery turn after victory.',
  },
  paladin: {
    detail:
      'Trade Heal and Smite for four melee strikes. Arcana strengthens Inspiration above half Devotion and Fear below it.',
    preview:
      'Consecrate raises Devotion and Desecrate lowers it. Move back toward center with Judgment for damage or Domination for healing.',
  },
  cultist: {
    detail:
      'Trade Heal and Smite for Pacts paid in Health. Low Devotion and Arcana strengthen them. Willpower adds ranks.',
    preview:
      'Pact upkeep can kill you. Absolution breaks all Pacts before payment and restores Health and Devotion.',
  },
  priest: {
    detail:
      'Trade Heal and Smite for Prayer, Divine Light and Miracles. High Devotion powers Sanctuary and your spells.',
    preview: 'Pray to recover Devotion and Health. Spend Devotion on healing, protection or Divine Wrath.',
  },
  hierophant: {
    detail:
      'Keep Smite and Heal. Equilibrium adds up to 25% more dice to both spells and Defense near half Devotion.',
    preview: 'Balance takes one turn to return Devotion to half capacity, rounded up.',
  },
  necromancer: {
    detail: 'Command up to four different undead groups. Keep Rest and trade Nuke for Raise Dead.',
    preview:
      'Study reserves Mana per servant. Raise Dead fills a group. Survivors and vacancies carry between fights. Concentration powers the army.',
  },
  archmage: {
    detail: 'Keep Nuke and all four preparations. Meditate to replenish spent Mana.',
    preview:
      'Meditation restores 25% of capacity, rounded up. Reservations stay active. Rest restores Concentration.',
  },
  evoker: {
    detail: 'Trade Nuke for Explosion. Study only Explosion and Rest.',
    preview: 'Start at half power. Each point in Explosion adds 1 damage. Leave one Mana to cast.',
  },
  abjurer: {
    detail: 'Keep Rest and trade Shield, Missile and Nuke for four auras.',
    preview:
      'Weaken attacks, burn enemies or gain initiative. Charge Arcane Bomb by taking hits, then Discharge Retribution.',
  },
};
export function pathMenu(
  { classId, specialization }: CharacterData,
  onConfirm: (path: ClassPath) => void,
): Submenu<ClassPath> {
  return {
    title: CLASS_DEFINITIONS[classId].label + ' path',
    summary: 'Playtest',
    hint: 'Cancel to decide later. Switch here between fights.',
    choices: pathsFor(classId).map((value) => ({
      value,
      label: PATH_NAMES[value],
      status: specialization === value ? 'Current' : undefined,
      detail: descriptions[value].detail,
      confirm: 'Choose ' + PATH_NAMES[value],
      preview: () => ({
        text: descriptions[value].preview,
        reason: specialization === value ? 'You already follow this path.' : null,
      }),
    })),
    onConfirm,
  };
}
