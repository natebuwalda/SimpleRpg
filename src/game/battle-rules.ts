import { undergroundOnHeroTurn, needsTarget } from './scorpion';
import { corrodedDefense } from './acid';
import { heroPosition, reachableTargets } from './formation';
import { raging, rageReason } from './rage';
import { pactPower, upkeep } from './cultist';
import { devotionPool } from './devotion';
import { reservedPoints, restConcentration, type StudySlot } from './preparation';
import { classActionReason, validResourceAmount } from './class-combat';
import { readConsumable, type ConsumableId } from './consumables';
import { Consumables } from './consumable-effects';
import { AFFIX_LABELS, isGearAffix, type GearAffix } from './affixes';
import type { BattleClassAction, BattleState, InitiativeResult, TurnOrder } from './types';
import { blockedInside, petrifiedPool, MURK_PENALTY, canAvertEyes } from './boss-combat';
import { CombatCommand, isWolfAttack, resourceName } from './combat-actions';
import { MAX_COMBAT_POOL } from './dice';

function rankInitiative(hero: InitiativeResult, enemyOrder: InitiativeResult): TurnOrder {
  const enemyGoesFirst =
    enemyOrder.successes > hero.successes ||
    (enemyOrder.successes === hero.successes && enemyOrder.rawInitiative > hero.rawInitiative);
  return enemyGoesFirst ? [enemyOrder, hero] : [hero, enemyOrder];
}

export function rankRound({ hero, enemy }: BattleState['initiative'], bind = 0, stacks = 0): TurnOrder {
  return rankInitiative(
    stacks ? { ...hero, successes: petrifiedPool(hero.successes, stacks) } : hero,
    bind ? { ...enemy, successes: Math.max(0, enemy.successes - bind) } : enemy,
  );
}

export function incomingDamage(action: BattleClassAction, incoming: number) {
  const absorbed = action.kind === 'nuke' ? Math.min(incoming, action.slots.shield) : 0;
  const damage = incoming - absorbed;
  const resourceGain = Number(
    damage > 0 && action.kind === 'momentum' && action.currentResources < action.maxResources,
  );
  return { damage, absorbed, resourceGain };
}

export function concentrationAfterHit(current: number, lostHp: number, maxHp: number): number {
  return Math.max(0, current - lostHp / maxHp);
}

export function projectHeroStart({
  heroHp,
  maxHeroHp,
  classAction,
  effects,
  heroPending,
  bossEffects,
}: Pick<BattleState, 'heroHp' | 'maxHeroHp' | 'classAction' | 'effects'> &
  Partial<Pick<BattleState, 'heroPending' | 'bossEffects'>>) {
  const { currentResources } = classAction;
  const concentration = classAction.kind === 'nuke' ? classAction.concentration : undefined;
  if (heroPending) return { hp: heroHp, aid: 0, currentResources, concentration };
  const aid = effects.aid ? Math.min(Math.max(0, maxHeroHp - heroHp), effects.aid.tier) : 0;
  const hp = heroHp + aid;
  const resources = effects.growth
    ? Math.min(availableCapacity(classAction), currentResources + 1)
    : currentResources;
  const ongoing = incomingDamage(
    { ...classAction, currentResources: resources },
    bossEffects?.acid?.harm?.tier ?? bossEffects?.venom?.stacks ?? 0,
  );
  return {
    aid,
    hp: Math.max(classAction.kind === 'cleric' && classAction.intervention ? 1 : 0, hp - ongoing.damage),
    currentResources: resources + ongoing.resourceGain,
    concentration:
      classAction.kind === 'nuke'
        ? restConcentration(
            concentrationAfterHit(classAction.concentration, Math.min(hp, ongoing.damage), maxHeroHp),
            classAction.slots.rest,
          )
        : undefined,
  };
}

export function previewBind(state: BattleState, amount: number): TurnOrder | null {
  return canUseCombatCommand(state, 'bind', amount)
    ? rankRound(state.initiative, amount, state.bossEffects.petrification)
    : null;
}

function weaponAttackReason(state: BattleState) {
  const target = { row: state.enemy.row ?? 'front', hp: state.enemyHp };
  return reachableTargets(heroPosition(state), state.offense, [
    target,
    ...(state.formation?.others ?? []),
  ]).includes(target)
    ? null
    : 'No target in reach.';
}

