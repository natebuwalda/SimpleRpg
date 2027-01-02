import { UNDEAD } from '../game/undead';
import { MUG_ITEM_STACKS } from '../game/loot';
import { SLOT_NAMES } from '../game/preparation';
import type { TurnRolls } from '../game/types';
import { healthOutcome, type HealthOutcomeKind } from './health-outcome';
import type { EncounterLogEntry } from '../application/encounter-log';
import { consumableLabel, describeConsumableUse } from './items';
import { readConsumable } from '../game/consumables';
import { AFFIX_LABELS } from '../game/affixes';
import { CLASS_ACTION_DEFINITIONS } from '../game/combat-actions';
import type { PoolRoll } from '../game/dice';
import {
  PETRIFIED,
  FURY_DICE,
  MURK_PENALTY,
  OGRE_ATTACK_BONUS,
  OGRE_DEFENSE_PENALTY,
  SLYMOK_DEFENSE_SWING,
  STITCH_INTERRUPT,
} from '../game/boss-combat';

function diceText(label: string, roll: PoolRoll): string {
  return `<p aria-label="${label}"><strong>${label}</strong><br>Original: ${roll.original.join(', ')}. Bonus: ${roll.bonus.join(', ') || 'none'}. Successes: ${roll.successes}.</p>`;
}
function attackEffects({
  insideMelee,
  attacker,
  resourceGain,
  stacksAdded,
  roll,
  absorbed,
  priestProtection,
}: Extract<TurnRolls[number], { kind: 'attack' }>): string {
  return [
    insideMelee ? 'Inside Iron Maw · Automatic hit, no Defense.' : '',
    roll.extraAttack
      ? `Missile rolled ${roll.extraAttack.successes} ${roll.extraAttack.successes === 1 ? 'success' : 'successes'}.`
      : '',
    resourceGain ? `Gained ${resourceGain} Stamina.` : '',
    stacksAdded ? `Added ${stacksAdded} Exploit stack.` : '',
    attacker === 'enemy' && absorbed && !priestProtection ? `Shield absorbed ${absorbed} damage.` : '',
  ]
    .filter(Boolean)
    .join(' ');
}

type Entries = { [Entry in TurnRolls[number] as Entry['kind']]: Entry };
type TurnVisitor = { [K in keyof Entries]: (entry: Entries[K], context: TurnFormat) => string };

class TurnFormat {
  constructor(
    readonly enemyName: string,
    readonly resource: string,
    readonly format: 'plain' | 'compact' | 'detailed',
  ) {}
  get compact() {
    return this.format === 'compact';
  }
  readonly health = (kind: HealthOutcomeKind, amount: number, text: string) =>
    this.format !== 'plain' && amount > 0 ? healthOutcome(kind, text) : text;

  private forOpponent(name?: string): TurnFormat {
    return name && name !== this.enemyName ? new TurnFormat(name, this.resource, this.format) : this;
  }
  describe<K extends keyof Entries>(entry: Entries[K] & { kind: K }): string {
    return descriptions[entry.kind](entry, this.forOpponent(entry.opponent));
  }
  details<K extends keyof Entries>(entry: Entries[K] & { kind: K }): string {
    const render = rolls[entry.kind];
    return render
      ? render(entry, this.forOpponent(entry.opponent))
      : '<p>' + this.describe<K>(entry) + ' No roll.</p>';
  }
}

