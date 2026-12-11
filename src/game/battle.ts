import { readConsumable, type ConsumableId } from './consumables';
import { consumeItem, emptyConsumableState, itemReason, withElixir, type ConsumableState } from './consumable-effects';
import { AFFIX_LABELS, isGearAffix, type GearActionTiers } from './affixes';
import type { BattleClassAction, BattleEffects, TimedAffix, BattleBoss, BattleMonster, BattleEnemy, BattleState, Character, Combatant, InitiativeResult, TurnOrder, TurnRolls } from './types';
import { deriveStats } from './character';
import { BOAR_CHARGE_DICE, GAZE_PENALTY, MAUL_DICE, MURK_PENALTY, SLYMOK_DEFENSE_SWING, STITCH_HEAL, STITCH_INTERRUPT, bossCombatPools, freshBossEffects, gazeInBindPreview, nextBossAction } from './boss-combat';
import { commonMonster } from './monster-rarity';
import { CLASS_DEFINITIONS, getCappedCombatStats, getClericPool, getNukeDamage, getStealthPool, startingResources, type CombatCommand, type OffensiveAction } from './combat-actions';
import { MAX_COMBAT_POOL, rollOpposed, rollPool, type RandomSource } from './dice';

function createClassAction(character: Character, stats: ReturnType<typeof deriveStats>, currentResources: number | undefined, mode: 'adventure' | 'expedition'): BattleClassAction {
  const maxResources = stats.resourceCapacity;
  switch (character.classId) {
    case 'warrior': return { kind: 'momentum', stacks: 0n, currentResources: 0, maxResources };
    case 'wizard': return { kind: 'nuke', damage: getNukeDamage(character), reservedResources: 0, currentResources: mode === 'expedition' ? currentResources ?? maxResources : maxResources, maxResources };
    case 'rogue': return {
      kind: 'exploit', stacks: 0n, currentResources: Math.max(1, currentResources ?? 0), maxResources,
      openingPrepareAvailable: true, stealthed: false, stealthPool: getStealthPool(character),
    };
    case 'cleric': return {
      kind: 'cleric', pool: getClericPool(character), smitePool: getClericPool(character, 'smite'), maxHp: stats.maxHp, maxResources,
      currentResources: currentResources ?? startingResources(maxResources),
    };
  }
}

function rankInitiative(hero: InitiativeResult, enemyOrder: InitiativeResult): TurnOrder {
  const enemyGoesFirst = enemyOrder.successes > hero.successes
    || (enemyOrder.successes === hero.successes && enemyOrder.rawInitiative > hero.rawInitiative);
  return enemyGoesFirst ? [enemyOrder, hero] : [hero, enemyOrder];
}

function prepareRogue(action: Extract<BattleClassAction, { kind: 'exploit' }>) {
  return { ...action, currentResources: action.currentResources - 1, openingPrepareAvailable: false, stealthed: true };
}

function rankRound({ hero, enemy }: BattleState['initiative'], bind = 0, gaze = false): TurnOrder {
  return rankInitiative(gaze ? { ...hero, successes: Math.max(0, hero.successes - GAZE_PENALTY) } : hero,
    bind ? { ...enemy, successes: Math.max(0, enemy.successes - bind) } : enemy);
}

function incomingDamage(action: BattleClassAction, incoming: number) {
  const absorbed = action.kind === 'nuke' ? Math.min(incoming, action.reservedResources) : 0;
  const damage = incoming - absorbed;
  const resourceGain = Number(damage > 0 && action.kind === 'momentum' && action.currentResources < action.maxResources);
  return { damage, absorbed, resourceGain };
}

export function projectHeroStart({ heroHp, maxHeroHp, classAction, effects, heroPending, bossEffects }: Pick<BattleState, 'heroHp' | 'maxHeroHp' | 'classAction' | 'effects'> & Partial<Pick<BattleState, 'heroPending' | 'bossEffects'>>) {
  const { currentResources, maxResources } = classAction;
  const reserved = classAction.kind === 'nuke' ? classAction.reservedResources : 0;
  if (heroPending) return { hp: heroHp, currentResources };
  const hp = effects.aid ? Math.min(maxHeroHp, heroHp + effects.aid.tier) : heroHp;
  const resources = effects.growth ? Math.min(maxResources - reserved, currentResources + 1) : currentResources;
  const venom = incomingDamage({ ...classAction, currentResources: resources }, bossEffects?.venomTicks ? 1 : 0);
  return { hp: Math.max(0, hp - venom.damage), currentResources: resources + venom.resourceGain };
}

