import { Character } from './character';
import { readConsumable, type ConsumableId } from './consumables';
import { consumeItem, itemReason, withElixir, type ConsumableState } from './consumable-effects';
import { isGearAffix } from './affixes';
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
  getNukeDamage,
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
  itemUnavailableReason,
  projectHeroStart,
  rankRound,
} from './battle-rules';

export { createBattle } from './battle-setup';

function prepareRogue(action: Extract<BattleClassAction, { kind: 'exploit' }>) {
  return {
    ...action,
    currentResources: action.currentResources - 1,
    openingPrepareAvailable: false,
    stealthed: true,
  };
}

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
    const reservedResources = Math.min(limited.reservedResources, maxResources);
    classAction = {
      ...limited,
      reservedResources,
      damage: getNukeDamage(hero),
      currentResources: Math.min(limited.currentResources, maxResources - reservedResources),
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
  rng?: RandomSource;
  amount?: number;
  mode?: 'adventure' | 'expedition';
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
  unavailableReason(command: CombatCommand, amount?: number) {
    return combatCommandUnavailableReason(this.state, command, amount);
  }
  canUse(command: CombatCommand, amount?: number) {
    return canUseCombatCommand(this.state, command, amount);
  }
  itemUnavailableReason(id: ConsumableId) {
    return itemUnavailableReason(this.state, id);
  }

  resolveTurn(
    action: CombatCommand | { type: 'useItem'; item: ConsumableId },
    { rng = Math.random, amount, mode = 'adventure' }: TurnOptions = {},
  ): BattleState {
    const { state } = this;

    const command = typeof action === 'string' ? action : action.type;
    const item = typeof action === 'string' ? null : readConsumable(action.item);
    if (command === 'useItem' ? !item || this.itemUnavailableReason(item.id) : !this.canUse(command, amount))
      return state;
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
    return playRound(state, command, item, rng, amount, mode);
  }
}

