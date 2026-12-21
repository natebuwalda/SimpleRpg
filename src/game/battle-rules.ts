import { readConsumable, type ConsumableId } from './consumables';
import { itemReason } from './consumable-effects';
import { AFFIX_LABELS, isGearAffix } from './affixes';
import type { BattleClassAction, BattleState, InitiativeResult, TurnOrder } from './types';
import { GAZE_PENALTY, MURK_PENALTY, gazeInBindPreview } from './boss-combat';
import { CombatCommand } from './combat-actions';
import { MAX_COMBAT_POOL } from './dice';

function rankInitiative(hero: InitiativeResult, enemyOrder: InitiativeResult): TurnOrder {
  const enemyGoesFirst =
    enemyOrder.successes > hero.successes ||
    (enemyOrder.successes === hero.successes && enemyOrder.rawInitiative > hero.rawInitiative);
  return enemyGoesFirst ? [enemyOrder, hero] : [hero, enemyOrder];
}

export function rankRound({ hero, enemy }: BattleState['initiative'], bind = 0, gaze = false): TurnOrder {
  return rankInitiative(
    gaze ? { ...hero, successes: Math.max(0, hero.successes - GAZE_PENALTY) } : hero,
    bind ? { ...enemy, successes: Math.max(0, enemy.successes - bind) } : enemy,
  );
}

export function incomingDamage(action: BattleClassAction, incoming: number) {
  const absorbed = action.kind === 'nuke' ? Math.min(incoming, action.reservedResources) : 0;
  const damage = incoming - absorbed;
  const resourceGain = Number(
    damage > 0 && action.kind === 'momentum' && action.currentResources < action.maxResources,
  );
  return { damage, absorbed, resourceGain };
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
  if (heroPending) return { hp: heroHp, currentResources };
  const hp = effects.aid ? Math.min(maxHeroHp, heroHp + effects.aid.tier) : heroHp;
  const resources = effects.growth
    ? Math.min(availableCapacity(classAction), currentResources + 1)
    : currentResources;
  const venom = incomingDamage(
    { ...classAction, currentResources: resources },
    bossEffects?.venomTicks ? 1 : 0,
  );
  return { hp: Math.max(0, hp - venom.damage), currentResources: resources + venom.resourceGain };
}

export function previewBind(state: BattleState, amount: number): TurnOrder | null {
  return canUseCombatCommand(state, 'bind', amount)
    ? rankRound(state.initiative, amount, gazeInBindPreview(state))
    : null;
}

function validResourceAmount(amount: number | undefined, maximum: number): boolean {
  return amount !== undefined && Number.isSafeInteger(amount) && amount >= 1 && amount <= maximum;
}

export function combatCommandUnavailableReason(
  state: BattleState,
  command: CombatCommand,
  amount?: number,
): string | null {
  if (state.result !== 'active') return 'The encounter has ended.';
  if (command === CombatCommand.Run || command === state.offense) return null;
  const action = state.classAction;
  const currentResources =
    command === CombatCommand.OpeningPrepare
      ? action.currentResources
      : projectHeroStart(state).currentResources;
  if (isGearAffix(command)) {
    const tier = state.gearActions[command];
    if (!tier) return 'Equip gear that grants this action.';
    if (command === CombatCommand.Growth) return null;
    if (command === CombatCommand.Bind) {
      if (currentResources === 0) return 'Bind requires at least one Resource.';
      const max = Math.min(tier, currentResources);
      return validResourceAmount(amount, max) ? null : `Enter a whole number from 1 to ${max} for Bind.`;
    }
    return currentResources >= tier
      ? null
      : `${AFFIX_LABELS[command]} requires ${tier} ${tier === 1 ? 'Resource' : 'Resources'}.`;
  }
  return action.kind === 'momentum' || action.kind === 'exploit' ? physicalActionReason() : spellReason();

  function physicalActionReason() {
    if (action.kind === 'momentum') {
      if (command === CombatCommand.Momentum) {
        if (!state.meleeWeapon) return 'Momentum requires a Melee weapon.';
        return action.stacks <= BigInt(currentResources)
          ? null
          : 'Momentum costs one Resource per current stack.';
      }
      if (command === CombatCommand.Execute)
        return state.enemyHp < currentResources
          ? null
          : 'Execute requires less target Health than your current Resources.';
    }
    if (action.kind === 'exploit') {
      if (command === CombatCommand.OpeningPrepare && !action.openingPrepareAvailable)
        return 'Opening Prepare is available before the first round.';
      if (command === CombatCommand.Prepare || command === CombatCommand.OpeningPrepare)
        return currentResources > 0 ? null : 'Prepare requires one Resource.';
      if (command === CombatCommand.Exploit) {
        if (state.turnOrder[0].combatant !== 'hero') return 'Exploit requires acting before the target.';
        return action.stacks > 0n ? null : 'Exploit requires at least one stack.';
      }
    }
    return 'This action is unavailable for your class.';
  }
  function spellReason() {
    const { maxResources } = action;
    if (action.kind === 'nuke') {
      if (command === CombatCommand.Nuke)
        return currentResources > 0 ? null : 'Nuke requires one available Resource.';
      if (command === CombatCommand.Study) {
        if (action.reservedResources > 0) return null;
        if (currentResources === 0) return 'Study requires an available Resource.';
        return validResourceAmount(amount, currentResources)
          ? null
          : 'Enter a whole number within your available Resources.';
      }
    }
    if (action.kind === 'cleric') {
      if (command === CombatCommand.Heal)
        return currentResources > 0 ? null : 'Heal requires at least one Resource.';
      if (command === CombatCommand.Smite)
        return currentResources < maxResources ? null : 'Resources are full.';
    }
    return 'This action is unavailable for your class.';
  }
}

export function canUseCombatCommand(state: BattleState, command: CombatCommand, amount?: number): boolean {
  return combatCommandUnavailableReason(state, command, amount) === null;
}

export function previewOpeningPrepare(state: BattleState): TurnOrder | null {
  if (state.classAction.kind !== 'exploit' || !canUseCombatCommand(state, 'openingPrepare')) return null;
  const { hero, enemy } = state.initiative;
  return rankRound({ hero: { ...hero, successes: hero.successes + 1 }, enemy });
}

export function getBattlePools({
  heroPools,
  classAction,
  bossEffects,
}: Pick<BattleState, 'heroPools' | 'classAction'> &
  Partial<Pick<BattleState, 'bossEffects'>>): BattleState['heroPools'] {
  const ceiling = BigInt(MAX_COMBAT_POOL);
  const bonus =
    classAction.kind === 'momentum' ? Number(classAction.stacks < ceiling ? classAction.stacks : ceiling) : 0;
  return {
    attack: Math.max(
      0,
      Math.min(heroPools.attack + bonus, MAX_COMBAT_POOL) - (bossEffects?.fog ? MURK_PENALTY : 0),
    ),
    defense: Math.min(heroPools.defense + bonus, MAX_COMBAT_POOL),
  };
}

export function availableCapacity(action: BattleClassAction): number {
  return action.maxResources - (action.kind === 'nuke' ? action.reservedResources : 0);
}

export function itemUnavailableReason(state: BattleState, id: ConsumableId): string | null {
  if (state.result !== 'active') return 'The encounter has ended.';
  return itemReason(state.items, readConsumable(id), {
    ...projectHeroStart(state),
    maxHp: state.maxHeroHp,
    availableCapacity: availableCapacity(state.classAction),
  });
}