function targetName(target: Entries['acidHarm']['target']) {
  return target === 'hero' ? 'You' : target === 'squire' ? 'Squire' : UNDEAD[target].name;
}
function describeSpell(entry: Entries['nuke'], { health, enemyName }: TurnFormat) {
  return `${CLASS_ACTION_DEFINITIONS[entry.kind].label}: ${health('player-damage', entry.damage, `${entry.damage} damage`)}. ${enemyName} blocked ${Math.min(entry.baseDamage, entry.defense.successes)} of ${entry.baseDamage} with Defense.`;
}
function spellRoll(entry: Entries['nuke'], context: TurnFormat) {
  return (
    diceText(context.enemyName + ' defense dice', entry.defense) + '<p>' + context.describe(entry) + '</p>'
  );
}
function heroAttackLabel(opponent: string | undefined, compact: boolean) {
  if (!opponent || opponent === 'Slymok' || (compact && opponent === 'Flesh Golem')) return 'You';
  return 'You → ' + opponent;
}
const descriptions: TurnVisitor = {
  split() {
    return 'Slymok splits! Mok can heal Sly once.';
  },
  slumber() {
    return 'Ancestral Slumber · Intercept the spirits before they heal and empower Cave Bear, or finish the bear.';
  },
  wake() {
    return 'Cave Bear wakes. Maul is next.';
  },
  spiritStep(entry) {
    return entry.remaining
      ? entry.opponent + ' approaches · ' + entry.remaining + ' left.'
      : entry.opponent +
          ' reaches Cave Bear · ' +
          entry.healed +
          ' Health restored. Ancestral Fury +' +
          FURY_DICE +
          ' Maul dice.';
  },
  mendSly() {
    return 'Mok heals Sly for 1 Health.';
  },
  sacrifice({ upkeep, offering, fatal }) {
    return (
      'Pact upkeep ' +
      upkeep +
      (offering ? ' + 1 offering' : '') +
      ' Health.' +
      (fatal ? ' Your debts have been collected.' : '')
    );
  },
  pact({ pact, rank }) {
    return CLASS_ACTION_DEFINITIONS[pact].label + (rank ? ' · rank ' + rank + '.' : ' dismissed.');
  },
  bloodOffering({ currentResources }) {
    return 'Blood Offering · ' + currentResources + ' Devotion.';
  },
  absolution({ healing }) {
    return 'Absolution broke all Pacts, restored ' + healing + ' Health and filled Devotion.';
  },
  hunger({ healing }) {
    return 'Hunger stole ' + healing + ' Health.';
  },
  torment({ damage }, { health }) {
    return 'Torment dealt ' + health('player-damage', damage, damage + ' damage') + '.';
  },
  pinned(_entry, { enemyName }) {
    return enemyName + ' was pinned and skipped its action.';
  },
  archerShot(entry) {
    const effect =
      entry.shot === 'piercingShot'
        ? 'Piercing Shot bypassed Defense.'
        : entry.pinned
          ? 'Pinning Shot pinned the enemy.'
          : 'Pinning Shot dealt no Health damage. No pin.';
    return effect + ' Spent 2 Opportunity. ' + entry.currentResources + ' remaining.';
  },
  prowl(entry) {
    return (
      'Prowl: Converted ' +
      entry.stacks +
      ' stacks, gained ' +
      entry.resourceGain +
      ' Opportunity and entered Stealth.'
    );
  },
  wolfAttack(entry) {
    const effect =
      entry.attack === 'bite' || !entry.success
        ? ''
        : entry.attack === 'pounce'
          ? ' Enemy initiative −1 next round.'
          : ' Applied Harm.';
    const bonus = entry.extraDice ? ' +' + entry.extraDice + ' attack dice.' : '';
    return (
      CLASS_ACTION_DEFINITIONS[entry.attack].label +
      ' spent 1 ' +
      (entry.fromStack ? 'Exploit stack.' : 'Opportunity.') +
      bonus +
      effect +
      (entry.reverted ? ' Returned to Human Form.' : '')
    );
  },
  shadowstep(entry) {
    return (
      'Shadowstep: Converted ' +
      entry.stacks +
      ' stacks, gained ' +
      entry.resourceGain +
      ' Opportunity and entered Stealth.'
    );
  },
  envenom({ tier, applied }) {
    return (
      'Envenom spent 1 Opportunity. ' +
      (applied ? 'Applied tier ' + tier + ' Poison for four enemy turns.' : 'Missed.')
    );
  },
  poison({ damage, remaining }) {
    return (
      'Poison dealt ' +
      damage +
      ' damage. ' +
      remaining +
      (remaining === 1 ? ' tick remaining.' : ' ticks remaining.')
    );
  },
  swarm({ attacks, damage, poisons, created, consumed }) {
    const parts = [];
    if (attacks.length)
      parts.push(attacks.length + (attacks.length === 1 ? ' attack, ' : ' attacks, ') + damage + ' damage.');
    if (poisons) parts.push('Added ' + poisons + ' Poison.');
    if (created) parts.push(created === 'envenomed' ? 'Added an envenomed blade.' : 'Added a blade.');
    if (consumed) parts.push('Swarm consumed.');
    return 'Blade Swarm · ' + parts.join(' ');
  },
  assassinate(entry) {
    return (
      'Assassinate: Spent ' +
      entry.cost +
      ' Opportunity. ' +
      entry.currentResources +
      ' remaining.' +
      (entry.stealthed ? ' Kept Stealth.' : ' Left Stealth.')
    );
  },
  takeCover(entry) {
    return (
      'Take Cover: Converted ' +
      entry.stacks +
      ' stacks, gained ' +
      entry.resourceGain +
      ' Opportunity and entered Stealth.'
    );
  },
  mug(entry) {
    return (
      'Mug: Converted ' +
      entry.stacks +
      ' stacks and gained ' +
      entry.resourceGain +
      ' Opportunity. ' +
      (entry.earned
        ? entry.stacks >= MUG_ITEM_STACKS
          ? 'Bonus gold and a consumable on victory.'
          : 'Bonus gold on victory.'
        : 'No damage, no bonus.')
    );
  },
  exploit(entry, { health }) {
    return `Exploit: ${health('player-damage', entry.damage, `${entry.damage} direct damage`)}. Converted ${entry.stacks} stacks and gained ${entry.resourceGain} Opportunity. ${entry.currentResources} remaining.`;
  },
  momentum(entry, { compact }) {
    if (compact) return 'Momentum: 1 stack gained.';
    return `Momentum: 1 stack gained (${entry.stacks} total). Spent ${entry.cost} Stamina. ${entry.currentResources} remaining.`;
  },
  empower({ type, count, cost }) {
    return (
      'Empower · ' +
      UNDEAD[type].name +
      ' ×' +
      count +
      ' · +50% dice for two attacks each. Spent ' +
      cost +
      ' Mana.'
    );
  },
  servantSacrifice({ type, mana, focus }) {
    return (
      'Sacrificed one ' +
      UNDEAD[type].name +
      ' · +' +
      mana +
      ' Mana · +' +
      Math.round(focus * 100) +
      '% Concentration.'
    );
  },
  lostGroup({ type }) {
    return UNDEAD[type].name + ' group fell before your command. No Mana spent.';
  },
  cower() {
    return 'Squire · Cower · “I’m guarding your back!” Hides behind you instead of attacking. 25% chance to be targeted next.';
  },
  squireAttack({ roll, damage, bravery }) {
    return (
      (bravery
        ? 'Squire · Bravery · “I’ve got this!” Charges with double dice. 75% chance to be targeted next. '
        : 'Squire · ') +
      roll.attack.successes +
      ' vs ' +
      roll.defense.successes +
      ' · ' +
      damage +
      ' damage.'
    );
  },
  squireHit({ roll, damage, fallen }) {
    return (
      'Enemy → Squire · ' +
      roll.attack.successes +
      ' vs ' +
      roll.defense.successes +
      ' · ' +
      damage +
      ' damage.' +
      (fallen ? ' Squire incapacitated. Wounded Distraction halves your Defense dice.' : '')
    );
  },
  squireHeal({ amount }) {
    return 'Squire restored ' + amount + ' Health to you.';
  },
  intercept() {
    return 'Interpose · Took the attack for your Squire.';
  },
  reprisal({ stacks }) {
    return 'Reprisal · Spent ' + stacks + ' Momentum.';
  },
  squireRevived({ hp }) {
    return 'Stand Firm · Spent 3 Momentum. Squire revived at ' + hp + ' Health. Wounded Distraction ended.';
  },
  standFirm({ hero, squire }) {
    return (
      'Stand Firm · Spent one Momentum. You recovered ' +
      hero +
      ' Health and your Squire recovered ' +
      squire +
      '.'
    );
  },
  raiseDead({ type, count, hp }) {
    return count
      ? 'Raise Dead · ' + UNDEAD[type].name + ' ×' + count + ' at ' + hp + ' Health each.'
      : 'Raise Dead failed at zero Concentration.';
  },
  hostHit({ type, damage, fallen, roll }) {
    return (
      'Enemy → ' +
      UNDEAD[type].name +
      ' · ' +
      roll.attack.successes +
      ' vs ' +
      roll.defense.successes +
      ' · ' +
      damage +
      ' damage' +
      (fallen ? ' · ' + fallen + ' destroyed' : '') +
      '.'
    );
  },
  servant({ type, move, damage, effect, roll, empowered }) {
    const label = UNDEAD[type].name + ' · ' + move + (empowered ? ' · Empower +' + empowered + 'd10' : '');
    if (move === 'Interpose') return label + ' protects the Necromancer.';
    if (move === 'Haunt') return label + ' · −' + effect + ' attack dice next attack.';
    const detail = effect
      ? ({
          Vomit: ' · +1 Poison',
          'Chill Touch': ' · +' + effect + ' Health',
          'Pinning Shot': ' · −2 initiative',
        }[move] ?? '')
      : '';
    return (
      label +
      ' · ' +
      roll?.attack.successes +
      ' vs ' +
      roll?.defense.successes +
      ' · ' +
      damage +
      ' damage' +
      detail +
      '.'
    );
  },
  casting: ({ spell, currentResources }) =>
    'Casting ' +
    CLASS_ACTION_DEFINITIONS[spell].label +
    ' · Spent 1 Mana. ' +
    currentResources +
    ' remaining. Resolves next turn.',
  nuke: describeSpell,
  explosion: describeSpell,
  arcaneBomb(entry) {
    return 'Arcane Bomb: +' + entry.added + ' stacks (' + entry.total + ' total).';
  },
  discharge(entry, { health }) {
    const result =
      entry.slot === 'celerity'
        ? 'First next round'
        : health('player-damage', entry.damage, entry.damage + ' damage') +
          ' from ' +
          (entry.attack?.successes ?? entry.power) +
          ' before Defense';
    return 'Discharged ' + SLOT_NAMES[entry.slot] + ': ' + result + '. Spent ' + entry.spent + ' Mana.';
  },
  presence({ effect, roll }) {
    return effect === 'Inspiration'
      ? 'Inspiration: +' + roll.successes + ' attack and Defense dice.'
      : 'Fear: −' + roll.successes + ' enemy attack and Defense dice (minimum zero).';
  },
  paladinStrike({ command, currentResources, healing }, { health }) {
    return (
      CLASS_ACTION_DEFINITIONS[command].label +
      ': ' +
      currentResources +
      ' Devotion.' +
      (command === 'domination'
        ? ' ' + health('player-healing', healing, 'Healed ' + healing + ' Health.')
        : '')
    );
  },
  priest(entry, { health, enemyName }) {
    const label = CLASS_ACTION_DEFINITIONS[entry.command].label;
    const effect = entry.defense
      ? health('player-damage', entry.damage, entry.damage + ' damage') +
        ' (' +
        entry.power +
        ' before ' +
        enemyName +
        ' Defense)'
      : entry.command === 'restoration' || entry.command === 'prayer'
        ? health('player-healing', entry.healing, 'Healed ' + entry.healing + ' Health')
        : 'Active';
    return label + ': ' + effect + '. ' + entry.currentResources + ' Devotion.';
  },
  sanctuary(entry) {
    return 'Sanctuary blocked ' + entry.blocked + ' damage.';
  },
  miracleTriggered({ command }) {
    return command === 'deliverance'
      ? 'Deliverance blocked the attack.'
      : 'Divine Intervention saved you at 1 Health.';
  },
  balance(entry) {
    return 'Balance: Devotion reset to ' + entry.currentResources + '.';
  },
  meditation(entry) {
    return `Meditation: Restored ${entry.amount} Mana. ${entry.currentResources} available.`;
  },
  aura(entry, { health }) {
    if (entry.slot === 'enfeeblement') return `Enfeeblement: −${entry.amount} attack dice.`;
    if (entry.slot === 'celerity') return 'Celerity: +' + entry.amount + ' initiative successes next round.';
    return 'Immolation: ' + health('player-damage', entry.amount, entry.amount + ' damage') + '.';
  },
  monsterGuarded(entry, { enemyName }) {
    return `${enemyName} used Guarded to absorb ${entry.absorbed} damage.`;
  },
  monsterRegenerating(entry, { health, enemyName }) {
    return `${enemyName} regenerated ${health('monster-healing', entry.healed, `${entry.healed} Health`)}. ${entry.remaining} ${entry.remaining === 1 ? 'heal' : 'heals'} left.`;
  },
  monsterFrenzied(entry, { enemyName }) {
    return `${enemyName} became Frenzied and gained ${entry.bonus} attack dice.`;
  },
  bossWindUp(_entry, { enemyName }) {
    return `${enemyName} paws the ground. Charge is next.`;
  },
  bossGore(entry) {
    return 'Gore · The boar sweeps its tusks through ' + (entry.rear ? 'both rows.' : 'the exposed target.');
  },
  knightInterpose() {
    return 'Interpose · Death Knight takes the attack for the Necromancer.';
  },
  airborne(entry) {
    return (
      targetName(entry.target) +
      ' · Airborne! ' +
      (entry.automatic ? 'Charge guaranteed the launch. ' : '') +
      'Lose the next action.'
    );
  },
  landing(entry) {
    return (
      targetName(entry.target) +
      ' · Landed for ' +
      entry.damage +
      ' damage. Action lost.' +
      (entry.fallen
        ? entry.target === 'squire'
          ? ' Squire incapacitated.'
          : ' Death Knight destroyed.'
        : '')
    );
  },
  bossCharge(entry, { enemyName }) {
    return `${enemyName} Charges with +${entry.bonus} attack dice.`;
  },
  corrosion(entry) {
    return (
      targetName(entry.target) +
      ' · −' +
      entry.lost +
      ' Defense for this fight.' +
      (entry.harm ? ' Harm ' + entry.harm + ' for two turns.' : '')
    );
  },
  acidHarm(entry) {
    const fallen = entry.fallen
      ? entry.target === 'squire'
        ? ' Squire incapacitated.'
        : ' ' + entry.fallen + ' destroyed.'
      : '';
    return (
      targetName(entry.target) +
      ' · Harm dealt ' +
      entry.damage +
      ' damage. ' +
      entry.remaining +
      (entry.remaining === 1 ? ' tick left.' : ' ticks left.') +
      fallen
    );
  },
  bossAcidBreath() {
    return 'Acid Breath hits both rows. Each target defends separately.';
  },
  bossMurk(_entry, { enemyName }) {
    return `${enemyName} creates fog. Your next basic attack loses ${MURK_PENALTY} dice.`;
  },
  bossFogCleared() {
    return 'Murk cleared.';
  },
  bossParry(_entry, { enemyName }) {
    return `${enemyName} takes a Parry stance.`;
  },
  bossCounter(_entry, { enemyName }) {
    return `${enemyName} counters your basic attack.`;
  },
  bossMaul({ bonus }, { enemyName }) {
    return `${enemyName} uses Maul with +${bonus} attack dice.`;
  },
  bossRecover(_entry, { enemyName }) {
    return `${enemyName} recovers and skips its attack.`;
  },
  venomSpray() {
    return 'Venom Spray · All allies defend separately.';
  },
  burrow() {
    return 'Toxic Scorpion burrows out of reach.';
  },
  emerge() {
    return 'Toxic Scorpion emerges beneath you.';
  },
  wait() {
    return 'You wait for the Scorpion to emerge.';
  },
  impale({ roll, tier, consumed, damage, absorbed, deferred }, { health }) {
    const save = 'Impale · ' + roll.successes + ' vs ' + tier + ' · ';
    if (roll.successes >= tier) return save + 'Dodged!';
    return (
      save +
      health('monster-damage', damage, damage + (deferred ? ' Debt' : ' damage')) +
      '. Consumed ' +
      consumed +
      ' Venom.' +
      (absorbed ? ' Absorbed ' + absorbed + '.' : '')
    );
  },
  bossVenomApplied({ target, stacks }) {
    return targetName(target) + ' · Venom ×' + stacks + ' for three turns.';
  },
  bossVenomTick(entry, { health }) {
    const fallen = entry.fallen
      ? entry.target === 'squire'
        ? ' Squire incapacitated.'
        : ' ' + entry.fallen + ' destroyed.'
      : '';
    return (
      targetName(entry.target) +
      ' · Venom · ' +
      health('monster-damage', entry.damage, entry.damage + ' damage') +
      '. ' +
      entry.remaining +
      ' ticks left.' +
      (entry.absorbed && !entry.priestProtection ? ' Shield absorbed ' + entry.absorbed + '.' : '') +
      (entry.resourceGain ? ' Gained 1 Stamina.' : '') +
      fallen
    );
  },
  bossGazeWarning(_entry, { enemyName }) {
    return `${enemyName} fixes its gaze on you. Petrifying Gaze is next.`;
  },
  bossGaze({ roll, tier, added, stacks }) {
    const result =
      stacks === PETRIFIED
        ? 'Turned to stone!'
        : added
          ? '+' + added + ' Petrification · −' + stacks * 20 + '% Attack, Defense and Initiative.'
          : 'Resisted.';
    return (
      'Petrifying Gaze · Resistance + Willpower ' +
      roll.successes +
      ' / ' +
      tier +
      ' · ' +
      result +
      ' (' +
      stacks +
      '/5)'
    );
  },
  avertEyes({ removed, stacks }) {
    return (
      'Avert Eyes · Gaze avoided.' +
      (removed ? ' Removed one stack of Petrification (' + stacks + '/5).' : '')
    );
  },
  detach(_entry, { compact }) {
    if (compact) return 'Left Arm detached.';
    return 'Dismemberment · Left Arm detaches and attacks independently.';
  },
  fallApart() {
    return 'Falling Apart · The Golem sheds its remaining arms and starts headbutting.';
  },
  reattach() {
    return 'Stitch Flesh reattaches the Left Arm for extra healing.';
  },
  headbutt() {
    return 'Headbutt · The armless Golem lunges at you.';
  },
  bossStitchPrep(_entry, { enemyName, compact }) {
    if (compact) return 'Stitch Flesh · Deal ' + STITCH_INTERRUPT + ' to torso to interrupt.';
    return `${enemyName} prepares Stitch Flesh. Deal ${STITCH_INTERRUPT} Health damage to interrupt it.`;
  },
  bossStitchHeal(entry, { health, format }) {
    return format !== 'plain'
      ? `Stitch Flesh: ${health('monster-healing', entry.healed, `${entry.healed} Health restored`)}.`
      : `Stitch Flesh restores ${entry.healed} Health.`;
  },
  bossStitchInterrupted() {
    return 'Stitch Flesh interrupted. The Flesh Golem attacks instead.';
  },
  mawExposed() {
    return 'Stealth ends. The Ogre knows exactly where you are.';
  },
  openWide() {
    return 'Open Wide · The Ogre Hulk opens its jaws. Iron Maw is next.';
  },
  pickpocket({ roll, tier, item }) {
    return (
      'Pickpocket · Cunning + Detection ' +
      roll.successes +
      ' / ' +
      tier +
      '. ' +
      (item
        ? 'Bandit Lord stole ' + consumableLabel(item) + '. Defeat him before he uses it to get it back.'
        : roll.successes >= tier
          ? 'Theft prevented.'
          : 'Nothing to steal.')
    );
  },
  banditUse({ item, amount }) {
    const potion = readConsumable(item)!;
    const effect =
      potion.kind === 'health-potion'
        ? amount + ' Health restored'
        : potion.kind === 'resource-potion'
          ? 'Two attacks'
          : '+' +
            amount +
            ' ' +
            { prowess: 'Attack dice', resistance: 'Defense dice', cunning: 'initiative successes' }[
              potion.attribute
            ] +
            ' for this fight';
    return 'Bandit Lord used ' + consumableLabel(item) + ' · ' + effect + '.';
  },
  banditRecovery({ item }) {
    return 'Recovered ' + consumableLabel(item) + '.';
  },
  guardsFlee() {
    return 'The surviving guards flee.';
  },
  ironMaw(entry) {
    return (
      'Iron Maw · Prowess + Speed ' +
      entry.roll.successes +
      '/' +
      entry.tier +
      ' · ' +
      (entry.resisted
        ? 'You escape its grasp!'
        : 'Swallowed! Deal ' + entry.tier * 2 + ' damage from inside to escape.')
    );
  },
  digest(entry) {
    return (
      'Digestion · ' +
      (entry.amount - entry.absorbed) +
      (entry.deferred ? ' Debt' : ' damage') +
      (entry.absorbed ? ' · ' + entry.absorbed + ' absorbed' : '') +
      '.'
    );
  },
  regurgitate() {
    return 'The Ogre Hulk spits you out!';
  },
  insideVictory() {
    return 'You slew the Ogre Hulk from within. You are going to need a bath.';
  },
  bossBreakChains() {
    return `Break Chains: +${OGRE_ATTACK_BONUS} attack and −${OGRE_DEFENSE_PENALTY} Defense dice for the encounter.`;
  },
  bossPuffUp() {
    return `Slymok puffs up. +${SLYMOK_DEFENSE_SWING} Defense dice for your next action.`;
  },
  bossDeflate() {
    return `Slymok deflates. −${SLYMOK_DEFENSE_SWING} Defense dice for your next action.`;
  },
  bossSlymokDefenseExpired() {
    return 'Slymok returns to normal Defense.';
  },
  execute() {
    return 'Execute: Target defeated.';
  },
  rally(entry) {
    return `Rally: Restored ${entry.amount} Health. Spent all Momentum.`;
  },
  rageDebt({ added, total }) {
    return 'Deferred ' + added + ' damage. Debt ' + total + '.';
  },
  rageEnd({ debt }) {
    return 'Rage ended. Paid ' + debt + ' Health in Damage Debt.';
  },
  bloodFeast({ amount }) {
    return 'Blood Feast consumed Harm. Recovered ' + amount + '.';
  },
  rageAttack({ command, gained }) {
    return (
      (command === 'rampage'
        ? 'Rampage spent all Momentum.'
        : command === 'frenzy'
          ? 'Frenzy.'
          : 'Reckless Blow spent 1 Stamina.') + (gained ? ' +1 Momentum.' : '')
    );
  },
  secondWind(entry) {
    return `Second Wind: Restored ${entry.amount} Health. Spent all Momentum.`;
  },
  bloodlust(entry) {
    const outcome = entry.tier ? `Harm tier ${entry.tier}. +1 Momentum.` : 'Miss.';
    return `Bloodlust: ${outcome} Spent ${entry.cost} Stamina.`;
  },
  spellStrike({ enchantment, amount }) {
    const effect =
      enchantment === 'siphon'
        ? 'Siphon restored ' + amount + ' Health.'
        : amount
          ? 'Flame applied tier ' + amount + ' Harm.'
          : 'Flame missed.';
    return effect + ' Spent 1 Momentum.';
  },
  momentumLost(entry) {
    return `Lost ${entry.stacks} Momentum.`;
  },
  openingPrepare(entry) {
    return `Opening Prepare: ${entry.successes} initiative successes for round one. Stealth active. Spent 1 Opportunity. ${entry.currentResources} remaining.`;
  },
  prepare(entry) {
    return `Prepare: ${entry.successes} initiative successes next round. Stealth active. Spent 1 Opportunity. ${entry.currentResources} remaining.`;
  },
  stealth(entry, { enemyName }) {
    const outcome = entry.detected ? `${enemyName} detects you and acts.` : `${enemyName} skips its action.`;
    return `Stealth: ${entry.cunning.successes} vs ${entry.detection.successes}. ${outcome}`;
  },
  study(entry) {
    if (!entry.released && !entry.reservedResources)
      return 'Study · Dismissed suppressed ' + SLOT_NAMES[entry.slot] + '. No Mana reserved.';
    const count = entry.released || entry.reservedResources;

    const change = entry.released ? `Released ${count} Mana from` : `Reserved ${count} Mana for`;
    return `Study: ${change} ${SLOT_NAMES[entry.slot]}. ${entry.currentResources} available.`;
  },
  heal(entry, { health }) {
    return `Heal: ${health('player-healing', entry.amount, `${entry.amount} Health restored`)}. Spent 1 Devotion. ${entry.currentResources} remaining.`;
  },
  smite(entry, { health }) {
    return `Smite: ${health('player-damage', entry.amount, `${entry.amount} direct damage`)}. Gained 1 Devotion. ${entry.currentResources} remaining.`;
  },
  affixCast(entry, { enemyName, resource }) {
    if (entry.affix === 'bind')
      return `Bind: Spent ${entry.cost} to reduce ${enemyName}'s initiative successes next round.`;
    const spent = entry.cost ? ` Spent ${entry.cost} ${resource}.` : '';
    return `${AFFIX_LABELS[entry.affix]}: Active for ${entry.duration} ${entry.duration === 1 ? 'turn' : 'turns'}.${spent}`;
  },
  affixTick(entry, { health, enemyName, resource }) {
    const effect =
      entry.affix === 'aid'
        ? health('player-healing', entry.amount, `${entry.amount} Health restored`)
        : entry.affix === 'harm'
          ? `${health('player-damage', entry.amount, `${entry.amount} direct damage`)} to ${enemyName}`
          : `${entry.amount} ${resource} gained`;
    return `${AFFIX_LABELS[entry.affix]}: ${effect}.${entry.remaining ? '' : ' Effect expired.'}`;
  },
  bindExpired() {
    return 'Bind expired.';
  },
  itemUsed(entry, { health, format, resource }) {
    return format !== 'plain' && readConsumable(entry.item)?.kind === 'health-potion'
      ? `${consumableLabel(entry.item)}: ${health('player-healing', entry.amount, `${entry.amount} Health restored`)}.`
      : describeConsumableUse(entry.item, entry.amount, resource);
  },
  attack(entry, { health, compact, enemyName }) {
    const { attacker, roll, absorbed = 0 } = entry;
    const effects = attackEffects(entry);
    const name = attacker === 'hero' ? heroAttackLabel(entry.opponent, compact) : enemyName;
    const damage = roll.damage - absorbed;
    const applied = health(
      attacker === 'hero' ? 'player-damage' : 'monster-damage',
      damage,
      compact && !damage ? 'no damage' : `${damage} damage`,
    );
    const successes = roll.attack.successes + (roll.extraAttack?.successes ?? 0);
    const outcome = compact ? applied : `${successes} vs ${roll.defense.successes} → ${applied}`;
    const { defense } = roll;
    if (!compact) return `${name}: ${outcome}.${effects ? ' ' + effects : ''}`;
    const attackText = `${successes} attack ${successes === 1 ? 'success' : 'successes'}`;
    const defenseText = `${defense.successes} defense ${defense.successes === 1 ? 'success' : 'successes'}`;
    return `<span class="turn-attacker">${name}:</span> <span class="turn-damage">${outcome}.</span> <span class="turn-rolls"><span>${attackText}</span> <span class="turn-versus">vs</span> <span>${defenseText}</span><span class="turn-roll-period">.</span></span>${effects ? ` <span class="turn-effects">${effects}</span>` : ''}`;
  },
};

