import { golemRound, stitchAmount } from './golem';
import { applyVenom, tickVenom, type VenomTarget } from './scorpion';
import { pickpocket, usePlunder } from './bandits';
import { corrodedDefense, corrode, tickAcid, type AcidTarget, type Corrodible } from './acid';
import {
  approachBear,
  isSleeping,
  slumberRound,
  enemyTurns,
  checkFocus,
  opponents,
  targetAction,
  splitSlymok,
  mendSly,
} from './opponents';
import { commandHost, isHostCommand } from './undead-commands';
import {
  isNecromancer,
  isUndead,
  raiseGroup,
  resizeGroup,
  suppressExcess,
  UNDEAD,
  unitStats,
} from './undead';
import { actorOrder, chooseSquireMove, targetsSquire } from './companions';
import { attackHost, servantTurn, spillDamage } from './undead-combat';
import { raging, rageDice, windValue } from './rage';
import {
  emptyPreparations,
  savedSlots,
  reservedPoints,
  restConcentration,
  studySlots,
  type StudySlot,
} from './preparation';
import { isPact, pactPower, settlePacts } from './cultist';
import { priestProtection } from './priest';
import { roundPresence, isPaladinStrike } from './paladin';
import { spellPower, prepareRogue, playClassAction } from './class-combat';
import { Character } from './character';
import { readConsumable, type ConsumableId } from './consumables';
import { Consumables, withElixir, type ConsumableState } from './consumable-effects';
import { isGearAffix, type GearAffix } from './affixes';
import type {
  BattleClassAction,
  BattleEffects,
  TimedAffix,
  BattleState,
  CharacterData,
  TurnRolls,
} from './types';
import {
  blockedInside,
  BOAR_CHARGE_DICE,
  petrifiedPool,
  PETRIFIED,
  MAX_GAZE_STACKS,
  maulBonus,
  SLYMOK_DEFENSE_SWING,
  STITCH_INTERRUPT,
  bossCombatPools,
  freshBossEffects,
  nextBossAction,
} from './boss-combat';
import {
  getClericPool,
  isWolfAttack,
  getNukeDamage,
  assassinateBladeDice,
  momentumAttackDice,
  auraDice,
  getStealthPool,
  CombatCommand,
  type OffensiveAction,
} from './combat-actions';
import {
  defendAgainst,
  type OpposedRoll,
  MAX_COMBAT_POOL,
  rollOpposed,
  rollPool,
  type RandomSource,
} from './dice';
import {
  availableCapacity,
  canUseCombatCommand,
  combatCommandUnavailableReason,
  previewBind,
  previewOpeningPrepare,
  getBattlePools,
  incomingDamage,
  concentrationAfterHit,
  itemUnavailableReason,
  projectHeroStart,
  rankRound,
} from './battle-rules';

export { createBattle } from './battle-setup';

function updateElixirStats(
  base: CharacterData,
  items: ConsumableState,
  action: BattleClassAction,
  offense: OffensiveAction,
) {
  const hero = withElixir(base, items.activeElixir);
  const heroStats = new Character(hero);
  const stats = heroStats.stats;
  const maxResources = stats.resourceCapacity;
  const limited = {
    ...action,
    maxResources,
    currentResources: Math.min(action.currentResources, maxResources),
  };
  let classAction: BattleClassAction = limited;
  if (limited.kind === 'nuke') {
    const slots = { ...limited.slots };
    const damage = getNukeDamage(hero);
    const limit = Math.min(maxResources, damage);
    const total = limited.currentResources + reservedPoints(slots);
    // If an elixir expires or is replaced, preserve earlier slots first.
    for (const slot of [...studySlots(limited.path)].reverse()) {
      const cost = isUndead(slot) ? UNDEAD[slot].cost : 1;
      slots[slot] -= Math.min(
        slots[slot],
        Math.ceil(Math.max(0, reservedPoints(slots) - limit) / cost) * cost,
      );
      if (isUndead(slot) && limited.host) suppressExcess(limited.host, slot, slots[slot]);
    }
    if (limited.host)
      for (const group of limited.host.groups) {
        const { maxHp } = unitStats(group.kind, hero);
        for (const unit of group.units) unit.hp = Math.min(unit.hp, maxHp);
      }
    classAction = {
      ...limited,
      slots,
      ...(!slots.retribution && limited.bombs && { bombs: 0 }),
      damage,
      currentResources: Math.min(total, maxResources) - reservedPoints(slots),
    };
  } else if (limited.kind === 'cleric') {
    classAction = {
      ...limited,
      maxHp: stats.maxHp,
      pool: getClericPool(hero),
      smitePool: getClericPool(hero, 'smite'),
    };
  } else if (limited.kind === 'exploit') {
    classAction = { ...limited, stealthPool: getStealthPool(hero) };
  }
  return { stats, classAction, pools: heroStats.combatStats(offense) };
}

interface TurnOptions {
  slot?: StudySlot;
  rng?: RandomSource;
  amount?: number;
  mode?: 'adventure' | 'expedition';
}

function isRageAttack(command: string) {
  return command === 'frenzy' || command === 'recklessBlow' || command === 'rampage';
}
export class Battle {
  constructor(readonly state: Readonly<BattleState>) {}

  get firstCombatant(): 'hero' | 'enemy' {
    return this.state.heroPending ? 'hero' : this.state.turnOrder[0].combatant;
  }
  get pools() {
    const pools = getBattlePools(this.state);
    const stacks = this.state.bossEffects.petrification;
    return { attack: petrifiedPool(pools.attack, stacks), defense: petrifiedPool(pools.defense, stacks) };
  }
  get heroStart() {
    return projectHeroStart(this.state);
  }
  get openingOrder() {
    return previewOpeningPrepare(this.state);
  }
  previewBind(amount: number) {
    return previewBind(this.state, amount);
  }
  unavailableReason(command: CombatCommand, amount?: number, slot?: StudySlot) {
    return combatCommandUnavailableReason(this.state, command, amount, slot);
  }
  canUse(command: CombatCommand, amount?: number, slot?: StudySlot) {
    return canUseCombatCommand(this.state, command, amount, slot);
  }
  itemUnavailableReason(id: ConsumableId) {
    return itemUnavailableReason(this.state, id);
  }

  resolveTurn(
    action: CombatCommand | { type: 'useItem'; item: ConsumableId },
    { rng = Math.random, amount, slot, mode = 'adventure' }: TurnOptions = {},
  ): BattleState {
    const { state } = this;

    const command = typeof action === 'string' ? action : action.type;
    const item = typeof action === 'string' ? null : readConsumable(action.item);
    if (
      command === 'useItem'
        ? !item || this.itemUnavailableReason(item.id)
        : !this.canUse(command, amount, slot)
    )
      return state;
    const freeAction = freeWarriorAction(state, command);
    if (freeAction) return freeAction;
    if (['wolfForm', 'humanForm'].includes(command) && state.classAction.kind === 'exploit') {
      return { ...state, classAction: { ...state.classAction, wolf: command === 'wolfForm' } };
    }
    if (command === CombatCommand.OpeningPrepare && state.classAction.kind === 'exploit') {
      const classAction = prepareRogue(state.classAction);
      const { hero, enemy } = state.initiative;
      const successes = hero.successes + 1;
      const initiative = { hero: { ...hero, successes }, enemy };
      return {
        ...state,
        classAction,
        initiative,
        turnOrder: rankRound(initiative),
        lastTurn: [{ kind: 'openingPrepare', successes, currentResources: classAction.currentResources }],
      };
    }
    return playRound(state, command, item, rng, amount, mode, slot);
  }
}

function freeWarriorAction(state: BattleState, command: CombatCommand | 'useItem') {
  if (
    (command === 'flame' || command === 'siphon') &&
    state.classAction.kind === 'momentum' &&
    state.classAction.blade
  ) {
    const { blade } = state.classAction;
    const enchantment = blade.enchantment === command ? null : command;
    return { ...state, classAction: { ...state.classAction, blade: { ...blade, enchantment } } };
  }
  if (command === 'interpose') return armInterpose(state);
  if (command === 'rage' && state.classAction.kind === 'momentum')
    return { ...state, classAction: { ...state.classAction, debt: 0 } };
  return undefined;
}