export function combatCommandUnavailableReason(
  state: BattleState,
  command: CombatCommand,
  amount?: number,
  slot?: StudySlot,
): string | null {
  if (state.result !== 'active') return 'The encounter has ended.';
  const hidden = undergroundOnHeroTurn(state);
  if (command === 'wait') return hidden ? null : 'The target is above ground.';
  if (hidden && needsTarget(command, slot)) return 'The Scorpion is underground.';
  if (command === 'avertEyes')
    return canAvertEyes(state) ? null : 'Only available against an incoming Petrifying Gaze.';
  if (command === 'land') return state.bossEffects.airborne ? null : 'You are already on the ground.';
  if (state.bossEffects.airborne) return 'Airborne. Land first.';
  if (state.bossEffects.swallowed && blockedInside(command)) return 'Fight your way out of Iron Maw first.';
  return groundedCommandReason(state, command, amount, slot);
}
function groundedCommandReason(
  state: BattleState,
  command: CombatCommand,
  amount?: number,
  slot?: StudySlot,
) {
  if (
    state.classAction.kind === 'exploit' &&
    state.classAction.wolf &&
    !isWolfAttack(command) &&
    command !== 'humanForm'
  )
    return 'Return to Human Form first.';
  const action = state.classAction;
  if (raging(action)) {
    const stamina = projectHeroStart(state).currentResources;
    return state.enemyHp && isGearAffix(command)
      ? gearActionReason(state, command, stamina, amount)
      : rageReason(state, command, stamina);
  }
  if (
    command === CombatCommand.Melee &&
    action.kind === 'momentum' &&
    action.blade?.enchantment &&
    !action.stacks
  )
    return 'Release the enchantment to Strike.';
  if (command === 'raiseDead' && !projectHeroStart(state).concentration)
    return 'Restore Concentration with Rest first.';
  if (command === CombatCommand.Run) return null;
  if (command === state.offense) return weaponAttackReason(state);
  const currentResources =
    command === CombatCommand.OpeningPrepare
      ? action.currentResources
      : projectHeroStart(state).currentResources;
  if (isGearAffix(command)) return gearActionReason(state, command, currentResources, amount);
  return classActionReason({ state, command, currentResources, amount, slot });
}
function gearActionReason(state: BattleState, command: GearAffix, currentResources: number, amount?: number) {
  const tier = state.gearActions[command];
  if (!tier) return 'Equip gear that grants this action.';
  if (command === CombatCommand.Growth) return null;
  if (command === CombatCommand.Bind) {
    if (currentResources === 0)
      return 'Bind requires at least one ' + resourceName(state.baseCharacter) + '.';
    const max = Math.min(tier, currentResources);
    return validResourceAmount(amount, max) ? null : `Enter a whole number from 1 to ${max} for Bind.`;
  }
  return currentResources >= tier
    ? null
    : `${AFFIX_LABELS[command]} requires ${tier} ${resourceName(state.baseCharacter)}.`;
}

export function canUseCombatCommand(
  state: BattleState,
  command: CombatCommand,
  amount?: number,
  slot?: StudySlot,
): boolean {
  return combatCommandUnavailableReason(state, command, amount, slot) === null;
}

export function previewOpeningPrepare(state: BattleState): TurnOrder | null {
  if (state.classAction.kind !== 'exploit' || !canUseCombatCommand(state, 'openingPrepare')) return null;
  const { hero, enemy } = state.initiative;
  return rankRound({ hero: { ...hero, successes: hero.successes + 1 }, enemy });
}

function defensePool(action: BattleClassAction, base: number, bonus: number) {
  if (action.kind === 'cleric') return devotionPool(action, base);
  if (action.kind === 'momentum' && action.path === 'guardian') {
    const defense = Math.min(base + 2 * bonus, MAX_COMBAT_POOL);
    return action.squire?.hp === 0 ? Math.floor(defense / 2) : defense;
  }
  return Math.min(
    base + (action.kind === 'momentum' && action.path === 'berserker' ? 0 : bonus),
    MAX_COMBAT_POOL,
  );
}
export function getBattlePools({
  heroPools,
  classAction,
  offense,
  bossEffects,
}: Pick<BattleState, 'heroPools' | 'classAction' | 'offense'> &
  Partial<Pick<BattleState, 'bossEffects'>>): BattleState['heroPools'] {
  const ceiling = BigInt(MAX_COMBAT_POOL);
  const guardian = classAction.kind === 'momentum' && classAction.path === 'guardian';
  const berserker = classAction.kind === 'momentum' && classAction.path === 'berserker';
  const bonus =
    classAction.kind === 'momentum' && classAction.path !== 'spellsword'
      ? Number(classAction.stacks < ceiling ? classAction.stacks : ceiling)
      : 0;
  const attackBonus = guardian
    ? 0
    : berserker
      ? offense === CombatCommand.Melee
        ? (raging(classAction) ? 3 : 2) * bonus
        : 0
      : bonus + (offense === 'magic' ? pactPower(classAction, 'ruin') : 0);
  return {
    attack: Math.max(
      0,
      Math.min(heroPools.attack + attackBonus, MAX_COMBAT_POOL) - (bossEffects?.fog ? MURK_PENALTY : 0),
    ),
    defense: corrodedDefense(defensePool(classAction, heroPools.defense, bonus), bossEffects),
  };
}

export function availableCapacity(action: BattleClassAction): number {
  return action.maxResources - (action.kind === 'nuke' ? reservedPoints(action.slots) : 0);
}

export function itemUnavailableReason(state: BattleState, id: ConsumableId): string | null {
  if (state.result !== 'active') return 'The encounter has ended.';
  if (state.bossEffects.airborne) return 'Airborne. Land first.';
  if (state.classAction.kind === 'exploit' && state.classAction.wolf) return 'Return to Human Form first.';
  const action = state.classAction;
  if (raging(action)) {
    if (state.enemyHp || readConsumable(id)?.kind !== 'health-potion')
      return 'Only Health potions during Come Down.';
    return new Consumables(state.items).unavailableReason(readConsumable(id), {
      hp: state.heroHp - action.debt,
      maxHp: state.maxHeroHp,
      currentResources: action.currentResources,
      availableCapacity: action.maxResources,
    });
  }
  const projected = projectHeroStart(state);
  const book = state.classAction.kind === 'cleric' && state.classAction.pacts;
  return new Consumables(state.items).unavailableReason(readConsumable(id), {
    ...projected,
    hp: Math.max(0, projected.hp - (book ? upkeep(book) : 0)),
    maxHp: state.maxHeroHp,
    availableCapacity: availableCapacity(state.classAction),
  });
}