// Entries without a dedicated dice rendering use their description and the no-roll label.
const rolls: Partial<TurnVisitor> = {
  pickpocket(entry, context) {
    return diceText('Cunning + Detection', entry.roll) + '<p>' + context.describe(entry) + '</p>';
  },
  impale(entry, context) {
    return diceText('Cunning + Evasion', entry.roll) + '<p>' + context.describe(entry) + '</p>';
  },
  bossGaze(entry, context) {
    return diceText('Resistance + Willpower', entry.roll) + '<p>' + context.describe(entry) + '</p>';
  },
  ironMaw(entry, context) {
    return diceText('Prowess + Speed', entry.roll) + '<p>' + context.describe(entry) + '</p>';
  },
  squireAttack({ roll, bravery }) {
    return diceText(bravery ? 'Squire · Bravery' : 'Squire', roll.attack) + diceText('Defense', roll.defense);
  },
  squireHit({ roll }) {
    return diceText('Enemy', roll.attack) + diceText('Squire Defense', roll.defense);
  },
  hostHit({ roll, type }) {
    return diceText('Enemy', roll.attack) + diceText(UNDEAD[type].name + ' Defense', roll.defense);
  },
  servant({ type, roll, move }) {
    return roll
      ? diceText(UNDEAD[type].name + ' · ' + move, roll.attack) + diceText('Defense', roll.defense)
      : move;
  },
  swarm(entry, context) {
    return (
      '<p>' +
      context.describe(entry) +
      '</p>' +
      entry.attacks
        .map((r, i) => diceText('Blade ' + (i + 1), r.attack) + diceText('Defense', r.defense))
        .join('')
    );
  },
  poison(entry) {
    return diceText('Poison', entry.roll);
  },
  torment(entry, context) {
    return (
      diceText('Torment dice', entry.roll.attack) +
      diceText(context.enemyName + ' defense dice', entry.roll.defense) +
      '<p>' +
      context.describe(entry) +
      '</p>'
    );
  },
  priest(entry, context) {
    return (
      (entry.defense ? diceText(context.enemyName + ' defense dice', entry.defense) : '') +
      '<p>' +
      context.describe(entry) +
      '</p>'
    );
  },
  sanctuary(entry, context) {
    return diceText('Sanctuary', entry.roll) + '<p>' + context.describe(entry) + '</p>';
  },
  presence(entry, context) {
    return diceText(entry.effect, entry.roll) + '<p>' + context.describe(entry) + '</p>';
  },
  paladinStrike(entry, context) {
    return '<p>' + context.describe(entry) + '</p>';
  },
  bloodlust(entry, context) {
    return '<p>' + context.describe(entry) + '</p>';
  },
  momentum(entry, context) {
    return '<p>' + context.describe(entry) + '</p>';
  },
  nuke: spellRoll,
  explosion: spellRoll,
  aura(entry, context) {
    return diceText(SLOT_NAMES[entry.slot] + ' dice', entry.roll) + '<p>' + context.describe(entry) + '</p>';
  },
  discharge(entry, context) {
    return (
      (entry.attack ? diceText('Immolation dice', entry.attack) : '') +
      (entry.defense ? diceText(context.enemyName + ' defense dice', entry.defense) : '') +
      '<p>' +
      context.describe(entry) +
      '</p>'
    );
  },
  stealth(entry, context) {
    return (
      diceText('Your Stealth dice', entry.cunning) +
      diceText(context.enemyName + ' detection dice', entry.detection) +
      '<p>' +
      context.describe(entry) +
      '</p>'
    );
  },
  heal: clericRoll,
  smite: clericRoll,
  attack(entry, { enemyName }) {
    const hero = entry.attacker === 'hero';
    const effects = attackEffects(entry);
    return (
      diceText(hero ? 'Your attack dice' : `${enemyName} attack dice`, entry.roll.attack) +
      (entry.roll.extraAttack ? diceText('Missile dice', entry.roll.extraAttack) : '') +
      diceText(hero ? `${enemyName} defense dice` : 'Your defense dice', entry.roll.defense) +
      (effects ? `<p>${effects}</p>` : '')
    );
  },
};
function clericRoll(entry: Entries['heal'] | Entries['smite'], context: TurnFormat) {
  return (
    diceText(CLASS_ACTION_DEFINITIONS[entry.kind].label + ' dice', entry.roll) +
    '<p>' +
    context.describe(entry) +
    '</p>'
  );
}
export function rollDetails(turn: TurnRolls | null | undefined, enemyName: string, resource: string): string {
  if (!turn) return '';
  const format = new TurnFormat(enemyName, resource, 'detailed');
  const exchanges = turn.map((entry) => format.details(entry)).join('');
  const noCounterattack = turn.length === 1 && turn[0]?.kind === 'attack' && turn[0].attacker === 'hero';
  return `<details class="game-details combat-inspection" name="combat-inspection" data-roll-details><summary>Roll details</summary><div class="detail-content" tabindex="0">
    <h2>Turn result</h2><p aria-label="Full turn result">${formattedTurnSummary(turn, enemyName, resource)}</p>${exchanges}${noCounterattack ? '<p>No counterattack.</p>' : ''}
    <p>8–10 succeeds. Normally only original tens add a bonus die. Champion attack and Defense tens add two dice, even on bonus rolls. Ties favor the defender.</p>${turn.some((entry) => entry.kind === 'stealth') ? `<p>${enemyName} detects Stealth on a tie.</p>` : ''}</div></details>`;
}
export function turnSummary(turn: TurnRolls, enemyName: string, resource: string): string {
  const format = new TurnFormat(enemyName, resource, 'plain');
  return turn.map((entry) => format.describe(entry)).join(' ');
}

