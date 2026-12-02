import { readConsumable, type ConsumableId } from '../game/consumables';

import type { ConsumableInventory } from '../game/consumables';
import type { ConsumableState } from '../game/consumable-effects';

export function ownedConsumables(bag: ConsumableInventory): ConsumableId[] {
  return Object.keys(bag).map(readConsumable).flatMap(item => item && bag[item.id] ? [item.id] : []);
}

const capitalize = (word: string) => word[0].toUpperCase() + word.slice(1);

export function consumableLabel(id: ConsumableId): string {
  const item = readConsumable(id)!;
  const name = item.kind === 'health-potion' ? 'Health Potion'
    : item.kind === 'resource-potion' ? 'Resource Potion' : `${capitalize(item.attribute)} Elixir`;
  return `Tier ${item.tier} ${capitalize(item.rarity)} ${name}`;
}

export function consumableDescription(id: ConsumableId): string {
  const item = readConsumable(id)!;
  if (item.kind === 'health-potion') return `Restores up to ${item.amount} Health.`;
  if (item.kind === 'resource-potion') return `Restores up to ${item.amount} Resources. Overextended blocks further Resource Potions for ${item.victories} ${item.victories === 1 ? 'victory' : 'victories'}.`;
  return `+${item.amount} ${capitalize(item.attribute)} for ${item.victories} victories. Replaces any active elixir.`;
}

export function itemPanel(state: ConsumableState, list: ConsumableId[], selected: ConsumableId | undefined, open: boolean, inCombat: boolean): string {
  const remaining = (turns: number) => `${turns} ${turns === 1 ? 'victory' : 'victories'} remaining`;
  return `<details class="game-details" data-items-panel ${open ? 'open' : ''}><summary>Items</summary>
    <div class="detail-content">
      ${state.activeElixir ? `<p>${consumableLabel(state.activeElixir.item)} active · ${remaining(state.activeElixir.remaining)}</p>` : ''}
      ${state.overextended ? `<p>Overextended · ${remaining(state.overextended)}</p>` : ''}
      ${state.warriorCharge ? `<p>${state.warriorCharge} Resources banked for the next encounter.</p>` : ''}
      ${list.length ? `<label class="shop-selection">Item<select data-item-choice>${list.map(id =>
        `<option value="${id}" ${id === selected ? 'selected' : ''}>${consumableLabel(id)} ×${state.consumables[id]}</option>`).join('')}</select></label>
        <p data-item-preview aria-live="polite"></p>
        <p class="action-reason" id="item-reason" aria-live="polite" hidden></p>
        <button type="button" class="roster-wide" data-action="useItem" ${inCombat ? 'data-combat-command' : ''} aria-describedby="item-reason">Use item</button>`
        : '<p>No consumables in your bag.</p>'}
    </div>
  </details>`;
}

export function describeConsumableUse(id: ConsumableId, amount: number): string {
  const item = readConsumable(id)!;
  const effect = item.kind === 'health-potion' ? `Restored ${amount} Health.`
    : item.kind === 'resource-potion' ? `Restored ${amount} ${amount === 1 ? 'Resource' : 'Resources'}. Overextended.`
    : `+${amount} ${capitalize(item.attribute)}.`;
  return `${consumableLabel(id)} used. ${effect}`;
}