function playRound(
  state: BattleState,
  command: CombatCommand | 'useItem',
  item: ReturnType<typeof readConsumable> | null,
  rng: RandomSource,
  amount: number | undefined,
  mode: 'adventure' | 'expedition',
): BattleState {
  const enemy = state.enemy.stats;
  const affixTier = state.enemy.kind === 'boss' ? 1 : state.enemy.affixTier;
  const affixes = state.enemy.kind === 'boss' ? [] : state.enemy.affixes;
  let bossTurns = state.bossTurns;
  const bossEffects = { ...state.bossEffects };
  const bossId = state.enemy.kind === 'boss' ? state.enemy.bossId : null;
  const monsterEffects = { ...state.monsterEffects };
  const rolls: TurnRolls[number][] = state.heroPending ? [...(state.lastTurn ?? [])] : [];
  let { heroPools, maxHeroHp, items, consumed, heroHp, enemyHp, classAction, initiative } = state;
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
  const hurtHero = (incoming: number) => {
    const hit = incomingDamage(classAction, incoming);
    heroHp = Math.max(0, heroHp - hit.damage);
    if (hit.resourceGain)
      classAction = { ...classAction, currentResources: classAction.currentResources + hit.resourceGain };
    return hit;
  };
  const enemyAttack = (bonus = 0) => {
    const pools = bossCombatPools({ enemy: state.enemy, bossEffects });
    const attack = Math.min(
      MAX_COMBAT_POOL,
      pools.attack + bonus + (monsterEffects.frenzied ? affixTier + 1 : 0),
    );
    const roll = rollOpposed(attack, getBattlePools({ heroPools, classAction }).defense, rng);
    const { damage, absorbed, resourceGain } = hurtHero(roll.damage);
    rolls.push({ kind: 'attack', attacker: 'enemy', roll, absorbed, resourceGain });
    if (bossId === 'toxic-scorpion' && damage > 0 && heroHp > 0 && !bossEffects.venomApplied) {
      bossEffects.venomApplied = true;
      bossEffects.venomTicks = 2;
      rolls.push({ kind: 'bossVenomApplied' });
    }
  };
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
  function startHeroTurn() {
    if (!state.heroPending) {
      const projected = projectHeroStart({ heroHp, maxHeroHp, classAction, effects });
      if (effects.aid) tick('aid', projected.hp - heroHp);
      if (effects.growth) tick('growth', projected.currentResources - classAction.currentResources);
      heroHp = projected.hp;
      classAction = { ...classAction, currentResources: projected.currentResources };
      if (bossEffects.venomTicks) {
        const hit = hurtHero(1);
        bossEffects.venomTicks--;
        rolls.push({ kind: 'bossVenomTick', ...hit, remaining: bossEffects.venomTicks });
        return heroHp === 0;
      }
    }
    return false;
  }

  function heroAttack() {
    const pools = getBattlePools({ heroPools, classAction, bossEffects });
    const roll = rollOpposed(pools.attack, bossCombatPools({ enemy: state.enemy, bossEffects }).defense, rng);
    const resourceGain =
      command === CombatCommand.Melee &&
      classAction.kind === 'momentum' &&
      classAction.currentResources < classAction.maxResources
        ? 1
        : 0;
    const stacksAdded = classAction.kind === 'exploit' ? 1 : 0;
    if (resourceGain)
      classAction = { ...classAction, currentResources: classAction.currentResources + resourceGain };
    if (classAction.kind === 'exploit')
      classAction = { ...classAction, stacks: classAction.stacks + 1n, stealthed: false };
    const absorbed = roll.damage - hurtEnemy(roll.damage);
    rolls.push({
      kind: 'attack',
      attacker: 'hero',
      roll,
      resourceGain,
      stacksAdded,
      ...(absorbed ? { absorbed } : {}),
    });
  }

  function castSpellOrAttack() {
    if (command === CombatCommand.Study && classAction.kind === 'nuke') {
      const released = classAction.reservedResources;
      const reservedResources = released > 0 ? 0 : amount!;
      classAction = {
        ...classAction,
        reservedResources,
        currentResources: classAction.currentResources + released - reservedResources,
      };
      rolls.push({
        kind: 'study',
        reservedResources,
        released,
        currentResources: classAction.currentResources,
      });
    } else if (command === CombatCommand.Nuke && classAction.kind === 'nuke') {
      const baseDamage = classAction.damage;
      const defense = rollPool(bossCombatPools({ enemy: state.enemy, bossEffects }).defense, rng);
      const damage = hurtEnemy(Math.max(0, baseDamage - defense.successes));
      classAction = { ...classAction, currentResources: classAction.currentResources - 1 };
      rolls.push({
        kind: 'nuke',
        baseDamage,
        defense,
        damage,
        currentResources: classAction.currentResources,
      });
    } else if (
      (command === CombatCommand.Heal || command === CombatCommand.Smite) &&
      classAction.kind === 'cleric'
    ) {
      const roll = rollPool(command === CombatCommand.Heal ? classAction.pool : classAction.smitePool, rng);
      const { currentResources, maxResources, maxHp } = classAction;
      let amount =
        command === CombatCommand.Heal
          ? Math.min(roll.successes, currentResources, maxHp - heroHp)
          : Math.min(roll.successes, maxResources - currentResources);
      if (command === CombatCommand.Heal) heroHp += amount;
      else amount = hurtEnemy(amount);
      classAction = {
        ...classAction,
        currentResources: currentResources + (command === CombatCommand.Heal ? -1 : 1),
      };
      rolls.push({ kind: command, roll, amount, currentResources: classAction.currentResources });
    } else {
      heroAttack();
    }
  }

  function performHeroAction(): BattleState | undefined {
    if (command === 'useItem' && item) {
      const values = {
        hp: heroHp,
        maxHp: maxHeroHp,
        currentResources: classAction.currentResources,
        availableCapacity: availableCapacity(classAction),
      };
      if (itemReason(items, item, values)) {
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
      items = consumeItem(items, item)!;
      consumed = [...consumed, item.id];
      let applied: number = item.amount;
      if (item.kind === 'health-potion') {
        applied = Math.min(applied, maxHeroHp - heroHp);
        heroHp += applied;
      } else if (item.kind === 'resource-potion') {
        applied = Math.min(applied, values.availableCapacity - values.currentResources);
        classAction = { ...classAction, currentResources: values.currentResources + applied };
      } else {
        const updated = updateElixirStats(state.baseCharacter, items, classAction, state.offense);
        maxHeroHp = updated.stats.maxHp;
        heroHp = Math.min(heroHp, maxHeroHp);
        heroPools = { attack: updated.pools.attack, defense: updated.pools.defense };
        classAction = updated.classAction;
        initiative = {
          ...initiative,
          hero: { ...initiative.hero, rawInitiative: updated.stats.initiative },
        };
      }
      rolls.push({ kind: 'itemUsed', item: item.id, amount: applied });
    } else if (isGearAffix(command)) {
      const tier = state.gearActions[command]!;
      const cost = command === CombatCommand.Growth ? 0 : command === CombatCommand.Bind ? amount! : tier;
      const duration = command === CombatCommand.Bind ? 1 : command === CombatCommand.Growth ? tier : 2;
      if (command === CombatCommand.Bind) nextBind = cost;
      else effects[command] = { tier, remaining: duration };
      classAction = { ...classAction, currentResources: classAction.currentResources - cost };
      rolls.push({ kind: 'affixCast', affix: command, cost, duration });
    } else if (command === CombatCommand.Execute) {
      enemyHp = 0;
      rolls.push({ kind: 'execute' });
    } else if (command === CombatCommand.Momentum && classAction.kind === 'momentum') {
      const cost = Number(classAction.stacks);
      classAction = {
        ...classAction,
        stacks: classAction.stacks + 1n,
        currentResources: classAction.currentResources - cost,
      };
      rolls.push({
        kind: 'momentum',
        stacks: classAction.stacks,
        currentResources: classAction.currentResources,
        cost,
      });
    } else if (command === CombatCommand.Exploit && classAction.kind === 'exploit') {
      const { stacks, currentResources, maxResources } = classAction;
      const space = BigInt(maxResources - currentResources);
      const resourceGain = Number(stacks < space ? stacks : space);
      const balance = currentResources + resourceGain;
      classAction = { ...classAction, stacks: 0n, currentResources: balance, stealthed: false };
      const damage = hurtEnemy(balance);
      rolls.push({ kind: 'exploit', damage, stacks, resourceGain, currentResources: balance });
    } else if (command === CombatCommand.Prepare && classAction.kind === 'exploit') {
      const successes = initiative.hero.successes + 1;
      initiative = { ...initiative, hero: { ...initiative.hero, successes } };
      classAction = prepareRogue(classAction);
      rolls.push({ kind: 'prepare', successes, currentResources: classAction.currentResources });
    } else castSpellOrAttack();
    return undefined;
  }

  function finishHeroTurn() {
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
      if (command === state.offense && enemyHp > 0) {
        rolls.push({ kind: 'bossCounter' });
        enemyAttack();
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
    if (effects.harm) {
      const before = enemyHp;
      hurtEnemy(effects.harm.tier);
      tick('harm', before - enemyHp);
      if (enemyHp === 0) return 'victory';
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
    let bossAction = nextBossAction({ enemy: state.enemy, enemyHp, bossTurns, bossEffects });
    if (bossAction === 'stitchPrep' && hpBeforeTurn * 2 > enemy.maxHp) bossAction = 'attack';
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
    enemyAttack(bossAction === 'charge' ? BOAR_CHARGE_DICE : bossAction === 'maul' ? MAUL_DICE : 0);
    return heroHp === 0 ? 'defeat' : 'active';
  }

  function heroTurn(): BattleState['result'] | BattleState {
    if (startHeroTurn()) return 'defeat';
    if (command === CombatCommand.Run) return 'escaped';
    const pending = performHeroAction();
    if (pending) return pending;
    if (finishHeroTurn()) return 'defeat';
    return enemyHp === 0 ? 'victory' : 'active';
  }
  let result: BattleState['result'] = 'active';
  const order = state.heroPending ? [initiative.hero] : state.turnOrder;
  for (const { combatant } of order) {
    const outcome = combatant === 'hero' ? heroTurn() : enemyTurn();
    if (typeof outcome !== 'string') return outcome;
    result = outcome;
    if (result !== 'active') break;
  }
  return finishRound(result);

  function resetClassAction() {
    if (classAction.kind === 'momentum')
      classAction = {
        ...classAction,
        stacks: 0n,
        currentResources: mode === 'expedition' ? classAction.currentResources : 0,
      };
    if (classAction.kind === 'exploit') classAction = { ...classAction, stacks: 0n, stealthed: false };
    if (classAction.kind === 'nuke') classAction = { ...classAction, reservedResources: 0 };
  }
  function finishRound(result: BattleState['result']): BattleState {
    if (result !== 'active') resetClassAction();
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
    const turnOrder = orderChanged
      ? rankRound(initiative, active ? nextBind : 0, bossEffects.gazeActive)
      : state.turnOrder;
    return {
      ...state,
      heroHp,
      enemyHp,
      heroPools,
      maxHeroHp,
      items,
      consumed,
      heroPending: false,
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
