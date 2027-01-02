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
  stolen?: readonly ConsumableId[];
  preparations?: Checkpoint['preparations'];
  army?: import('./undead').Army;
  bankedMomentum?: string;
};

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
  const { blessing = 0, ...ordinary } = checkpoint;
  const excess = Math.min(blessing, Math.max(0, checkpoint.hp - maxHp));
  return {
    ...ordinary,
    ...(excess && { blessing: excess }),
    hp: Math.min(checkpoint.hp, maxHp + excess),
    warriorCharge: Math.min(checkpoint.warriorCharge, resourceCapacity),
    ...(currentResources === undefined
      ? {}
      : { currentResources: Math.min(currentResources, resourceCapacity) }),
  };
}

type Item = NonNullable<ReturnType<typeof readConsumable>>;
type ItemValues = { hp: number; maxHp: number; currentResources: number; availableCapacity: number };

export class Consumables {
  constructor(private readonly state: Readonly<ConsumableState>) {}
  static empty(): ConsumableState {
    return { consumables: {}, activeElixir: null, overextended: 0, warriorCharge: 0 };
  }
  // Project only the fields owned by consumables, even when given a whole checkpoint.
  snapshot(): ConsumableState {
    const { consumables, activeElixir, overextended, warriorCharge } = this.state;
    return { consumables, activeElixir, overextended, warriorCharge };
  }
  unavailableReason(item: Item | null, values: ItemValues): string | null {
    if (!item || !this.state.consumables[item.id]) return 'You have none of this item.';
    if (item.kind === 'health-potion' && values.hp >= values.maxHp) return 'Health is full.';
    if (item.kind === 'resource-potion') {
      if (this.state.overextended > 0) return 'Overextended blocks Resource Potions.';
      if (values.currentResources >= values.availableCapacity) return 'Already full.';
    }
    return null;
  }

  use(item: Item, values: ItemValues) {
    if (this.unavailableReason(item, values)) return null;
    const items = this.spend(item);
    if (!items) return null;
    let amount: number = item.amount;
    if (item.kind === 'health-potion') amount = Math.min(amount, values.maxHp - values.hp);
    if (item.kind === 'resource-potion')
      amount = Math.min(amount, values.availableCapacity - values.currentResources);
    return { items, amount };
  }

  // Theft removes an item without applying its benefits or Overextended to the hero.
  remove(id: ConsumableId): ConsumableState | null {
    const count = this.state.consumables[id] ?? 0;
    if (!count) return null;
    const consumables = { ...this.state.consumables };
    if (count === 1) delete consumables[id];
    else consumables[id] = count - 1;
    return { ...this.snapshot(), consumables };
  }

  private spend(item: Item): ConsumableState | null {
    if (item.kind === 'resource-potion' && this.state.overextended > 0) return null;
    const next = this.remove(item.id);
    if (!next) return null;
    return {
      ...next,
      activeElixir:
        item.kind === 'elixir' ? { item: item.id, remaining: item.victories } : this.state.activeElixir,
      overextended: item.kind === 'resource-potion' ? item.victories : this.state.overextended,
    };
  }

  finishEncounter({ result, used }: EncounterSettlement): ConsumableState {
    const next = this.snapshot();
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

  // Replay against the pre-battle inventory. Trap detection must see each intermediate elixir.
  replay(outcome: EncounterSettlement, afterUse?: (items: ConsumableState) => void): ConsumableState | null {
    let current = this.state;
    for (const id of outcome.used) {
      const item = readConsumable(id);
      const spent = item && new Consumables(current).spend(item);
      if (!spent) return null;
      afterUse?.(spent);
      current = spent;
    }
    if (outcome.stolen !== undefined) {
      if (outcome.encounterId !== 'boss' || !Array.isArray(outcome.stolen)) return null;
      for (const id of outcome.stolen) {
        const item = readConsumable(id);
        const next = item && new Consumables(current).remove(item.id);
        if (!next) return null;
        current = next;
      }
    }
    return new Consumables(current).finishEncounter(outcome);
  }
}

export class ExplorationItems {
  private readonly items: Consumables;
  private readonly values: ItemValues;
  constructor(
    private readonly checkpoint: Checkpoint,
    expedition = false,
  ) {
    this.items = new Consumables(checkpoint);
    const { maxHp, resourceCapacity } = new Character(adventureCharacter(checkpoint)).stats;
    const type = checkpoint.character.classId;
    this.values = {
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

  unavailableReason(id: ConsumableId) {
    return this.items.unavailableReason(readConsumable(id), this.values);
  }
  use(id: ConsumableId): Checkpoint | null {
    const { checkpoint, items, values } = this;
    const item = readConsumable(id);
    if (!item) return null;
    const use = items.use(item, values);
    if (!use) return null;
    const next = { ...checkpoint, ...use.items };
    if (item.kind === 'health-potion') return { ...next, hp: values.hp + use.amount };
    if (item.kind === 'resource-potion') {
      const resources = values.currentResources + use.amount;
      return checkpoint.character.classId === 'warrior'
        ? { ...next, warriorCharge: resources }
        : { ...next, currentResources: resources };
    }
    return clampConsumableCaps(next);
  }
}