export function previewBind(state: BattleState, amount: number): TurnOrder | null {
  return canUseCombatCommand(state, 'bind', amount) ? rankRound(state.initiative, amount, gazeInBindPreview(state)) : null;
}

export function createBattle(heroHp: number, baseCharacter: Character, inputEnemy: (Pick<BattleMonster, 'species' | 'stats'> & Partial<BattleMonster>) | BattleBoss, rng: RandomSource = Math.random, currentResources?: number, gearActions: GearActionTiers = {}, items: ConsumableState = emptyConsumableState(), weapon = { offense: CLASS_DEFINITIONS[baseCharacter.classId].offense as OffensiveAction, meleeWeapon: baseCharacter.classId !== 'wizard' }, mode: 'adventure' | 'expedition' = 'adventure'): BattleState {
  const character = withElixir(baseCharacter, items.activeElixir);
  const { offense, meleeWeapon } = weapon;
  const battleEnemy: BattleEnemy = inputEnemy.kind === 'boss' ? inputEnemy
    : { ...commonMonster(inputEnemy.species), affixTier: 1, ...inputEnemy };
  const enemy = battleEnemy.stats;
  const affixes = battleEnemy.kind === 'boss' ? [] : battleEnemy.affixes;
  const swift = battleEnemy.kind !== 'boss' && affixes.includes('swift') ? battleEnemy.affixTier + 1 : 0;
  const rollInitiative = (combatant: Combatant, rawInitiative: number, dice: number): InitiativeResult => ({
    combatant, rawInitiative, successes: rollPool(dice, rng).successes,
  });
  const stats = deriveStats(character);
  const { attack, defense, initiativeDice, rawInitiative } = getCappedCombatStats(character, offense, stats.initiative);
  const hero = rollInitiative('hero', rawInitiative, initiativeDice);
  const enemyOrder = rollInitiative('enemy', enemy.initiative, Math.min(enemy.initiative + swift, MAX_COMBAT_POOL));
  return {
    baseCharacter, items: { ...items, warriorCharge: 0 }, consumed: [], heroPending: false,
    bossTurns: 0, bossEffects: freshBossEffects(),
    monsterEffects: { guarded: affixes.includes('guarded'), frenzied: false,
      regeneration: affixes.includes('regenerating') ? 'waiting' : 0 },
    offense, meleeWeapon, heroHp, enemy: battleEnemy, enemyHp: enemy.maxHp, heroPools: { attack, defense },
    classAction: character.classId === 'warrior'
      ? { kind: 'momentum', stacks: 0n, currentResources: Math.min(stats.resourceCapacity, items.warriorCharge + (mode === 'expedition' ? currentResources ?? 0 : 0)), maxResources: stats.resourceCapacity }
      : createClassAction(character, stats, currentResources, mode),
    turnOrder: rankInitiative(hero, enemyOrder), initiative: { hero, enemy: enemyOrder }, activeBind: 0,
    maxHeroHp: stats.maxHp, gearActions, effects: {}, lastTurn: null, result: 'active',
  };
}

