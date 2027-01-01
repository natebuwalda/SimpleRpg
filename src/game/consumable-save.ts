import { validSlots } from './preparation';
import { validArmy } from './undead';
import { validMomentum } from './specialization';
import { addMugItem, type VictoryAward } from './loot';
import { BossRoomAccess } from './boss-room';
import { parseConsumableInventory, readConsumable } from './consumables';
import { Consumables, type ConsumableState, type EncounterSettlement } from './consumable-effects';
import type { Checkpoint, EncounterId } from './types';

export function parseConsumables(value: Record<string, unknown>): ConsumableState | null {
  const { overextended, warriorCharge, activeElixir: rawElixir } = value;
  const consumables = parseConsumableInventory(value.consumables);
  if (
    !consumables ||
    typeof overextended !== 'number' ||
    !Number.isInteger(overextended) ||
    overextended < 0 ||
    overextended > 3 ||
    typeof warriorCharge !== 'number' ||
    !Number.isSafeInteger(warriorCharge) ||
    warriorCharge < 0
  )
    return null;
  if (rawElixir === null) return { consumables, activeElixir: null, overextended, warriorCharge };
  if (!rawElixir || typeof rawElixir !== 'object') return null;
  const { item: rawItem, remaining } = rawElixir as Record<string, unknown>;
  const item = readConsumable(rawItem);
  if (
    item?.kind !== 'elixir' ||
    typeof remaining !== 'number' ||
    !Number.isInteger(remaining) ||
    remaining < 1 ||
    remaining > item.victories
  )
    return null;
  return { consumables, activeElixir: { item: item.id, remaining }, overextended, warriorCharge };
}

function sameState(previous: ConsumableState, next: ConsumableState): boolean {
  return (
    previous.warriorCharge === next.warriorCharge &&
    previous.overextended === next.overextended &&
    previous.activeElixir?.item === next.activeElixir?.item &&
    previous.activeElixir?.remaining === next.activeElixir?.remaining &&
    JSON.stringify(Object.entries(previous.consumables).sort()) ===
      JSON.stringify(Object.entries(next.consumables).sort())
  );
}

export function validClassSettlement(previous: Checkpoint, outcome: EncounterSettlement) {
  if (
    (outcome.stolen !== undefined && previous.world.bossRoom?.bossId !== 'bandit-lord') ||
    !validSlots(outcome.preparations, previous.character) ||
    (outcome.result === 'defeat' && outcome.preparations) ||
    !validArmy(outcome.army, previous.character.specialization) ||
    (outcome.result === 'defeat' && outcome.army?.length)
  )
    return false;
  const value = outcome.bankedMomentum;
  if (!validMomentum(value, previous.character.specialization)) return false;
  if (outcome.result === 'escaped') return BigInt(value ?? 0) <= BigInt(previous.bankedMomentum ?? 0);
  return outcome.result !== 'defeat' || BigInt(value ?? 0) === 0n;
}

function sameClassState(
  next: Checkpoint,
  army: Checkpoint['army'],
  slots: Checkpoint['preparations'],
  momentum?: string,
) {
  return (
    JSON.stringify(next.preparations) === JSON.stringify(slots) &&
    momentum === next.bankedMomentum &&
    JSON.stringify(next.army) === JSON.stringify(army)
  );
}
function validWithoutJournal(
  previous: Checkpoint,
  next: Checkpoint,
  defeated: readonly EncounterId[],
  status: 'active' | 'defeated',
): boolean {
  return (
    sameClassState(next, previous.army, previous.preparations, previous.bankedMomentum) &&
    sameState(previous, next) &&
    (!defeated.length || (!previous.overextended && !previous.activeElixir && !previous.warriorCharge)) &&
    (status !== 'defeated' || (!previous.overextended && !previous.warriorCharge))
  );
}
export function validateSettlements(
  previous: Checkpoint,
  next: Checkpoint,
  defeated: readonly EncounterId[],
  status: 'active' | 'defeated',
  settlements: readonly EncounterSettlement[] | undefined,
  awards: readonly VictoryAward[],
): boolean {
  // Older movement-only callers may omit the journal when consumables and their timers are unaffected.
  if (settlements === undefined) return validWithoutJournal(previous, next, defeated, status);
  if (!Array.isArray(settlements)) return false;
  const living = new Set(
    previous.world.encounters
      .map((entry) => entry.id)
      .filter((id) => !previous.completedEncounterIds.includes(id)),
  );
  if (new BossRoomAccess(previous).status === 'open') living.add('boss');
  let items: ConsumableState = previous;
  let army = previous.army;
  let slots = previous.preparations;
  let bankedMomentum = previous.bankedMomentum;
  let wins = 0;
  let lost = false;
  for (const outcome of settlements as readonly EncounterSettlement[]) {
    if (
      !outcome ||
      lost ||
      !living.has(outcome.encounterId) ||
      !Array.isArray(outcome.used) ||
      (outcome.result !== 'escaped' && outcome.result !== 'victory' && outcome.result !== 'defeat')
    )
      return false;
    if (!validClassSettlement({ ...previous, bankedMomentum }, outcome)) return false;
    army = outcome.army;
    slots = outcome.preparations;
    bankedMomentum = outcome.bankedMomentum;
    const replayed = new Consumables(items).replay(outcome);
    if (!replayed) return false;
    items = replayed;
    if (outcome.result === 'victory') {
      const bonus = awards[wins]?.loot.mugItem;
      items = { ...items, consumables: addMugItem(items.consumables, bonus) };
      if (defeated[wins++] !== outcome.encounterId) return false;
      living.delete(outcome.encounterId);
    }
    lost = outcome.result === 'defeat';
  }
  return (
    sameClassState(next, army, slots, bankedMomentum) &&
    wins === defeated.length &&
    lost === (status === 'defeated') &&
    sameState(items, next)
  );
}
