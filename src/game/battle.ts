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
import { attackHost, servantTurn } from './undead-combat';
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
  BOAR_CHARGE_DICE,
  MAUL_DICE,
  SLYMOK_DEFENSE_SWING,
  STITCH_HEAL,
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
import { MAX_COMBAT_POOL, rollOpposed, rollPool, type RandomSource } from './dice';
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
    return getBattlePools(this.state);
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
function playRound(
  state: BattleState,
  command: CombatCommand | 'useItem',
  item: ReturnType<typeof readConsumable> | null,
  rng: RandomSource,
  amount: number | undefined,
  mode: 'adventure' | 'expedition',
  slot?: StudySlot,
): BattleState {
  const enemy = state.enemy.stats;
  const affixTier = state.enemy.kind === 'boss' ? 1 : state.enemy.affixTier;
  const affixes = state.enemy.kind === 'boss' ? [] : state.enemy.affixes;
  let bossTurns = state.bossTurns;
  const bossEffects = { ...state.bossEffects };
  const bossId = state.enemy.kind === 'boss' ? state.enemy.bossId : null;
  const monsterEffects = { ...state.monsterEffects };
  const rolls: TurnRolls[number][] = state.heroPending ? [...(state.lastTurn ?? [])] : [];
  const presence = roundPresence(state, rolls, rng);
  const inspiration = Math.max(0, presence),
    fear = Math.max(0, -presence);
  let { heroPools, maxHeroHp, items, consumed, heroHp, enemyHp, classAction, initiative } = state;
  const squire =
    classAction.kind === 'momentum' && classAction.squire ? { ...classAction.squire } : undefined;
  if (classAction.kind === 'momentum' && squire) classAction = { ...classAction, squire };
  if (isNecromancer(classAction)) classAction = { ...classAction, host: structuredClone(classAction.host) };
  const caster = () => withElixir(state.baseCharacter, items.activeElixir);
  const effects: BattleEffects = { ...state.effects };
  const hurtEnemy = (incoming: number) => {
    if (incoming <= 0) return 0;
    const absorbed = monsterEffects.guarded ? Math.min(incoming, affixTier + 1) : 0;
    if (absorbed) {
      monsterEffects.guarded = false;
      rolls.push({ kind: 'monsterGuarded', absorbed });
    }
    const damage = incoming - absorbed;
    enemyHp = Math.max(0, enemyHp - damage);
    if (damage > 0 && enemyHp > 0) {
      if (bossEffects.stitchDamage !== null)
        bossEffects.stitchDamage = Math.min(STITCH_INTERRUPT, bossEffects.stitchDamage + damage);
      if (bossId === 'ogre-hulk' && !bossEffects.chainsBroken && enemyHp * 2 <= enemy.maxHp) {
        bossEffects.chainsBroken = true;
        rolls.push({ kind: 'bossBreakChains' });
      }
      if (monsterEffects.regeneration === 'waiting') monsterEffects.regeneration = 2;
      if (!monsterEffects.frenzied && affixes.includes('frenzied') && enemyHp * 2 <= enemy.maxHp) {
        monsterEffects.frenzied = true;
        rolls.push({ kind: 'monsterFrenzied', bonus: affixTier + 1 });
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
  function targetSquire(attack: number) {
    if (!squire?.hp || !targetsSquire(squire, rng)) return false;
    if (squire.interpose) {
      squire.interpose = false;
      rolls.push({ kind: 'intercept' });
      return false;
    }
    const roll = rollOpposed(attack, squire.defense, rng);
    const damage = Math.min(squire.hp, roll.damage);
    squire.hp -= damage;
    rolls.push({ kind: 'squireHit', roll, damage, fallen: !squire.hp });
    return true;
  }
  const enemyAttack = (bonus = 0, scripted = false) => {
    const pools = bossCombatPools({ enemy: state.enemy, bossEffects });
    const attack = Math.min(
      MAX_COMBAT_POOL,
      pools.attack + bonus + (monsterEffects.frenzied ? affixTier + 1 : 0),
    );
    if (!scripted && targetSquire(attack)) return;
    let reduction = pactPower(classAction, 'dread');
    if (isNecromancer(classAction)) {
      const { host, concentration } = classAction;
      reduction += host.haunt;
      host.haunt = 0;
      const hit = attackHost(host, caster(), concentration, Math.max(0, attack - reduction), rng);
      if (hit) {
        rolls.push(hit);
        return;
      }
    }
    if (classAction.kind === 'nuke' && classAction.slots.enfeeblement) {
      const roll = rollPool(auraDice(classAction.slots.enfeeblement, classAction.concentration), rng);
      reduction = Math.min(attack, roll.successes);
      rolls.push({ kind: 'aura', slot: 'enfeeblement', amount: reduction, roll });
    }
    const roll = rollOpposed(
      Math.max(0, attack - reduction - fear),
      command === 'recklessBlow'
        ? 0
        : getBattlePools({ heroPools, classAction, offense: state.offense }).defense + inspiration,
      rng,
      0,
      state.baseCharacter.specialization === 'champion' ? 'defense' : undefined,
    );
    const { damage, ...hit } = hurtHero(roll.damage);
    rolls.push({ kind: 'attack', attacker: 'enemy', roll, ...hit });
    if (damage > 0 && classAction.kind === 'nuke' && classAction.slots.retribution) {
      const added = classAction.slots.retribution;
      const total = (classAction.bombs ?? 0) + added;
      classAction = { ...classAction, bombs: total };
      rolls.push({ kind: 'arcaneBomb', added, total });
    }
    if (bossId === 'toxic-scorpion' && damage > 0 && heroHp > 0 && !bossEffects.venomApplied) {
      bossEffects.venomApplied = true;
      bossEffects.venomTicks = 2;
      rolls.push({ kind: 'bossVenomApplied' });
    }
  };
  let priority = false;
  let nextBind = 0;
  const tick = (affix: TimedAffix, amount: number) => {
    const effect = effects[affix]!;
    const remaining = effect.remaining - 1;
    if (remaining === 0) delete effects[affix];
    else effects[affix] = { ...effect, remaining };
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
      if (bossEffects.venomTicks) {
        const hit = hurtHero(1, false);
        bossEffects.venomTicks--;
        rolls.push({ kind: 'bossVenomTick', ...hit, remaining: bossEffects.venomTicks });
        if (heroHp === 0) return true;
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
      bossCombatPools({ enemy: state.enemy, bossEffects }).defense -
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
    const pools = getBattlePools({ heroPools, classAction, offense: state.offense, bossEffects });
    const missileDice =
      classAction.kind === 'nuke' && command === CombatCommand.Magic ? classAction.slots.missile : 0;
    const roll = rollOpposed(
      command === CombatCommand.Momentum ? momentumAttackDice(pools.attack) : attackDice(pools, extraDice),
      command === CombatCommand.PiercingShot ? 0 : targetDefense(),
      rng,
      missileDice,
      state.baseCharacter.specialization === 'champion' ? 'attack' : undefined,
    );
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
    const before = enemyHp;
    const absorbed = roll.damage - hurtEnemy(roll.damage);
    rolls.push({
      kind: 'attack',
      attacker: 'hero',
      roll,
      resourceGain,
      stacksAdded,
      ...(absorbed ? { absorbed } : {}),
    });
    const healing = Math.min(
      pactPower(classAction, 'hunger'),
      before - enemyHp,
      Math.max(0, maxHeroHp - heroHp),
    );
    if (healing > 0) {
      heroHp += healing;
      rolls.push({ kind: 'hunger', healing });
    }
    return { successes: roll.attack.successes, damage: before - enemyHp };
  }

  function addPoison(tier: number, count: number) {
    effects.poison = { tier, remaining: 4, stacks: (effects.poison?.stacks ?? 0) + count };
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
    const initialHp = enemyHp;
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
    rolls.push({ kind: 'swarm', attacks, damage: initialHp - enemyHp, poisons, created, consumed });
  }

  function applyAttackConditions(entry: TurnRolls[number]) {
    if (entry.kind === 'envenom' && entry.applied) addPoison(entry.tier, 1);
    if (entry.kind === 'wolfAttack' && entry.success) {
      if (entry.attack === 'savageBite')
        effects.harm = { tier: Math.max(1, effects.harm?.tier ?? 0), remaining: aidAndHarmDuration };
      if (entry.attack === 'pounce') nextBind = 1;
    }
    if (entry.kind === 'bloodlust' && entry.tier)
      effects.harm = { tier: entry.tier, remaining: aidAndHarmDuration };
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
      amount = Math.max(tier, effects.harm?.tier ?? 0);
      effects.harm = { tier: amount, remaining: aidAndHarmDuration };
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
      vulnerable: Boolean(effects.poison || effects.harm || state.activeBind),
      turnOrder: state.turnOrder,
      command,
      amount,
      slot,
      heroHp,
      maxHeroHp,
      initiative: initiative.hero.successes,
      defense: () => bossCombatPools({ enemy: state.enemy, bossEffects }).defense,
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
    if (entry.kind === 'execute') enemyHp = 0;
    if (entry.kind === 'heal' || entry.kind === 'rally' || entry.kind === 'secondWind')
      heroHp += entry.amount;
    if (entry.kind === 'priest') {
      heroHp += entry.healing;
      if (entry.command === 'deliverance') {
        bossEffects.venomTicks = 0;
        bossEffects.fog = false;
        bossEffects.gazeQueued = false;
      }
    }
    if (entry.kind === 'paladinStrike') heroHp += entry.healing;
    if (entry.kind === 'prepare')
      initiative = { ...initiative, hero: { ...initiative.hero, successes: entry.successes } };
    rolls.push(entry);
  }

  function useItem(item: NonNullable<ReturnType<typeof readConsumable>>): BattleState | undefined {
    const use = new Consumables(items).use(item, {
      hp: heroHp - (raging(classAction) ? classAction.debt : 0),
      maxHp: maxHeroHp,
      currentResources: classAction.currentResources,
      availableCapacity: availableCapacity(classAction),
    });
    // Earlier actions in this round can make the chosen item unusable.
    if (!use) {
      return {
        ...state,
        heroHp,
        enemyHp,
        classAction,
        effects,
        monsterEffects,
        bossTurns,
        bossEffects,
        heroPending: true,
        lastTurn: rolls,
      };
    }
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
    else effects[command] = { tier, remaining: duration };
    classAction = { ...classAction, currentResources: classAction.currentResources - cost };
    rolls.push({ kind: 'affixCast', affix: command, cost, duration });
  }
  function settleDebt() {
    if (!raging(classAction)) return;
    const { debt, ...normal } = classAction;
    heroHp = Math.max(0, heroHp - debt);
    classAction = { ...normal, stacks: 0n };
    rolls.push({ kind: 'rageEnd', debt, deathByVictory: !heroHp && !enemyHp });
  }
  function feast() {
    if (!effects.harm) return;
    const { tier, remaining } = effects.harm;
    delete effects.harm;
    rolls.push({ kind: 'bloodFeast', amount: recover(tier * remaining) });
  }
  function comeDown() {
    if (command === 'secondWind' && raging(classAction)) {
      const amount = recover(windValue(maxHeroHp, classAction.stacks));
      rolls.push({ kind: 'secondWind', amount });
    } else if (command === 'bloodFeast') feast();
    else if (command === 'useItem' && item) useItem(item);
    settleDebt();
    return finishRound(heroHp ? 'victory' : 'defeat');
  }
  function rageAttack(attack: 'frenzy' | 'recklessBlow' | 'rampage') {
    if (!raging(classAction)) return;
    if (attack === 'recklessBlow')
      classAction = { ...classAction, currentResources: classAction.currentResources - 1 };
    let damage = heroAttack().damage;
    if (attack === 'frenzy' && enemyHp) damage += heroAttack().damage;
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
    if (bossEffects.fog) {
      bossEffects.fog = false;
      rolls.push({ kind: 'bossFogCleared' });
    }
    if (bossEffects.slymokDefense) {
      bossEffects.slymokDefense = 0;
      rolls.push({ kind: 'bossSlymokDefenseExpired' });
    }
    if (bossEffects.parry) {
      bossEffects.parry = false;
      if (attacked && enemyHp > 0) {
        rolls.push({ kind: 'bossCounter' });
        enemyAttack(0, true);
        return heroHp === 0;
      }
    }
    return false;
  }

  function enemyTurn(): BattleState['result'] {
    const hpBeforeTurn = enemyHp;
    const remaining = monsterEffects.regeneration;
    if (remaining === 1 || remaining === 2) {
      const healed = Math.min(affixTier, enemy.maxHp - enemyHp);
      enemyHp += healed;
      monsterEffects.regeneration = remaining === 2 ? 1 : 0;
      rolls.push({ kind: 'monsterRegenerating', healed, remaining: monsterEffects.regeneration });
    }
    if (classAction.kind === 'nuke' && classAction.slots.immolation) {
      const before = enemyHp;
      const roll = rollPool(auraDice(classAction.slots.immolation, classAction.concentration), rng);
      if (roll.successes) hurtEnemy(1);
      rolls.push({ kind: 'aura', slot: 'immolation', roll, amount: before - enemyHp });
      if (!enemyHp) return 'victory';
    }
    if (effects.harm) {
      const before = enemyHp;
      hurtEnemy(effects.harm.tier);
      tick('harm', before - enemyHp);
      if (enemyHp === 0) return 'victory';
    }
    if (effects.poison) {
      const { tier, remaining, stacks } = effects.poison;
      const roll = rollPool(tier * stacks, rng);
      const before = enemyHp;
      hurtEnemy(roll.successes);
      rolls.push({ kind: 'poison', roll, damage: before - enemyHp, remaining: remaining - 1 });
      if (remaining === 1) delete effects.poison;
      else effects.poison = { tier, stacks, remaining: remaining - 1 };
      if (!enemyHp) return 'victory';
    }
    if (classAction.kind === 'exploit' && classAction.pinned) {
      classAction = { ...classAction, pinned: false };
      rolls.push({ kind: 'pinned' });
      return 'active';
    }
    if (classAction.kind === 'exploit' && classAction.stealthed) {
      const cunning = rollPool(classAction.stealthPool, rng);
      const detection = rollPool(Math.min(enemy.initiative, MAX_COMBAT_POOL), rng);
      const detected = detection.successes >= cunning.successes;
      rolls.push({ kind: 'stealth', cunning, detection, detected });
      if (!detected) return 'active';
    }
    return takeBossOrMonsterAction(hpBeforeTurn);
  }

  function takeBossOrMonsterAction(hpBeforeTurn: number): BattleState['result'] {
    const bossAction = nextBossAction({ enemy: state.enemy, enemyHp, bossTurns, bossEffects }, hpBeforeTurn);
    if (bossAction) bossTurns++;
    switch (bossAction) {
      case 'attack':
      case null:
        break;
      case 'windUp':
        rolls.push({ kind: 'bossWindUp' });
        return 'active';
      case 'murk':
        bossEffects.fog = true;
        rolls.push({ kind: 'bossMurk' });
        return 'active';
      case 'parry':
        bossEffects.parry = true;
        rolls.push({ kind: 'bossParry' });
        return 'active';
      case 'recover':
        rolls.push({ kind: 'bossRecover' });
        return 'active';
      case 'gazeWarning':
        rolls.push({ kind: 'bossGazeWarning' });
        return 'active';
      case 'gaze':
        bossEffects.gazeQueued = true;
        rolls.push({ kind: 'bossGaze' });
        return 'active';
      case 'puffUp':
      case 'deflate':
        bossEffects.slymokDefense = bossAction === 'puffUp' ? SLYMOK_DEFENSE_SWING : -SLYMOK_DEFENSE_SWING;
        rolls.push({ kind: bossAction === 'puffUp' ? 'bossPuffUp' : 'bossDeflate' });
        return 'active';
      case 'stitchPrep':
        bossEffects.stitchUsed = true;
        bossEffects.stitchDamage = 0;
        rolls.push({ kind: 'bossStitchPrep' });
        return 'active';
      case 'stitchHeal': {
        bossEffects.stitchDamage = null;
        const healed = Math.min(STITCH_HEAL, enemy.maxHp - enemyHp);
        enemyHp += healed;
        rolls.push({ kind: 'bossStitchHeal', healed });
        return 'active';
      }
      case 'stitchInterrupted':
        bossEffects.stitchDamage = null;
        rolls.push({ kind: 'bossStitchInterrupted' });
        break;
      case 'maul':
        rolls.push({ kind: 'bossMaul' });
        break;
      case 'charge':
        rolls.push({ kind: 'bossCharge', bonus: BOAR_CHARGE_DICE });
        break;
    }
    enemyAttack(
      bossAction === 'charge' ? BOAR_CHARGE_DICE : bossAction === 'maul' ? MAUL_DICE : 0,
      !!bossAction && bossAction !== 'attack',
    );
    return heroHp === 0 ? 'defeat' : 'active';
  }

  function resolveSpell() {
    if (classAction.kind !== 'nuke' || !classAction.casting) return false;
    const kind = classAction.casting;
    const baseDamage = spellPower(classAction, classAction.concentration);
    const defense = rollPool(bossCombatPools({ enemy: state.enemy, bossEffects }).defense, rng);
    const damage = hurtEnemy(Math.max(0, baseDamage - defense.successes));
    rolls.push({ kind, baseDamage, defense, damage, currentResources: classAction.currentResources });
    classAction = { ...classAction, casting: undefined };
    return enemyHp === 0;
  }
  function heroTurn(): BattleState['result'] | BattleState {
    if (startHeroTurn()) return 'defeat';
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
    const torment = pactPower(classAction, 'torment');
    if (torment && enemyHp > 0) {
      const roll = rollOpposed(torment, targetDefense(), rng);
      rolls.push({ kind: 'torment', roll, damage: hurtEnemy(roll.damage) });
    }
    if (finishHeroTurn()) return 'defeat';
    return enemyHp === 0 ? 'victory' : 'active';
  }
  if (!enemyHp && raging(classAction)) return comeDown();
  let result: BattleState['result'] = 'active';
  for (const actor of actorOrder(state.turnOrder, classAction, caster(), state.heroPending)) {
    const outcome = takeTurn(actor);
    if (typeof outcome !== 'string') return outcome;
    result = outcome;
    if (result !== 'active') break;
  }
  return finishRound(result);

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
    if (!squire.healed && heroHp * 2 < maxHeroHp) {
      squire.healed = true;
      rolls.push({ kind: 'squireHeal', amount: recover(Math.ceil(maxHeroHp / 5)) });
      return 'active';
    }
    const move = chooseSquireMove(squire, rng);
    if (move === 'Cower') {
      rolls.push({ kind: 'cower' });
      return 'active';
    }
    const bravery = move === 'Bravery';
    const roll = rollOpposed(bravery ? squire.attack * 2 : squire.attack, targetDefense(), rng);
    const damage = Math.min(enemyHp, hurtEnemy(roll.damage));
    rolls.push({ kind: 'squireAttack', roll, damage, bravery });
    return enemyHp ? 'active' : 'victory';
  }
  function allyTurn(actor: Parameters<typeof servantTurn>[0]): BattleState['result'] {
    if (!isNecromancer(classAction)) return 'active';
    const entry = servantTurn(actor, {
      host: classAction.host,
      hero: caster(),
      focus: classAction.concentration,
      hp: heroHp,
      maxHp: maxHeroHp,
      enemyFirst: initiative.enemy.successes > initiative.hero.successes,
      rng,
      defense: targetDefense(),
      hurt: (damage) => Math.min(enemyHp, hurtEnemy(damage)),
      poison: () => addPoison(1, 1),
      pin: () => {
        initiative = {
          ...initiative,
          enemy: { ...initiative.enemy, successes: Math.max(0, initiative.enemy.successes - 2) },
        };
      },
    });
    if (entry) rolls.push(entry);
    return enemyHp ? 'active' : 'victory';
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
    if (active && priority) return [initiative.hero, initiative.enemy];
    return orderChanged || abjurer
      ? rankRound(nextInitiative, active ? nextBind : 0, bossEffects.gazeActive)
      : state.turnOrder;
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
    if (active && bossEffects.gazeActive) rolls.push({ kind: 'bossGazeExpired' });
    const orderChanged =
      initiative !== state.initiative ||
      state.activeBind !== 0 ||
      nextBind !== 0 ||
      bossEffects.gazeActive ||
      bossEffects.gazeQueued;
    bossEffects.gazeActive = active && bossEffects.gazeQueued;
    bossEffects.gazeQueued = false;
    const turnOrder = nextOrder(active, orderChanged);
    return {
      ...state,
      heroHp,
      enemyHp,
      heroPools,
      maxHeroHp,
      items,
      consumed,
      heroPending: false,
      preparations,
      classAction,
      initiative,
      turnOrder,
      activeBind: active ? nextBind : 0,
      effects: active ? effects : {},
      monsterEffects,
      bossTurns,
      bossEffects: active ? bossEffects : freshBossEffects(),
      lastTurn: rolls.length ? rolls : null,
      result,
    };
  }
}