export function combatCommandUnavailableReason(state: BattleState, command: CombatCommand, amount?: number): string | null {
  if (state.result !== 'active') return 'The encounter has ended.';
  if (command === 'run' || command === state.offense) return null;
  const action = state.classAction;
  const currentResources = command === 'openingPrepare' ? action.currentResources : projectHeroStart(state).currentResources;
  const { maxResources } = action;
  if (isGearAffix(command)) {
    const tier = state.gearActions[command];
    if (!tier) return 'Equip gear that grants this action.';
    if (command === 'growth') return null;
    if (command === 'bind') {
      if (currentResources === 0) return 'Bind requires at least one Resource.';
      const max = Math.min(tier, currentResources);
      return amount !== undefined && Number.isSafeInteger(amount) && amount >= 1 && amount <= max
        ? null : `Enter a whole number from 1 to ${max} for Bind.`;
    }
    return currentResources >= tier ? null : `${AFFIX_LABELS[command]} requires ${tier} ${tier === 1 ? 'Resource' : 'Resources'}.`;
  }
  if (action.kind === 'momentum') {
    if (command === 'momentum') {
      if (!state.meleeWeapon) return 'Momentum requires a Melee weapon.';
      return action.stacks <= BigInt(currentResources) ? null : 'Momentum costs one Resource per current stack.';
    }
    if (command === 'execute') return state.enemyHp < currentResources ? null : 'Execute requires less target Health than your current Resources.';
  }
  if (action.kind === 'exploit') {
    if (command === 'openingPrepare' && !action.openingPrepareAvailable) return 'Opening Prepare is available before the first round.';
    if (command === 'prepare' || command === 'openingPrepare') return currentResources > 0 ? null : 'Prepare requires one Resource.';
    if (command === 'exploit') {
      if (state.turnOrder[0].combatant !== 'hero') return 'Exploit requires acting before the target.';
      return action.stacks > 0n ? null : 'Exploit requires at least one stack.';
    }
  }
  if (action.kind === 'nuke') {
    if (command === 'nuke') return currentResources > 0 ? null : 'Nuke requires one available Resource.';
    if (command === 'study') {
      if (action.reservedResources > 0) return null;
      if (currentResources === 0) return 'Study requires an available Resource.';
      return typeof amount === 'number' && Number.isSafeInteger(amount) && amount >= 1 && amount <= currentResources
        ? null : 'Enter a whole number within your available Resources.';
    }
  }
  if (action.kind === 'cleric') {
    if (command === 'heal') return currentResources > 0 ? null : 'Heal requires at least one Resource.';
    if (command === 'smite') return currentResources < maxResources ? null : 'Resources are full.';
  }
  return 'This action is unavailable for your class.';
}

export function canUseCombatCommand(state: BattleState, command: CombatCommand, amount?: number): boolean {
  return combatCommandUnavailableReason(state, command, amount) === null;
}

export function previewOpeningPrepare(state: BattleState): TurnOrder | null {
  if (state.classAction.kind !== 'exploit' || !canUseCombatCommand(state, 'openingPrepare')) return null;
  const { hero, enemy } = state.initiative;
  return rankRound({ hero: { ...hero, successes: hero.successes + 1 }, enemy });
}

export function getBattlePools({ heroPools, classAction, bossEffects }: Pick<BattleState, 'heroPools' | 'classAction'> & Partial<Pick<BattleState, 'bossEffects'>>): BattleState['heroPools'] {
  const ceiling = BigInt(MAX_COMBAT_POOL);
  const bonus = classAction.kind === 'momentum' ? Number(classAction.stacks < ceiling ? classAction.stacks : ceiling) : 0;
  return {
    attack: Math.max(0, Math.min(heroPools.attack + bonus, MAX_COMBAT_POOL) - (bossEffects?.fog ? MURK_PENALTY : 0)),
    defense: Math.min(heroPools.defense + bonus, MAX_COMBAT_POOL),
  };
}

function availableCapacity(action: BattleClassAction): number {
  return action.maxResources - (action.kind === 'nuke' ? action.reservedResources : 0);
}

export function itemUnavailableReason(state: BattleState, id: ConsumableId): string | null {
  if (state.result !== 'active') return 'The encounter has ended.';
  return itemReason(state.items, readConsumable(id), { ...projectHeroStart(state),
    maxHp: state.maxHeroHp, availableCapacity: availableCapacity(state.classAction) });
}

