import { Character, type CharacterData } from './character';
import {
  readConsumable,
  type ActiveElixir,
  type ConsumableId,
  type ConsumableInventory,
} from './consumables';
import { equippedCharacter } from './gear';
import type { Checkpoint, EncounterId } from './types';

export type ConsumableState = {
  consumables: ConsumableInventory;
  activeElixir: ActiveElixir | null;
  overextended: number;
  warriorCharge: number;
};
export type EncounterSettlement = {
  encounterId: EncounterId;
  result: 'victory' | 'escaped' | 'defeat';
  used: readonly ConsumableId[];
};

export function emptyConsumableState(): ConsumableState {
  return { consumables: {}, activeElixir: null, overextended: 0, warriorCharge: 0 };
}

export function consumableState({
  consumables,
  activeElixir,
  overextended,
  warriorCharge,
}: ConsumableState): ConsumableState {
  return { consumables, activeElixir, overextended, warriorCharge };
}

export function withElixir(character: CharacterData, elixir: ActiveElixir | null): CharacterData {
  const item = elixir && readConsumable(elixir.item);
  if (item?.kind !== 'elixir') return character;
  const attributes = { ...character.attributes };
  attributes[item.attribute] += item.amount;
  return { ...character, attributes };
}

export function adventureCharacter(
  checkpoint: Pick<Checkpoint, 'character' | 'progression' | 'equipment' | 'activeElixir'>,
): CharacterData {
  return withElixir(equippedCharacter(checkpoint), checkpoint.activeElixir);
}

export function clampConsumableCaps(checkpoint: Checkpoint): Checkpoint {
  const { maxHp, resourceCapacity } = new Character(adventureCharacter(checkpoint)).stats;
  const { currentResources } = checkpoint;
  return {
    ...checkpoint,
    hp: Math.min(checkpoint.hp, maxHp),
    warriorCharge: Math.min(checkpoint.warriorCharge, resourceCapacity),
    ...(currentResources === undefined
      ? {}
      : { currentResources: Math.min(currentResources, resourceCapacity) }),
  };
}

type Item = NonNullable<ReturnType<typeof readConsumable>>;
type ItemValues = { hp: number; maxHp: number; currentResources: number; availableCapacity: number };

export function itemReason(state: ConsumableState, item: Item | null, values: ItemValues): string | null {
  if (!item || !state.consumables[item.id]) return 'You have none of this item.';
  if (item.kind === 'health-potion' && values.hp >= values.maxHp) return 'Health is full.';
  if (item.kind === 'resource-potion') {
    if (state.overextended > 0) return 'Overextended blocks Resource Potions.';
    if (values.currentResources >= values.availableCapacity) return 'Available Resources are full.';
  }
  return null;
}

export function consumeItem(state: ConsumableState, item: Item): ConsumableState | null {
  const count = state.consumables[item.id] ?? 0;
  if (count < 1 || (item.kind === 'resource-potion' && state.overextended > 0)) return null;
  const consumables = { ...state.consumables };
  if (count === 1) delete consumables[item.id];
  else consumables[item.id] = count - 1;
  return {
    ...state,
    consumables,
    activeElixir: item.kind === 'elixir' ? { item: item.id, remaining: item.victories } : state.activeElixir,
    overextended: item.kind === 'resource-potion' ? item.victories : state.overextended,
  };
}

function explorationItemValues(checkpoint: Checkpoint, expedition: boolean): ItemValues {
  const { maxHp, resourceCapacity } = new Character(adventureCharacter(checkpoint)).stats;
  const type = checkpoint.character.classId;
  return {
    hp: checkpoint.hp,
    maxHp,
    availableCapacity: resourceCapacity,
    currentResources:
      type === 'warrior'
        ? checkpoint.warriorCharge
        : type === 'wizard' && !expedition
          ? resourceCapacity
          : (checkpoint.currentResources ?? 0),
  };
}

export function explorationItemReason(
  checkpoint: Checkpoint,
  id: ConsumableId,
  expedition = false,
): string | null {
  return itemReason(checkpoint, readConsumable(id), explorationItemValues(checkpoint, expedition));
}

export function applyExplorationItem(
  checkpoint: Checkpoint,
  id: ConsumableId,
  expedition = false,
): Checkpoint | null {
  const item = readConsumable(id);
  const values = explorationItemValues(checkpoint, expedition);
  if (!item || itemReason(checkpoint, item, values)) return null;
  const next = { ...checkpoint, ...consumeItem(consumableState(checkpoint), item)! };
  if (item.kind === 'health-potion') return { ...next, hp: Math.min(values.maxHp, values.hp + item.amount) };
  if (item.kind === 'resource-potion') {
    const resources = Math.min(values.availableCapacity, values.currentResources + item.amount);
    return checkpoint.character.classId === 'warrior'
      ? { ...next, warriorCharge: resources }
      : { ...next, currentResources: resources };
  }
  return clampConsumableCaps(next);
}

export function finishConsumableEncounter(
  state: ConsumableState,
  { result, used }: EncounterSettlement,
): ConsumableState {
  const next = consumableState(state);
  next.warriorCharge = 0;
  if (result === 'defeat') next.overextended = 0;
  if (result === 'victory') {
    const elixir = next.activeElixir;
    if (elixir)
      next.activeElixir = elixir.remaining > 1 ? { ...elixir, remaining: elixir.remaining - 1 } : null;
    if (next.overextended && !used.some((id) => readConsumable(id)?.kind === 'resource-potion'))
      next.overextended--;
  }
  return next;
}