function armInterpose(state: BattleState): BattleState {
  const a = state.classAction;
  if (a.kind !== 'momentum' || !a.squire) return state;
  return { ...state, classAction: { ...a, stacks: a.stacks - 1n, squire: { ...a.squire, interpose: true } } };
}
function bossLogName(id: string) {
  if (id === 'flesh-golem') return 'Flesh Golem';
  if (id === 'slymok') return 'Slymok';
  if (id === 'cave-bear') return 'Cave Bear';
  if (id === 'bandit-lord') return 'Bandit Lord';
  return undefined;
}
function playRound(
  state: BattleState,
  command: CombatCommand | 'useItem',
  item: ReturnType<typeof readConsumable> | null,
  rng: RandomSource,
  amount: number | undefined,
  mode: 'adventure' | 'expedition',
  slot?: StudySlot,
): BattleState {
  function affixTier(enemy: BattleState['enemy']) {
    return enemy.kind === 'boss' ? 1 : enemy.affixTier;
  }
  const foes = opponents(state);
  let selected = foes.find((o) => o.id === (state.formation?.selected ?? 0))!;
  let foe = selected;
  const rolls: TurnRolls[number][] = state.heroPending ? [...(state.lastTurn ?? [])] : [];
  let stolen = state.stolen ?? [];
  const lord = foes.find((o) => o.enemy.kind === 'boss' && o.enemy.bossId === 'bandit-lord');
  const presence = roundPresence(state, rolls, rng);
  const inspiration = Math.max(0, presence),
    fear = Math.max(0, -presence);
  let { heroPools, maxHeroHp, items, consumed, heroHp, classAction, initiative } = state;
  const squire =
    classAction.kind === 'momentum' && classAction.squire ? { ...classAction.squire } : undefined;
  if (classAction.kind === 'momentum' && squire) classAction = { ...classAction, squire };
  if (isNecromancer(classAction)) classAction = { ...classAction, host: structuredClone(classAction.host) };
  const caster = () => withElixir(state.baseCharacter, items.activeElixir);
  const effects: BattleEffects = { ...state.effects };
  delete effects.harm;
  delete effects.poison;
  const hurtEnemy = (incoming: number) => {
    if (incoming <= 0) return 0;
    const absorbed = foe.monsterEffects.guarded ? Math.min(incoming, affixTier(foe.enemy) + 1) : 0;
    if (absorbed) {
      foe.monsterEffects.guarded = false;
      rolls.push({ kind: 'monsterGuarded', absorbed });
    }
    const damage = incoming - absorbed;
    foe.hp = Math.max(0, foe.hp - damage);
    if (damage > 0 && foe.hp > 0) {
      if (foe.bossEffects.stitchDamage !== null)
        foe.bossEffects.stitchDamage = Math.min(STITCH_INTERRUPT, foe.bossEffects.stitchDamage + damage);
      if (
        foe.enemy.kind === 'boss' &&
        foe.enemy.bossId === 'ogre-hulk' &&
        !foe.bossEffects.chainsBroken &&
        foe.hp * 2 <= foe.enemy.stats.maxHp
      ) {
        foe.bossEffects.chainsBroken = true;
        rolls.push({ kind: 'bossBreakChains' });
      }
      if (foe.monsterEffects.regeneration === 'waiting') foe.monsterEffects.regeneration = 2;
      if (
        !foe.monsterEffects.frenzied &&
        foe.enemy.kind !== 'boss' &&
        foe.enemy.affixes.includes('frenzied') &&
        foe.hp * 2 <= foe.enemy.stats.maxHp
      ) {
        foe.monsterEffects.frenzied = true;
        rolls.push({ kind: 'monsterFrenzied', bonus: affixTier(foe.enemy) + 1 });
      }
    }
    return damage;
  };
  const hurtHero = (incoming: number, attack = true) => {
    if (incoming > 0 && classAction.kind === 'cleric' && classAction.path === 'priest') {
      const protection = priestProtection(classAction, heroHp, incoming, attack, rng, rolls);
      classAction = protection.action;
      heroHp = Math.max(0, heroHp - protection.damage);
      return {
        damage: protection.damage,
        absorbed: incoming - protection.damage,
        resourceGain: 0,
        priestProtection: true,
      };
    }
    const hit = incomingDamage(classAction, incoming);
    if (classAction.kind === 'nuke' && hit.damage > 0)
      classAction = {
        ...classAction,
        concentration: concentrationAfterHit(
          classAction.concentration,
          Math.min(heroHp, hit.damage),
          maxHeroHp,
        ),
      };
    if (raging(classAction) && hit.damage) {
      const total = classAction.debt + hit.damage;
      rolls.push({ kind: 'rageDebt', added: hit.damage, total });
      classAction = { ...classAction, debt: total };
    } else heroHp = Math.max(0, heroHp - hit.damage);
    if (hit.resourceGain)
      classAction = { ...classAction, currentResources: classAction.currentResources + hit.resourceGain };
    return hit;
  };
  function bossTier() {
    return foe.enemy.kind === 'boss' ? (foe.enemy.tier ?? 1) : 1;
  }
  function applyAcid(target: AcidTarget, status: Corrodible, damage: number) {
    const tier = bossTier();
    const lost = corrode(status, damage, tier);
    rolls.push({ kind: 'corrosion', target, lost, harm: damage ? tier : 0 });
  }
  function targetSquire(attack: number) {
    if (!squire?.hp || !targetsSquire(squire, rng)) return false;
    if (squire.interpose) {
      squire.interpose = false;
      rolls.push({ kind: 'intercept' });
      return false;
    }
    hitSquire(rollOpposed(attack, corrodedDefense(squire.defense, squire), rng));
    return true;
  }
  function hitSquire(roll: OpposedRoll, area?: 'acid' | 'spray') {
    if (!squire?.hp) return;
    const damage = Math.min(squire.hp, roll.damage);
    squire.hp -= damage;
    rolls.push({ kind: 'squireHit', ...(area && { [area]: true }), roll, damage, fallen: !squire.hp });
    if (squire.hp) afterHit('squire', squire, roll, damage, area);
    else delete squire.venom;
  }
  function lineKnight() {
    if (!isNecromancer(classAction) || !classAction.concentration || !classAction.host.interpose) return;
    const group = classAction.host.groups.find((g) => g.kind === 'death-knight');
    const unit = group?.units.find((u) => u.hp && !u.airborne);
    if (!group || !unit) return;
    classAction.host.interpose = false;
    rolls.push({ kind: 'knightInterpose' });
    return { group, unit, defense: unitStats(group.kind, caster(), classAction.concentration).defense };
  }
  function boarLine(mode: 'charge' | 'gore', power: number, defense: number, champion: boolean) {
    const effects = foe.bossEffects;
    const charge = effects.charge;
    const rear = !!squire?.hp && (mode === 'charge' || !!charge?.frontHurt);
    if (mode === 'gore') rolls.push({ kind: 'bossGore', rear });
    const attack = rollPool(power, rng);
    const knight = lineKnight();
    const front = knight ? 'death-knight' : 'hero';
    const victim = knight?.unit ?? effects;
    function launch(
      target: 'hero' | 'squire' | 'death-knight',
      actor: { airborne?: boolean },
      automatic: boolean,
    ) {
      if (mode !== 'gore' || actor.airborne || (!automatic && !attack.successes)) return;
      actor.airborne = true;
      rolls.push({ kind: 'airborne', target, automatic });
    }
    const hpBefore = heroHp;
    const roll = defendAgainst(attack, knight?.defense ?? defense, rng, !knight && champion);
    if (knight)
      rolls.push({ kind: 'hostHit', type: 'death-knight', roll, ...spillDamage(knight, roll.damage) });
    else hitHero(roll);
    const frontHurt = knight ? roll.damage > 0 : heroHp < hpBefore;
    if (knight ? knight.unit.hp : heroHp) launch(front, victim, charge?.front === front && charge.frontHurt);
    function hitRear() {
      if (!rear || !squire || !heroHp) return false;
      if (squire.interpose) {
        squire.interpose = false;
        rolls.push({ kind: 'intercept' });
        hitHero(defendAgainst(attack, defense, rng, champion));
        if (heroHp) launch('hero', effects, false);
        return false;
      }
      const rearRoll = defendAgainst(attack, squire.defense, rng);
      hitSquire(rearRoll);
      if (squire.hp) launch('squire', squire, !!charge?.rearHurt);
      return rearRoll.damage > 0;
    }
    const rearHurt = hitRear();
    effects.charge = mode === 'charge' ? { front, frontHurt, rearHurt } : undefined;
  }
  const enemyAttack = (
    bonus: number,
    mode: 'normal' | 'scripted' | 'spray' | 'acidBreath' | 'charge' | 'gore',
  ) => {
    const pools = bossCombatPools({ enemy: foe.enemy, bossEffects: foe.bossEffects });
    const attack = Math.min(
      MAX_COMBAT_POOL,
      pools.attack + bonus + (foe.monsterEffects.frenzied ? affixTier(foe.enemy) + 1 : 0),
    );
    if (mode === 'normal' && targetSquire(attack)) return;
    let reduction = pactPower(classAction, 'dread');
    if (isNecromancer(classAction)) {
      const { host, concentration } = classAction;
      reduction += host.haunt;
      host.haunt = 0;
      const hit =
        (mode === 'normal' || mode === 'scripted') &&
        attackHost(host, caster(), concentration, Math.max(0, attack - reduction), rng);
      if (hit) {
        rolls.push(hit);
        const group = host.groups.find((g) => g.kind === hit.type)!;
        if (group.units.some((u) => u.hp)) afterHit(hit.type, group, hit.roll, hit.damage);
        else delete group.venom;
        return;
      }
    }
    if (classAction.kind === 'nuke' && classAction.slots.enfeeblement) {
      const roll = rollPool(auraDice(classAction.slots.enfeeblement, classAction.concentration), rng);
      reduction = Math.min(attack, roll.successes);
      rolls.push({ kind: 'aura', slot: 'enfeeblement', amount: reduction, roll });
    }
    const power = Math.max(0, attack - reduction - fear);
    const defense =
      command === 'recklessBlow'
        ? 0
        : getBattlePools({ heroPools, classAction, offense: state.offense, bossEffects: foe.bossEffects })
            .defense + inspiration;
    const champion = state.baseCharacter.specialization === 'champion';
    if (mode === 'charge' || mode === 'gore') return boarLine(mode, power, defense, champion);
    if (mode === 'acidBreath' || mode === 'spray')
      return areaAttack(power, defense, champion, mode === 'spray' ? 'spray' : 'acid');
    hitHero(
      rollOpposed(
        power,
        petrifiedPool(defense, foe.bossEffects.petrification),
        rng,
        0,
        champion ? 'defense' : undefined,
      ),
    );
  };
  function areaAttack(power: number, defense: number, champion: boolean, area: 'acid' | 'spray') {
    const attack = rollPool(area === 'spray' ? Math.ceil(power / 2) : power, rng);
    const defend = (pool: number, recursive = false) => defendAgainst(attack, pool, rng, recursive);
    // Snapshot defenses before injuries change Concentration or trigger Wounded Distraction.
    const army = isNecromancer(classAction) ? classAction : undefined;
    hitHero(defend(defense, champion), area);
    if (squire?.hp) hitSquire(defend(corrodedDefense(squire.defense, squire)), area);
    if (!army) return;
    for (const group of army.host.groups) {
      const unit = group.units.find((u) => u.hp > 0);
      if (!unit) continue;
      const roll = defend(
        corrodedDefense(unitStats(group.kind, caster(), army.concentration).defense, group),
      );
      const hit = spillDamage({ group, unit }, roll.damage);
      rolls.push({
        kind: 'hostHit',
        [area]: true,
        type: group.kind,
        roll,
        ...hit,
      });
      if (group.units.some((u) => u.hp)) afterHit(group.kind, group, roll, hit.damage, area);
      else delete group.venom;
    }
  }
  function hitHero(roll: OpposedRoll, area?: 'acid' | 'spray') {
    const hpBefore = heroHp;
    const { damage, ...hit } = hurtHero(roll.damage);
    rolls.push({ kind: 'attack', attacker: 'enemy', ...(area && { [area]: true }), roll, ...hit });
    if (damage > 0 && classAction.kind === 'nuke' && classAction.slots.retribution) {
      const added = classAction.slots.retribution;
      const total = (classAction.bombs ?? 0) + added;
      classAction = { ...classAction, bombs: total };
      rolls.push({ kind: 'arcaneBomb', added, total });
    }
    if (heroHp > 0) afterHit('hero', foe.bossEffects, roll, hpBefore - heroHp, area);
  }
  function afterHit(
    target: AcidTarget,
    status: Corrodible & VenomTarget,
    roll: OpposedRoll,
    damage: number,
    area?: 'acid' | 'spray',
  ) {
    if (area === 'acid') return applyAcid(target, status, damage);
    if (foe.enemy.kind !== 'boss' || foe.enemy.bossId !== 'toxic-scorpion') return;
    if (area === 'spray' ? roll.attack.successes > 0 : damage > 0) {
      rolls.push({ kind: 'bossVenomApplied', target, stacks: applyVenom(status) });
    }
  }
  let priority = false;
  let nextBind = 0;
  const tick = (affix: TimedAffix, amount: number) => {
    const owner: BattleEffects = affix === 'harm' ? foe.effects : effects;
    const effect = owner[affix]!;
    const remaining = effect.remaining - 1;
    if (remaining === 0) delete owner[affix];
    else owner[affix] = { ...effect, remaining };
    rolls.push({ kind: 'affixTick', affix, amount, remaining });
  };
  if (classAction.kind === 'exploit' && classAction.openingPrepareAvailable)
    classAction = { ...classAction, openingPrepareAvailable: false };
  function recover(amount: number) {
    const paid = raging(classAction) ? Math.min(amount, classAction.debt) : 0;
    if (raging(classAction)) classAction = { ...classAction, debt: classAction.debt - paid };
    const restored = Math.min(amount - paid, Math.max(0, maxHeroHp - heroHp));
    heroHp += restored;
    return restored + paid;
  }
  function tickAid() {
    if (effects.aid) tick('aid', recover(effects.aid.tier));
  }
  function startHeroTurn() {
    if (!state.heroPending) {
      const projected = projectHeroStart({ heroHp, maxHeroHp, classAction, effects });
      tickAid();
      if (effects.growth) tick('growth', projected.currentResources - classAction.currentResources);

      classAction = { ...classAction, currentResources: projected.currentResources };
      const harm = tickAcid(foe.bossEffects);
      if (harm) {
        const { damage } = hurtHero(harm.tier, false);
        rolls.push({ kind: 'acidHarm', target: 'hero', damage, remaining: harm.remaining });
        if (!heroHp) return true;
      }
      const venom = tickVenom(foe.bossEffects);
      if (venom) {
        const hit = hurtHero(venom.stacks, false);
        rolls.push({ kind: 'bossVenomTick', target: 'hero', ...hit, remaining: venom.remaining });
        if (!heroHp) return true;
      }
      if (classAction.kind === 'nuke' && classAction.slots.rest)
        classAction = {
          ...classAction,
          concentration: restConcentration(classAction.concentration, classAction.slots.rest),
        };
    }
    return false;
  }

  const aidAndHarmDuration = 2;

  function targetDefense() {
    return Math.max(
      0,
      bossCombatPools({ enemy: foe.enemy, bossEffects: foe.bossEffects }).defense -
        fear -
        pactPower(classAction, 'corruption'),
    );
  }
  function attackDice(pools: BattleState['heroPools'], extraDice: number) {
    return raging(classAction)
      ? rageDice(command, pools.attack, pools.defense, classAction.stacks)
      : pools.attack + inspiration + extraDice;
  }
  function heroAttack(extraDice = 0) {
    const pools = getBattlePools({
      heroPools,
      classAction,
      offense: state.offense,
      bossEffects: foe.bossEffects,
    });
    const missileDice =
      classAction.kind === 'nuke' && command === CombatCommand.Magic ? classAction.slots.missile : 0;
    const insideMelee = !!foe.bossEffects.swallowed && state.offense === 'melee';
    const roll = weaponRoll(pools, extraDice, missileDice, insideMelee);
    const resourceGain =
      command === CombatCommand.Melee &&
      classAction.kind === 'momentum' &&
      classAction.currentResources < classAction.maxResources
        ? 1
        : 0;
    const stacksAdded = classAction.kind === 'exploit' && command === state.offense ? 1 : 0;
    if (resourceGain)
      classAction = { ...classAction, currentResources: classAction.currentResources + resourceGain };
    if (classAction.kind === 'exploit' && stacksAdded)
      classAction = { ...classAction, stacks: classAction.stacks + 1n, stealthed: false };
    const before = foe.hp;
    const absorbed = roll.damage - hurtEnemy(roll.damage);
    rolls.push({
      kind: 'attack',
      attacker: 'hero',
      ...(insideMelee && { insideMelee: true }),
      roll,
      resourceGain,
      stacksAdded,
      ...(absorbed ? { absorbed } : {}),
    });
    const healing = Math.min(
      pactPower(classAction, 'hunger'),
      before - foe.hp,
      Math.max(0, maxHeroHp - heroHp),
    );
    if (healing > 0) {
      heroHp += healing;
      rolls.push({ kind: 'hunger', healing });
    }
    return { successes: insideMelee ? roll.damage : roll.attack.successes, damage: before - foe.hp };
  }
  function weaponRoll(
    pools: BattleState['heroPools'],
    extraDice: number,
    missileDice: number,
    insideMelee: boolean,
  ) {
    const roll = rollOpposed(
      petrifiedPool(
        command === CombatCommand.Momentum ? momentumAttackDice(pools.attack) : attackDice(pools, extraDice),
        foe.bossEffects.petrification,
      ),
      insideMelee || command === CombatCommand.PiercingShot ? 0 : targetDefense(),
      rng,
      missileDice,
      state.baseCharacter.specialization === 'champion' ? 'attack' : undefined,
    );
    if (insideMelee) roll.damage = Math.max(1, roll.damage);
    return roll;
  }
  function addPoison(tier: number, count: number) {
    foe.effects.poison = { tier, remaining: 4, stacks: (foe.effects.poison?.stacks ?? 0) + count };
  }

  function resolveSwarm(before: BattleClassAction) {
    if (before.kind !== 'exploit' || !before.swarm || classAction.kind !== 'exploit') return;
    if (command !== 'melee' && command !== 'envenom' && command !== 'assassinate') return;
    const { tier, blades, envenomed } = before.swarm;
    const consumed = command === 'assassinate';
    const created = before.stealthed && !consumed ? (command === 'envenom' ? 'envenomed' : 'ordinary') : null;
    if (!blades && !created) return;
    const hero = withElixir(state.baseCharacter, items.activeElixir);
    const dice = consumed ? assassinateBladeDice(hero, tier) : tier;
    const initialHp = foe.hp;
    const attacks = [];
    let poisons = 0;
    for (let i = 0; i < blades; i++) {
      const roll = rollOpposed(dice, targetDefense(), rng);
      attacks.push(roll);
      hurtEnemy(roll.damage);
      if (i < envenomed && roll.attack.successes > 0) poisons++;
    }
    if (poisons) addPoison(before.toxinTier ?? 1, poisons);
    classAction = {
      ...classAction,
      swarm: {
        tier,
        blades: consumed ? 0 : blades + Number(created !== null),
        envenomed: consumed ? 0 : envenomed + Number(created === 'envenomed'),
      },
    };
    rolls.push({ kind: 'swarm', attacks, damage: initialHp - foe.hp, poisons, created, consumed });
  }

  function applyAttackConditions(entry: TurnRolls[number]) {
    if (entry.kind === 'envenom' && entry.applied) addPoison(entry.tier, 1);
    if (entry.kind === 'wolfAttack' && entry.success) {
      if (entry.attack === 'savageBite')
        foe.effects.harm = { tier: Math.max(1, foe.effects.harm?.tier ?? 0), remaining: aidAndHarmDuration };
      if (entry.attack === 'pounce') nextBind = 1;
    }
    if (entry.kind === 'bloodlust' && entry.tier)
      foe.effects.harm = { tier: entry.tier, remaining: aidAndHarmDuration };
  }

  function spellStrike({ successes, damage }: ReturnType<typeof heroAttack>) {
    if (command !== 'melee' || !state.meleeWeapon || classAction.kind !== 'momentum' || !classAction.blade)
      return;
    const { blade } = classAction;
    const { tier, enchantment, unspent } = blade;
    if (!enchantment) return;
    const stacks = classAction.stacks - 1n;
    classAction = {
      ...classAction,
      stacks,
      blade: { ...blade, unspent: unspent ? unspent - 1n : 0n },
    };
    let amount = 0;
    if (enchantment === 'flame' && successes > 0) {
      amount = Math.max(tier, foe.effects.harm?.tier ?? 0);
      foe.effects.harm = { tier: amount, remaining: aidAndHarmDuration };
    }
    if (enchantment === 'siphon') {
      amount = Math.min(tier, damage, Math.max(0, maxHeroHp - heroHp));
      heroHp += amount;
    }
    rolls.push({ kind: 'spellStrike', enchantment, amount });
  }

  function performHostAction(): void {
    if (!slot || !isUndead(slot) || !isNecromancer(classAction)) return;
    if (isHostCommand(command)) rolls.push(commandHost(classAction, command, slot));
    else rolls.push(raiseGroup(classAction, slot, caster(), rng));
  }
  function guardianMove() {
    if (classAction.kind !== 'momentum' || !squire) return false;
    switch (command) {
      case 'reprisal': {
        const stacks = classAction.stacks;
        classAction = { ...classAction, stacks: 0n };
        rolls.push({ kind: 'reprisal', stacks });
        heroAttack(Math.min(MAX_COMBAT_POOL, Number(stacks) * 2));
        return true;
      }
      case 'standFirm': {
        // Lock the cost at selection. A faster enemy can drop the Squire before this heal resolves.
        if (state.classAction.kind === 'momentum' && state.classAction.squire?.hp === 0) {
          classAction = { ...classAction, stacks: classAction.stacks - 3n };
          squire.hp = Math.ceil(squire.maxHp / 4);
          rolls.push({ kind: 'squireRevived', hp: squire.hp });
          return true;
        }
        classAction = { ...classAction, stacks: classAction.stacks - 1n };
        const healing = squire.hp ? Math.min(squire.maxHp - squire.hp, Math.ceil(squire.maxHp * 0.15)) : 0;
        squire.hp += healing;
        rolls.push({ kind: 'standFirm', hero: recover(Math.ceil(maxHeroHp * 0.15)), squire: healing });
        return true;
      }
      default:
        return false;
    }
  }
  function performClassAction() {
    if (guardianMove()) return;
    if (command === 'raiseDead' || isHostCommand(command)) return performHostAction();
    const outcome = playClassAction(classAction, {
      vulnerable: Boolean(foe.effects.poison || foe.effects.harm || selected.activeBind),
      turnOrder: state.turnOrder,
      command,
      amount,
      slot,
      heroHp,
      maxHeroHp,
      initiative: initiative.hero.successes,
      defense: () => bossCombatPools({ enemy: foe.enemy, bossEffects: foe.bossEffects }).defense,
      rng,
      heroAttack,
      hurtEnemy,
    });
    if (!outcome) {
      spellStrike(heroAttack());
      return;
    }
    const { action, entry } = outcome;
    applyAttackConditions(entry);
    classAction = action;
    if (entry.kind === 'study' && isUndead(entry.slot) && isNecromancer(classAction))
      resizeGroup(classAction.host, entry.slot, entry.reservedResources);
    if (entry.kind === 'discharge' && entry.slot === 'celerity') priority = true;
    if (entry.kind === 'execute') foe.hp = 0;
    if (entry.kind === 'heal' || entry.kind === 'rally' || entry.kind === 'secondWind')
      heroHp += entry.amount;
    if (entry.kind === 'priest') {
      heroHp += entry.healing;
      if (entry.command === 'deliverance') {
        foe.bossEffects.venom = undefined;
        foe.bossEffects.fog = false;
        foe.bossEffects.petrification = 0;
      }
    }
    if (entry.kind === 'paladinStrike') heroHp += entry.healing;
    if (entry.kind === 'prepare')
      initiative = { ...initiative, hero: { ...initiative.hero, successes: entry.successes } };
    rolls.push(entry);
  }

  function pendingTurn(): BattleState {
    return {
      ...state,
      heroHp,
      enemyHp: foe.hp,
      classAction,
      ...formationFields(),
      initiative,
      effects: { ...effects, ...foe.effects },
      monsterEffects: foe.monsterEffects,
      bossTurns: foe.bossTurns,
      bossEffects: foe.bossEffects,
      items,
      ...(stolen.length && { stolen }),
      heroPending: true,
      lastTurn: rolls,
    };
  }
  function useItem(item: NonNullable<ReturnType<typeof readConsumable>>): BattleState | undefined {
    const use = new Consumables(items).use(item, {
      hp: heroHp - (raging(classAction) ? classAction.debt : 0),
      maxHp: maxHeroHp,
      currentResources: classAction.currentResources,
      availableCapacity: availableCapacity(classAction),
    });
    // Earlier actions in this round can make the chosen item unusable.
    if (!use) return pendingTurn();
    items = use.items;
    consumed = [...consumed, item.id];
    if (item.kind === 'health-potion') recover(use.amount);
    else if (item.kind === 'resource-potion')
      classAction = { ...classAction, currentResources: classAction.currentResources + use.amount };
    else {
      const updated = updateElixirStats(state.baseCharacter, items, classAction, state.offense);
      const excess = Math.max(0, heroHp - maxHeroHp);
      maxHeroHp = updated.stats.maxHp;
      heroHp = Math.min(heroHp, maxHeroHp + excess);
      heroPools = { attack: updated.pools.attack, defense: updated.pools.defense };
      classAction = updated.classAction;
      initiative = {
        ...initiative,
        hero: { ...initiative.hero, rawInitiative: updated.stats.initiative },
      };
    }
    rolls.push({ kind: 'itemUsed', item: item.id, amount: use.amount });
    return undefined;
  }

  function castAffix(command: GearAffix) {
    const tier = state.gearActions[command]!;
    const cost = command === CombatCommand.Growth ? 0 : command === CombatCommand.Bind ? amount! : tier;
    const duration =
      command === CombatCommand.Bind ? 1 : command === CombatCommand.Growth ? tier : aidAndHarmDuration;
    if (command === CombatCommand.Bind) nextBind = cost;
    else if (command === 'harm') foe.effects.harm = { tier, remaining: duration };
    else effects[command] = { tier, remaining: duration };
    classAction = { ...classAction, currentResources: classAction.currentResources - cost };
    rolls.push({ kind: 'affixCast', affix: command, cost, duration });
  }
  function settleDebt() {
    if (!raging(classAction)) return;
    const { debt, ...normal } = classAction;
    heroHp = Math.max(0, heroHp - debt);
    classAction = { ...normal, stacks: 0n };
    rolls.push({ kind: 'rageEnd', debt, deathByVictory: !heroHp && !foe.hp });
  }
  function feast() {
    if (!foe.effects.harm) return;
    const { tier, remaining } = foe.effects.harm;
    delete foe.effects.harm;
    rolls.push({ kind: 'bloodFeast', amount: recover(tier * remaining) });
  }
  function comeDown() {
    if (command === 'secondWind' && raging(classAction)) {
      const amount = recover(windValue(maxHeroHp, classAction.stacks));
      rolls.push({ kind: 'secondWind', amount });
    } else if (command === 'bloodFeast') feast();
    else if (command === 'useItem' && item) useItem(item);
    if (state.lastTurn?.some((e) => e.kind === 'insideVictory')) rolls.push({ kind: 'insideVictory' });
    settleDebt();
    return finishRound(heroHp ? 'victory' : 'defeat');
  }
  function rageAttack(attack: 'frenzy' | 'recklessBlow' | 'rampage') {
    if (!raging(classAction)) return;
    if (attack === 'recklessBlow')
      classAction = { ...classAction, currentResources: classAction.currentResources - 1 };
    let damage = heroAttack().damage;
    if (attack === 'frenzy' && foe.hp) damage += heroAttack().damage;
    const gained = attack !== 'rampage' && damage > 0;
    rolls.push({ kind: 'rageAttack', command: attack, gained });
    if (attack === 'rampage') settleDebt();
    else
      classAction = {
        ...classAction,
        stacks: classAction.stacks + (gained ? 1n : 0n),
        currentResources: Math.min(classAction.maxResources, classAction.currentResources + 1),
      };
  }
  function performHeroAction(): BattleState | undefined {
    if (command === 'wait') {
      // Stealth can cancel a faster Scorpion’s Burrow. Let the hero act instead.
      if (!foe.bossEffects.burrowed) return pendingTurn();
      rolls.push({ kind: 'wait' });
      return;
    }
    if (command === 'avertEyes') {
      const removed = Number(foe.bossEffects.petrification > 0);
      foe.bossEffects.petrification -= removed;
      rolls.push({ kind: 'avertEyes', removed, stacks: foe.bossEffects.petrification });
      return;
    }
    if (isPact(command) || command === 'bloodOffering' || command === 'absolution') return;
    if (command === 'useItem' && item) return useItem(item);
    if (command === 'bloodFeast') {
      feast();
      return;
    }
    if (isRageAttack(command)) {
      rageAttack(command);
      return;
    }
    if (isGearAffix(command)) castAffix(command);
    else {
      const before = classAction;
      performClassAction();
      resolveSwarm(before);
    }
    return undefined;
  }

  function finishHeroTurn() {
    const attacked =
      isWolfAttack(command) ||
      isPaladinStrike(command) ||
      isRageAttack(command) ||
      [
        'reprisal',
        'envenom',
        'assassinate',
        'pinningShot',
        'piercingShot',
        state.offense,
        'momentum',
        'bloodlust',
      ].includes(command);
    if (
      classAction.kind === 'momentum' &&
      classAction.path === 'berserker' &&
      classAction.debt === undefined &&
      classAction.stacks > 0n &&
      !attacked
    ) {
      const stacks = classAction.stacks / 2n;
      rolls.push({ kind: 'momentumLost', stacks: classAction.stacks - stacks });
      classAction = { ...classAction, stacks };
    }
    if (foe.bossEffects.fog) {
      foe.bossEffects.fog = false;
      rolls.push({ kind: 'bossFogCleared' });
    }
    if (foe.bossEffects.slymokDefense) {
      foe.bossEffects.slymokDefense = 0;
      rolls.push({ kind: 'bossSlymokDefenseExpired' });
    }
    if (foe.bossEffects.parry) {
      foe.bossEffects.parry = false;
      if (attacked && foe.hp > 0) {
        rolls.push({ kind: 'bossCounter' });
        enemyAttack(0, 'scripted');
        return heroHp === 0;
      }
    }
    return false;
  }

  function enemyTurn(): BattleState['result'] {
    const hpBeforeTurn = foe.hp;
    const remaining = foe.monsterEffects.regeneration;
    if (remaining === 1 || remaining === 2) {
      const healed = Math.min(affixTier(foe.enemy), foe.enemy.stats.maxHp - foe.hp);
      foe.hp += healed;
      foe.monsterEffects.regeneration = remaining === 2 ? 1 : 0;
      rolls.push({ kind: 'monsterRegenerating', healed, remaining: foe.monsterEffects.regeneration });
    }
    if (!foe.bossEffects.burrowed && classAction.kind === 'nuke' && classAction.slots.immolation) {
      const before = foe.hp;
      const roll = rollPool(auraDice(classAction.slots.immolation, classAction.concentration), rng);
      if (roll.successes) hurtEnemy(1);
      rolls.push({ kind: 'aura', slot: 'immolation', roll, amount: before - foe.hp });
      if (!foe.hp) return 'victory';
    }
    if (foe.effects.harm) {
      const before = foe.hp;
      hurtEnemy(foe.effects.harm.tier);
      tick('harm', before - foe.hp);
      if (foe.hp === 0) return 'victory';
    }
    if (foe.effects.poison) {
      const { tier, remaining, stacks } = foe.effects.poison;
      const roll = rollPool(tier * stacks, rng);
      const before = foe.hp;
      hurtEnemy(roll.successes);
      rolls.push({ kind: 'poison', roll, damage: before - foe.hp, remaining: remaining - 1 });
      if (remaining === 1) delete foe.effects.poison;
      else foe.effects.poison = { tier, stacks, remaining: remaining - 1 };
      if (!foe.hp) return 'victory';
    }
    // Even a pinned or distracted Scorpion resurfaces on schedule.
    if (!foe.bossEffects.burrowed) return enemyAction(hpBeforeTurn);
    foe.bossEffects.burrowed = false;
    rolls.push({ kind: 'emerge' });
    const before = foe.bossTurns;
    const result = enemyAction(hpBeforeTurn);
    if (before === foe.bossTurns) foe.bossTurns++;
    return result;
  }

  function enemyAction(hpBeforeTurn: number): BattleState['result'] {
    if (foe.bossEffects.swallowed) return takeBossOrMonsterAction(hpBeforeTurn);
    if (classAction.kind === 'exploit' && (foe === selected ? classAction.pinned : foe.pinned)) {
      foe.pinned = false;
      if (foe === selected) classAction = { ...classAction, pinned: false };
      rolls.push({ kind: 'pinned' });
      return 'active';
    }
    if (isSleeping(state)) {
      const step = approachBear(foe, foes.at(0)!);
      if (step) rolls.push(step);
      return foe.hp ? 'active' : 'victory';
    }
    if (classAction.kind === 'exploit' && classAction.stealthed) {
      const cunning = rollPool(classAction.stealthPool, rng);
      const detection = rollPool(Math.min(foe.enemy.stats.initiative, MAX_COMBAT_POOL), rng);
      const detected = detection.successes >= cunning.successes;
      rolls.push({ kind: 'stealth', cunning, detection, detected });
      if (!detected) return 'active';
    }
    if (mendSly(foe, foes)) {
      rolls.push({ kind: 'mendSly' });
      return 'active';
    }
    return takeBossOrMonsterAction(hpBeforeTurn);
  }

  function digest(): BattleState['result'] {
    const swallowed = foe.bossEffects.swallowed!;
    const amount = swallowed.digestion;
    const deferred = raging(classAction);
    const hit = hurtHero(amount, false);
    rolls.push({ kind: 'digest', amount, absorbed: amount - hit.damage, deferred });
    foe.bossEffects.swallowed = { ...swallowed, digestion: amount + bossTier() };
    return heroHp ? 'active' : 'defeat';
  }
  function ogreAction(action: 'attack' | 'openWide' | 'ironMaw') {
    const effects = foe.bossEffects;
    if (action === 'attack') {
      effects.ogreNext = 'openWide';
      return;
    }
    if (action === 'openWide') {
      effects.ogreNext = 'ironMaw';
      rolls.push({ kind: 'openWide' });
      return;
    }
    effects.ogreNext = 'attack';
    const hero = caster();
    const roll = rollPool(hero.attributes.prowess + hero.skills.speed, rng);
    const tier = bossTier();
    const resisted = roll.successes >= tier;
    rolls.push({ kind: 'ironMaw', roll, tier, resisted });
    if (!resisted) {
      effects.swallowed = { progress: 0, threshold: 2 * tier, digestion: tier };
      exposeInside();
    }
  }
  function exposeInside() {
    if (classAction.kind !== 'exploit' || !classAction.stealthed) return;
    classAction = { ...classAction, stealthed: false };
    rolls.push({ kind: 'mawExposed' });
  }
  function banditTurn(action: 'pickpocket' | 'banditUse'): BattleState['result'] {
    if (action === 'pickpocket') {
      const theft = pickpocket(caster(), bossTier(), items.consumables, rng);
      rolls.push(theft);
      if (theft.item) {
        items = new Consumables(items).remove(theft.item)!;
        stolen = [...stolen, theft.item];
        foe.bossEffects.loot = theft.item;
      }
    } else {
      const extraAttack = usePlunder(foe, foe.bossEffects.loot!, rolls);
      if (foe === selected && foe.initiative !== initiative.enemy)
        initiative = { ...initiative, enemy: foe.initiative };
      if (extraAttack) {
        enemyAttack(0, 'normal');
        if (heroHp) enemyAttack(0, 'normal');
      }
    }
    return heroHp ? 'active' : 'defeat';
  }
  function impale(): BattleState['result'] {
    const hero = caster();
    const roll = rollPool(hero.attributes.cunning + hero.skills.evasion, rng);
    const tier = bossTier();
    const resisted = roll.successes >= tier;
    const consumed = resisted ? 0 : (foe.bossEffects.venom?.stacks ?? 0);
    if (!resisted) foe.bossEffects.venom = undefined;
    const deferred = raging(classAction);
    const { damage, absorbed } = resisted ? { damage: 0, absorbed: 0 } : hurtHero(tier + consumed, false);
    rolls.push({ kind: 'impale', roll, tier, consumed, damage, absorbed, deferred });
    return heroHp ? 'active' : 'defeat';
  }
  function petrifyingGaze(): BattleState['result'] {
    // Commands are chosen before initiative resolves, even when the Basilisk acts first.
    if (command === 'avertEyes') return 'active';
    const hero = caster();
    const roll = rollPool(hero.attributes.resistance + hero.skills.willpower, rng);
    const tier = bossTier();
    const added = Math.min(
      MAX_GAZE_STACKS,
      Math.max(0, tier - roll.successes),
      PETRIFIED - foe.bossEffects.petrification,
    );
    const stacks = foe.bossEffects.petrification + added;
    foe.bossEffects.petrification = stacks;
    rolls.push({ kind: 'bossGaze', roll, tier, added, stacks });
    if (stacks < PETRIFIED) return 'active';
    heroHp = 0;
    return 'defeat';
  }
  function stitchFlesh() {
    foe.bossEffects.stitchDamage = null;
    const amount = stitchAmount(foe, foes);
    const arm = foes.find((o) => o.id === 1 && o.hp);
    if (arm && foe.bossEffects.golemPhase === 'severed') {
      arm.hp = 0;
      foe.bossEffects.golemPhase = 'stitched';
      rolls.push({ kind: 'reattach' });
      if (selected === arm) focusSurvivor();
    }
    const healed = Math.min(amount, foe.enemy.stats.maxHp - foe.hp);
    foe.hp += healed;
    rolls.push({ kind: 'bossStitchHeal', healed });
  }
  function takeBossOrMonsterAction(hpBeforeTurn: number): BattleState['result'] {
    const bossAction = nextBossAction(
      { enemy: foe.enemy, enemyHp: foe.hp, bossTurns: foe.bossTurns, bossEffects: foe.bossEffects },
      hpBeforeTurn,
    );
    if (bossAction) foe.bossTurns++;
    const bonus = bossAction === 'maul' ? maulBonus(foe.bossEffects) : 0;
    switch (bossAction) {
      case 'digest':
        return digest();
      case 'openWide':
      case 'ironMaw':
        ogreAction(bossAction);
        return 'active';
      case 'attack':
        if (foe.bossEffects.chainsBroken) ogreAction('attack');
        break;
      case null:
        break;
      case 'windUp':
        rolls.push({ kind: 'bossWindUp' });
        return 'active';
      case 'venomSpray':
        rolls.push({ kind: 'venomSpray' });
        enemyAttack(0, 'spray');
        return heroHp ? 'active' : 'defeat';
      case 'burrow':
        foe.bossEffects.burrowed = true;
        rolls.push({ kind: 'burrow' });
        return 'active';
      case 'impale':
        return impale();
      case 'acidBreath':
        rolls.push({ kind: 'bossAcidBreath' });
        enemyAttack(0, 'acidBreath');
        return heroHp ? 'active' : 'defeat';
      case 'murk':
        foe.bossEffects.fog = true;
        rolls.push({ kind: 'bossMurk' });
        return 'active';
      case 'pickpocket':
      case 'banditUse':
        return banditTurn(bossAction);
      case 'parry':
        foe.bossEffects.parry = true;
        rolls.push({ kind: 'bossParry' });
        return 'active';
      case 'recover':
        rolls.push({ kind: 'bossRecover' });
        return 'active';
      case 'gazeWarning':
        rolls.push({ kind: 'bossGazeWarning' });
        return 'active';
      case 'gaze':
        return petrifyingGaze();
      case 'puffUp':
      case 'deflate':
        foe.bossEffects.slymokDefense =
          bossAction === 'puffUp' ? SLYMOK_DEFENSE_SWING : -SLYMOK_DEFENSE_SWING;
        rolls.push({ kind: bossAction === 'puffUp' ? 'bossPuffUp' : 'bossDeflate' });
        return 'active';
      case 'stitchPrep':
        foe.bossEffects.stitchUsed = true;
        foe.bossEffects.stitchDamage = 0;
        rolls.push({ kind: 'bossStitchPrep' });
        return 'active';
      case 'stitchHeal':
        stitchFlesh();
        return 'active';
      case 'stitchInterrupted':
        foe.bossEffects.stitchDamage = null;
        rolls.push({ kind: 'bossStitchInterrupted' });
        break;
      case 'maul':
        rolls.push({ kind: 'bossMaul', bonus });
        break;
      case 'charge':
        rolls.push({ kind: 'bossCharge', bonus: BOAR_CHARGE_DICE });
        enemyAttack(BOAR_CHARGE_DICE, 'charge');
        return heroHp ? 'active' : 'defeat';
      case 'gore':
        enemyAttack(0, 'gore');
        return heroHp ? 'active' : 'defeat';
    }
    if (foe.bossEffects.golemPhase === 'armless') rolls.push({ kind: 'headbutt' });
    enemyAttack(bonus, bossAction && bossAction !== 'attack' ? 'scripted' : 'normal');
    return heroHp === 0 ? 'defeat' : 'active';
  }

  function resolveSpell() {
    if (foe.bossEffects.burrowed) return false;
    if (classAction.kind !== 'nuke' || !classAction.casting) return false;
    const kind = classAction.casting;
    const baseDamage = spellPower(classAction, classAction.concentration);
    const defense = rollPool(
      bossCombatPools({ enemy: foe.enemy, bossEffects: foe.bossEffects }).defense,
      rng,
    );
    const damage = hurtEnemy(Math.max(0, baseDamage - defense.successes));
    rolls.push({ kind, baseDamage, defense, damage, currentResources: classAction.currentResources });
    classAction = { ...classAction, casting: undefined };
    return foe.hp === 0;
  }
  function heroTurn(): BattleState['result'] | BattleState {
    const swallowed = foe.bossEffects.swallowed;
    const before = foe.hp;
    const result = takeHeroAction();
    if (lord && lord !== selected && typeof result === 'string') lord.bossEffects.parry = false;
    if (!swallowed) return result;
    exposeInside();
    // Compare only the hero's action. Companion attacks and ongoing damage happen on other turns.
    const progress = swallowed.progress + before - foe.hp;
    if (!foe.hp) {
      foe.bossEffects.swallowed = undefined;
      if (result === 'victory') rolls.push({ kind: 'insideVictory' });
    } else if (progress >= swallowed.threshold) {
      foe.bossEffects.swallowed = undefined;
      rolls.push({ kind: 'regurgitate' });
    } else foe.bossEffects.swallowed = { ...swallowed, progress };
    return result;
  }
  function resolveTorment() {
    const torment = pactPower(classAction, 'torment');
    if (torment && foe.hp > 0 && !foe.bossEffects.burrowed) {
      const roll = rollOpposed(torment, targetDefense(), rng);
      rolls.push({ kind: 'torment', roll, damage: hurtEnemy(roll.damage) });
    }
  }
  function takeHeroAction(): BattleState['result'] | BattleState {
    if (startHeroTurn()) return 'defeat';
    if (foe.bossEffects.airborne) {
      foe.bossEffects.airborne = false;
      const { damage } = hurtHero(bossTier(), false);
      rolls.push({ kind: 'landing', target: 'hero', damage });
      if (heroHp && classAction.kind === 'cleric' && classAction.pacts) {
        const payment = settlePacts(classAction, classAction.pacts, 'land', undefined, heroHp, rolls);
        heroHp = payment.hp;
        classAction = payment.action;
      }
      return heroHp ? 'active' : 'defeat';
    }
    if (foe.bossEffects.swallowed && blockedInside(command)) return pendingTurn();
    if (resolveSpell()) return 'victory';
    if (classAction.kind === 'cleric' && classAction.pacts) {
      const payment = settlePacts(classAction, classAction.pacts, command, amount, heroHp, rolls);
      classAction = payment.action;
      heroHp = payment.hp;
      if (!heroHp) return 'defeat';
    }
    if (command === CombatCommand.Run) return 'escaped';
    const pending = performHeroAction();
    if (pending) return pending;
    if (!heroHp) return 'defeat';
    resolveTorment();
    if (finishHeroTurn()) return 'defeat';
    return foe.hp === 0 ? 'victory' : 'active';
  }
  if (!foe.hp && raging(classAction)) return comeDown();
  return resolveActors();
  function resolveActors(): BattleState {
    let result: BattleState['result'] = 'active';
    const turns = state.formation ? enemyTurns(foes) : undefined;
    for (const actor of actorOrder(state.turnOrder, classAction, caster(), state.heroPending, turns)) {
      const actingTarget =
        actor.combatant === 'enemy' && actor.targetId !== undefined
          ? foes.find((o) => o.id === actor.targetId)!
          : selected;
      if (!actingTarget.hp) continue;
      foe = actingTarget;
      const firstRoll = rolls.length;
      const outcome = takeTurn(actor);
      labelRolls(firstRoll);
      if (typeof outcome !== 'string') return outcome;
      result = outcome;
      if (result === 'victory' && retarget()) result = 'active';
      foe = selected;
      if (result !== 'active') break;
    }
    if (
      result === 'victory' &&
      !state.formation &&
      foe.enemy.kind === 'boss' &&
      foe.enemy.bossId === 'slymok'
    ) {
      rolls.push({ kind: 'split' });
      return splitSlymok(finishRound('active'), rng);
    }
    return checkFocus(golemRound(slumberRound(finishRound(result), rng), rng));
  }

  function labelRolls(start: number) {
    const name = foe.enemy.kind === 'boss' ? bossLogName(foe.enemy.bossId) : foe.enemy.child;
    if (name) for (const roll of rolls.slice(start)) roll.opponent = name;
  }
  function formationFields() {
    return state.formation
      ? {
          enemy: selected.enemy,
          formation: {
            ...state.formation,
            selected: selected.id,
            healed: selected.healed,
            others: foes.filter((o) => o !== selected),
          },
        }
      : {};
  }
  function routBandits() {
    const item = foe.bossEffects.loot;
    if (item) {
      items = { ...items, consumables: { ...items.consumables, [item]: (items.consumables[item] ?? 0) + 1 } };
      stolen = stolen.slice(0, -1);
      foe.bossEffects.loot = undefined;
      rolls.push({ kind: 'banditRecovery', item });
    }
    if (foes.some((other) => other.hp)) {
      for (const guard of foes) guard.hp = 0;
      rolls.push({ kind: 'guardsFlee' });
    }
    selected = foe;
    return false;
  }
  function retarget() {
    if (foe === lord && !foe.hp) return routBandits();
    if (foe.enemy.kind === 'boss' && (isSleeping(state) || foe.enemy.bossId === 'flesh-golem')) {
      selected = foe;
      return false;
    }
    if (selected.hp > 0) return true;
    return focusSurvivor();
  }
  function focusSurvivor() {
    const next = foes.find((o) => o.hp > 0 && o.row === 'front') ?? foes.find((o) => o.hp > 0);
    if (!next) return false;
    selected = next;
    classAction = targetAction(classAction, next);
    initiative = { ...initiative, enemy: next.initiative };
    nextBind = 0;
    return true;
  }
  function takeTurn(actor: ReturnType<typeof actorOrder>[number]) {
    switch (actor.combatant) {
      case 'ally':
        return allyTurn(actor);
      case 'squire':
        return squireTurn();
      case 'hero':
        return heroTurn();
      case 'enemy':
        return enemyTurn();
    }
  }
  function squireTurn(): BattleState['result'] {
    if (!squire?.hp) return 'active';
    if (squire.airborne) {
      delete squire.airborne;
      const damage = Math.min(squire.hp, bossTier());
      squire.hp -= damage;
      rolls.push({ kind: 'landing', target: 'squire', damage, fallen: Number(!squire.hp) });
      return 'active';
    }
    const venom = tickVenom(squire);
    if (venom) {
      const damage = Math.min(squire.hp, venom.stacks);
      squire.hp -= damage;
      rolls.push({
        kind: 'bossVenomTick',
        target: 'squire',
        remaining: venom.remaining,
        damage,
        fallen: Number(!squire.hp),
        absorbed: 0,
        resourceGain: 0,
      });
      if (!squire.hp) {
        delete squire.venom;
        return 'active';
      }
    }
    const harm = tickAcid(squire);
    if (harm) {
      const damage = Math.min(squire.hp, harm.tier);
      squire.hp -= damage;
      rolls.push({
        kind: 'acidHarm',
        target: 'squire',
        damage,
        remaining: harm.remaining,
        fallen: Number(!squire.hp),
      });
      if (!squire.hp) return 'active';
    }
    if (!squire.healed && heroHp * 2 < maxHeroHp) {
      squire.healed = true;
      rolls.push({ kind: 'squireHeal', amount: recover(Math.ceil(maxHeroHp / 5)) });
      return 'active';
    }
    if (foe.bossEffects.burrowed) return 'active';
    const move = chooseSquireMove(squire, rng);
    if (move === 'Cower') {
      rolls.push({ kind: 'cower' });
      return 'active';
    }
    const bravery = move === 'Bravery';
    const roll = rollOpposed(bravery ? squire.attack * 2 : squire.attack, targetDefense(), rng);
    const damage = Math.min(foe.hp, hurtEnemy(roll.damage));
    rolls.push({ kind: 'squireAttack', roll, damage, bravery });
    return foe.hp ? 'active' : 'victory';
  }
  function allyTurn(actor: Parameters<typeof servantTurn>[0]): BattleState['result'] {
    if (!isNecromancer(classAction)) return 'active';
    const { group, unit } = actor;
    if (!unit.hp || !classAction.host.groups.includes(group) || group.units[actor.index] !== unit)
      return 'active';
    if (unit.airborne) {
      delete unit.airborne;
      rolls.push({ kind: 'landing', target: 'death-knight', ...spillDamage({ group, unit }, bossTier()) });
      return 'active';
    }
    // One Harm tick per living group, even if an interrupted item resumes this round.
    if (group.acid?.harm && !rolls.some((r) => r.kind === 'acidHarm' && r.target === group.kind)) {
      const harm = tickAcid(group)!;
      rolls.push({
        kind: 'acidHarm',
        target: group.kind,
        remaining: harm.remaining,
        ...spillDamage({ group, unit }, harm.tier),
      });
    }
    if (group.venom && !rolls.some((e) => e.kind === 'bossVenomTick' && e.target === group.kind)) {
      const venom = tickVenom(group)!;
      rolls.push({
        kind: 'bossVenomTick',
        target: group.kind,
        remaining: venom.remaining,
        absorbed: 0,
        resourceGain: 0,
        ...spillDamage({ group, unit }, venom.stacks),
      });
      if (!group.units.some((u) => u.hp)) delete group.venom;
    }
    if (foe.bossEffects.burrowed || !unit.hp) return 'active';
    const entry = servantTurn(actor, {
      host: classAction.host,
      hero: caster(),
      focus: classAction.concentration,
      hp: heroHp,
      maxHp: maxHeroHp,
      enemyFirst: initiative.enemy.successes > initiative.hero.successes,
      rng,
      defense: targetDefense(),
      hurt: (damage) => Math.min(foe.hp, hurtEnemy(damage)),
      poison: () => addPoison(1, 1),
      pin: () => {
        initiative = {
          ...initiative,
          enemy: { ...initiative.enemy, successes: Math.max(0, initiative.enemy.successes - 2) },
        };
      },
    });
    if (entry) rolls.push(entry);
    return foe.hp ? 'active' : 'victory';
  }
  function resetClassAction(result: BattleState['result']) {
    if (classAction.kind === 'cleric' && classAction.pacts)
      classAction = { ...classAction, pacts: { ...classAction.pacts, ranks: {} } };
    if (classAction.kind === 'cleric' && classAction.path === 'priest')
      classAction = { ...classAction, ward: false, intervention: false };
    if (classAction.kind === 'momentum')
      classAction = {
        ...classAction,
        stacks:
          classAction.blade && result !== 'defeat'
            ? result === 'escaped'
              ? classAction.blade.unspent
              : classAction.stacks
            : 0n,
        ...(classAction.blade && { blade: undefined }),
        currentResources: mode === 'expedition' ? classAction.currentResources : 0,
      };
    if (classAction.kind === 'exploit')
      classAction = {
        ...classAction,
        stacks: 0n,
        stealthed: false,
        ...(classAction.swarm && { swarm: { ...classAction.swarm, blades: 0, envenomed: 0 } }),
        ...(classAction.path === 'scout' && { wolf: false }),
        ...(classAction.path === 'archer' && { pinned: false }),
      };
    if (classAction.kind === 'nuke')
      classAction = {
        ...classAction,
        currentResources: classAction.currentResources + reservedPoints(classAction.slots),
        casting: undefined,
        slots: emptyPreparations(),
        ...(classAction.path === 'abjurer' && { bombs: 0 }),
      };
  }
  function nextOrder(active: boolean, orderChanged: boolean): BattleState['turnOrder'] {
    let nextInitiative = initiative;
    const abjurer = classAction.kind === 'nuke' && classAction.path === 'abjurer';
    if (active && classAction.kind === 'nuke' && classAction.slots.celerity) {
      const hero = initiative.hero;
      const dice = auraDice(classAction.slots.celerity, classAction.concentration, hero.rawInitiative);
      const roll = rollPool(dice, rng);
      nextInitiative = { ...initiative, hero: { ...hero, successes: hero.successes + roll.successes } };
      rolls.push({ kind: 'aura', slot: 'celerity', amount: roll.successes, roll });
    }
    if (active && priority)
      return [
        {
          ...initiative.hero,
          successes: petrifiedPool(initiative.hero.successes, foe.bossEffects.petrification),
        },
        initiative.enemy,
      ];
    return orderChanged || abjurer
      ? rankRound(nextInitiative, active ? nextBind : 0, foe.bossEffects.petrification)
      : state.turnOrder;
  }
  function expireBinds() {
    for (const other of foes) if (other !== selected) other.activeBind = 0;
  }
  function finishRound(result: BattleState['result']): BattleState {
    // A defeated enemy cannot act again. Hold rewards until the debt is settled.
    if (result === 'victory' && raging(classAction)) {
      tickAid();
      result = 'active';
    }
    const preparations =
      classAction.kind === 'nuke' && (result === 'victory' || result === 'escaped')
        ? savedSlots(classAction.slots)
        : undefined;
    if (result !== 'active') resetClassAction(result);
    const active = result === 'active';
    if (active && state.activeBind) rolls.push({ kind: 'bindExpired' });
    const orderChanged =
      initiative !== state.initiative ||
      state.activeBind !== 0 ||
      nextBind !== 0 ||
      foe.bossEffects.petrification !== state.bossEffects.petrification;
    const turnOrder = nextOrder(active, orderChanged);
    expireBinds();
    return {
      ...state,
      ...formationFields(),
      heroHp,
      enemyHp: foe.hp,
      heroPools,
      maxHeroHp,
      items,
      consumed,
      stolen,
      heroPending: false,
      preparations,
      classAction,
      initiative,
      turnOrder,
      activeBind: active ? nextBind : 0,
      effects: active ? { ...effects, ...foe.effects } : {},
      monsterEffects: foe.monsterEffects,
      bossTurns: foe.bossTurns,
      bossEffects: active ? foe.bossEffects : freshBossEffects(),
      lastTurn: rolls.length ? rolls : null,
      result,
    };
  }
}