function updateElixirStats(base: Character, items: ConsumableState, action: BattleClassAction, offense: OffensiveAction) {
  const hero = withElixir(base, items.activeElixir);
  const stats = deriveStats(hero);
  const maxResources = stats.resourceCapacity;
  const limited = { ...action, maxResources, currentResources: Math.min(action.currentResources, maxResources) };
  let classAction: BattleClassAction = limited;
  if (limited.kind === 'nuke') {
    const reservedResources = Math.min(limited.reservedResources, maxResources);
    classAction = { ...limited, reservedResources, damage: getNukeDamage(hero),
      currentResources: Math.min(limited.currentResources, maxResources - reservedResources) };
  } else if (limited.kind === 'cleric') {
    classAction = { ...limited, maxHp: stats.maxHp, pool: getClericPool(hero), smitePool: getClericPool(hero, 'smite') };
  } else if (limited.kind === 'exploit') {
    classAction = { ...limited, stealthPool: getStealthPool(hero) };
  }
  return { stats, classAction, pools: getCappedCombatStats(hero, offense, stats.initiative) };
}

export function resolveTurn(state: BattleState, action: CombatCommand | { type: 'useItem'; item: ConsumableId }, rng: RandomSource = Math.random, amount?: number, mode: 'adventure' | 'expedition' = 'adventure'): BattleState {
  const command = typeof action === 'string' ? action : action.type;
  const item = typeof action === 'string' ? null : readConsumable(action.item);
  if (command === 'useItem' ? !item || itemUnavailableReason(state, item.id) : !canUseCombatCommand(state, command, amount)) return state;
  if (command === 'openingPrepare' && state.classAction.kind === 'exploit') {
    const classAction = prepareRogue(state.classAction);
    const { hero, enemy } = state.initiative;
    const successes = hero.successes + 1;
    const initiative = { hero: { ...hero, successes }, enemy };
    return {
      ...state, classAction, initiative, turnOrder: rankRound(initiative),
      lastTurn: [{ kind: 'openingPrepare', successes, currentResources: classAction.currentResources }],
    };
  }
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
      if (bossEffects.stitchDamage !== null) bossEffects.stitchDamage = Math.min(STITCH_INTERRUPT, bossEffects.stitchDamage + damage);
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
    if (hit.resourceGain) classAction = { ...classAction, currentResources: classAction.currentResources + hit.resourceGain };
    return hit;
  };
  const enemyAttack = (bonus = 0) => {
    const pools = bossCombatPools({ enemy: state.enemy, bossEffects });
    const attack = Math.min(MAX_COMBAT_POOL, pools.attack + bonus + (monsterEffects.frenzied ? affixTier + 1 : 0));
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
  if (classAction.kind === 'exploit' && classAction.openingPrepareAvailable) classAction = { ...classAction, openingPrepareAvailable: false };
  let result: BattleState['result'] = 'active';
  const order = state.heroPending ? [initiative.hero] : state.turnOrder;
  for (const { combatant } of order) {
    if (combatant === 'hero') {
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
          if (heroHp === 0) {
            result = 'defeat';
            break;
          }
        }
      }
      if (command === 'run') {
        result = 'escaped';
        break;
      }
      if (command === 'useItem' && item) {
        const values = { hp: heroHp, maxHp: maxHeroHp, currentResources: classAction.currentResources, availableCapacity: availableCapacity(classAction) };
        if (itemReason(items, item, values)) {
          return { ...state, heroHp, enemyHp, classAction, effects, monsterEffects, bossTurns, bossEffects, heroPending: true, lastTurn: rolls };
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
          initiative = { ...initiative, hero: { ...initiative.hero, rawInitiative: updated.stats.initiative } };
        }
        rolls.push({ kind: 'itemUsed', item: item.id, amount: applied });
      } else if (isGearAffix(command)) {
        const tier = state.gearActions[command]!;
        const cost = command === 'growth' ? 0 : command === 'bind' ? amount! : tier;
        const duration = command === 'bind' ? 1 : command === 'growth' ? tier : 2;
        if (command === 'bind') nextBind = cost;
        else effects[command] = { tier, remaining: duration };
        classAction = { ...classAction, currentResources: classAction.currentResources - cost };
        rolls.push({ kind: 'affixCast', affix: command, cost, duration });
      } else if (command === 'execute') {
        enemyHp = 0;
        rolls.push({ kind: 'execute' });
      } else if (command === 'momentum' && classAction.kind === 'momentum') {
        const cost = Number(classAction.stacks);
        classAction = { ...classAction, stacks: classAction.stacks + 1n, currentResources: classAction.currentResources - cost };
        rolls.push({ kind: 'momentum', stacks: classAction.stacks, currentResources: classAction.currentResources, cost });
      } else if (command === 'exploit' && classAction.kind === 'exploit') {
        const { stacks, currentResources, maxResources } = classAction;
        const space = BigInt(maxResources - currentResources);
        const resourceGain = Number(stacks < space ? stacks : space);
        const balance = currentResources + resourceGain;
        classAction = { ...classAction, stacks: 0n, currentResources: balance, stealthed: false };
        const damage = hurtEnemy(balance);
        rolls.push({ kind: 'exploit', damage, stacks, resourceGain, currentResources: balance });
      } else if (command === 'prepare' && classAction.kind === 'exploit') {
        const successes = initiative.hero.successes + 1;
        initiative = { ...initiative, hero: { ...initiative.hero, successes } };
        classAction = prepareRogue(classAction);
        rolls.push({ kind: 'prepare', successes, currentResources: classAction.currentResources });
      } else if (command === 'study' && classAction.kind === 'nuke') {
        const released = classAction.reservedResources;
        const reservedResources = released > 0 ? 0 : amount!;
        classAction = { ...classAction, reservedResources, currentResources: classAction.currentResources + released - reservedResources };
        rolls.push({ kind: 'study', reservedResources, released, currentResources: classAction.currentResources });
      } else if (command === 'nuke' && classAction.kind === 'nuke') {
        const baseDamage = classAction.damage;
        const defense = rollPool(bossCombatPools({ enemy: state.enemy, bossEffects }).defense, rng);
        const damage = hurtEnemy(Math.max(0, baseDamage - defense.successes));
        classAction = { ...classAction, currentResources: classAction.currentResources - 1 };
        rolls.push({ kind: 'nuke', baseDamage, defense, damage, currentResources: classAction.currentResources });
      } else if ((command === 'heal' || command === 'smite') && classAction.kind === 'cleric') {
        const roll = rollPool(command === 'heal' ? classAction.pool : classAction.smitePool, rng);
        const { currentResources, maxResources, maxHp } = classAction;
        let amount = command === 'heal'
          ? Math.min(roll.successes, currentResources, maxHp - heroHp)
          : Math.min(roll.successes, maxResources - currentResources);
        if (command === 'heal') heroHp += amount;
        else amount = hurtEnemy(amount);
        classAction = { ...classAction, currentResources: currentResources + (command === 'heal' ? -1 : 1) };
        rolls.push({ kind: command, roll, amount, currentResources: classAction.currentResources });
      } else {
        const pools = getBattlePools({ heroPools, classAction, bossEffects });
        const roll = rollOpposed(pools.attack, bossCombatPools({ enemy: state.enemy, bossEffects }).defense, rng);
        const resourceGain = command === 'melee' && classAction.kind === 'momentum' && classAction.currentResources < classAction.maxResources ? 1 : 0;
        const stacksAdded = classAction.kind === 'exploit' ? 1 : 0;
        if (resourceGain) classAction = { ...classAction, currentResources: classAction.currentResources + resourceGain };
        if (classAction.kind === 'exploit') classAction = { ...classAction, stacks: classAction.stacks + 1n, stealthed: false };
        const absorbed = roll.damage - hurtEnemy(roll.damage);
        rolls.push({ kind: 'attack', attacker: 'hero', roll, resourceGain, stacksAdded, ...(absorbed ? { absorbed } : {}) });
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
        if (command === state.offense && enemyHp > 0) {
          rolls.push({ kind: 'bossCounter' });
          enemyAttack();
          if (heroHp === 0) {
            result = 'defeat';
            break;
          }
        }
      }
      if (enemyHp === 0) {
        result = 'victory';
        break;
      }
    } else {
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
        if (enemyHp === 0) {
          result = 'victory';
          break;
        }
      }
      if (classAction.kind === 'exploit' && classAction.stealthed) {
        const cunning = rollPool(classAction.stealthPool, rng);
        const detection = rollPool(Math.min(enemy.initiative, MAX_COMBAT_POOL), rng);
        const detected = detection.successes >= cunning.successes;
        rolls.push({ kind: 'stealth', cunning, detection, detected });
        if (!detected) continue;
      }
      let bossAction = nextBossAction({ enemy: state.enemy, enemyHp, bossTurns, bossEffects });
      if (bossAction === 'stitchPrep' && hpBeforeTurn * 2 > enemy.maxHp) bossAction = 'attack';
      if (bossAction) bossTurns++;
      switch (bossAction) {
        case 'windUp': rolls.push({ kind: 'bossWindUp' }); continue;
        case 'murk': bossEffects.fog = true; rolls.push({ kind: 'bossMurk' }); continue;
        case 'parry': bossEffects.parry = true; rolls.push({ kind: 'bossParry' }); continue;
        case 'recover': rolls.push({ kind: 'bossRecover' }); continue;
        case 'gazeWarning': rolls.push({ kind: 'bossGazeWarning' }); continue;
        case 'gaze': bossEffects.gazeQueued = true; rolls.push({ kind: 'bossGaze' }); continue;
        case 'puffUp':
        case 'deflate':
          bossEffects.slymokDefense = bossAction === 'puffUp' ? SLYMOK_DEFENSE_SWING : -SLYMOK_DEFENSE_SWING;
          rolls.push({ kind: bossAction === 'puffUp' ? 'bossPuffUp' : 'bossDeflate' });
          continue;
        case 'stitchPrep':
          bossEffects.stitchUsed = true;
          bossEffects.stitchDamage = 0;
          rolls.push({ kind: 'bossStitchPrep' });
          continue;
        case 'stitchHeal': {
          bossEffects.stitchDamage = null;
          const healed = Math.min(STITCH_HEAL, enemy.maxHp - enemyHp);
          enemyHp += healed;
          rolls.push({ kind: 'bossStitchHeal', healed });
          continue;
        }
        case 'stitchInterrupted': bossEffects.stitchDamage = null; rolls.push({ kind: 'bossStitchInterrupted' }); break;
        case 'maul': rolls.push({ kind: 'bossMaul' }); break;
        case 'charge': rolls.push({ kind: 'bossCharge', bonus: BOAR_CHARGE_DICE }); break;
      }
      enemyAttack(bossAction === 'charge' ? BOAR_CHARGE_DICE : bossAction === 'maul' ? MAUL_DICE : 0);
      if (heroHp === 0) {
        result = 'defeat';
        break;
      }
    }
  }
  if (result !== 'active') {
    if (classAction.kind === 'momentum') classAction = { ...classAction, stacks: 0n, currentResources: mode === 'expedition' ? classAction.currentResources : 0 };
    if (classAction.kind === 'exploit') classAction = { ...classAction, stacks: 0n, stealthed: false };
    if (classAction.kind === 'nuke') classAction = { ...classAction, reservedResources: 0 };
  }
  const active = result === 'active';
  if (active && state.activeBind) rolls.push({ kind: 'bindExpired' });
  if (active && bossEffects.gazeActive) rolls.push({ kind: 'bossGazeExpired' });
  const orderChanged = initiative !== state.initiative || state.activeBind !== 0 || nextBind !== 0
    || bossEffects.gazeActive || bossEffects.gazeQueued;
  bossEffects.gazeActive = active && bossEffects.gazeQueued;
  bossEffects.gazeQueued = false;
  const turnOrder = orderChanged ? rankRound(initiative, active ? nextBind : 0, bossEffects.gazeActive) : state.turnOrder;
  return {
    ...state, heroHp, enemyHp, heroPools, maxHeroHp, items, consumed, heroPending: false, classAction, initiative, turnOrder, activeBind: active ? nextBind : 0,
    effects: active ? effects : {}, monsterEffects, bossTurns, bossEffects: active ? bossEffects : freshBossEffects(), lastTurn: rolls.length ? rolls : null, result,
  };
}