function formattedTurnSummary(turn: TurnRolls, enemyName: string, resource: string): string {
  const format = new TurnFormat(enemyName, resource, 'detailed');
  return turn.map((entry) => format.describe(entry)).join('<br>');
}

export function turnResult(turn: TurnRolls, enemyName: string, resource: string): string {
  if (!turn.length) return '';
  const format = new TurnFormat(enemyName, resource, 'compact');
  return `<ol class="description combat-result turn-result" role="list" aria-label="Last turn">${turn
    .map((entry) => `<li>${format.describe(entry)}</li>`)
    .join('')}</ol>`;
}

export function combatHistory(
  history: readonly EncounterLogEntry[],
  enemyName: string,
  open: boolean,
  resource: string,
): string {
  return `<details class="game-details combat-inspection" name="combat-inspection" data-combat-log ${open ? 'open' : ''}><summary>Combat log</summary><div class="detail-content" tabindex="0">${
    history.length
      ? history
          .map(
            (entry) =>
              `<section><h2>${entry.kind === 'prelude' ? 'Before round one' : `Round ${entry.round}${entry.pending ? ' · in progress' : ''}`}</h2><p>${formattedTurnSummary(entry.rolls, enemyName, resource)}</p></section>`,
          )
          .join('')
      : '<p>Resolved turns will appear here.</p>'
  }</div></details>`;
}
