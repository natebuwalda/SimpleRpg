import { itemArtIcon, uiArtIcon } from './ui-art';
import { readConsumable, type ConsumableId } from '../game/consumables';
import type { ConsumableInventory } from '../game/consumables';
import type { ConsumableState } from '../game/consumable-effects';
import { rarityFrameClass, rarityTextMarkup } from './rarity';
import { healthOutcome } from './health-outcome';

export function ownedConsumables(bag: ConsumableInventory): ConsumableId[] {
  return Object.keys(bag)
    .map(readConsumable)
    .flatMap((item) => (item && bag[item.id] ? [item.id] : []));
}

const capitalize = (word: string) => word[0].toUpperCase() + word.slice(1);

export function consumableLabel(id: ConsumableId): string {
  const item = readConsumable(id)!;
  const name =
    item.kind === 'health-potion'
      ? 'Health Potion'
      : item.kind === 'resource-potion'
        ? 'Resource Potion'
        : `${capitalize(item.attribute)} Elixir`;
  return `Tier ${item.tier} ${capitalize(item.rarity)} ${name}`;
}

export function consumableDetail(id: ConsumableId): string {
  const { kind, rarity } = readConsumable(id)!;
  return `<span class="${rarityFrameClass(rarity)}">${itemArtIcon(kind)}${rarityTextMarkup(consumableLabel(id), rarity)}</span>`;
}

export function consumableDescription(id: ConsumableId, resource: string, highlightHealing = false): string {
  const item = readConsumable(id)!;
  if (item.kind === 'health-potion') {
    const healing = `${item.amount} Health`;
    return `Restores up to ${highlightHealing ? healthOutcome('player-healing', healing) : healing}.`;
  }
  if (item.kind === 'resource-potion')
    return `Restores up to ${item.amount} ${resource}. Overextended blocks further Resource Potions for ${item.victories} ${item.victories === 1 ? 'victory' : 'victories'}.`;
  return `+${item.amount} ${capitalize(item.attribute)} for ${item.victories} victories. Replaces any active elixir.`;
}

export function itemPanel(
  state: ConsumableState,
  list: ConsumableId[],
  selected: ConsumableId | undefined,
  open: boolean,
  inCombat: boolean,
): string {
  return `<details class="game-details" data-items-panel ${open ? 'open' : ''}><summary>${uiArtIcon('items')}Items</summary>
    <div class="detail-content">
      ${state.warriorCharge ? `<p>${state.warriorCharge} Stamina banked for the next encounter.</p>` : ''}
      ${
        list.length
          ? `<label class="shop-selection">Item<select data-item-choice>${list
              .map(
                (id) =>
                  `<option value="${id}" ${id === selected ? 'selected' : ''}>${consumableLabel(id)} ×${state.consumables[id]}</option>`,
              )
              .join('')}</select></label>
        <div data-item-preview aria-label="Selected item" aria-live="polite"></div>
        <p class="action-reason" id="item-reason" aria-live="polite" hidden></p>
        <button type="button" class="roster-wide" data-action="useItem" ${inCombat ? 'data-combat-command' : ''} aria-describedby="item-reason">Use item</button>`
          : '<p>No consumables in your bag.</p>'
      }
    </div>
  </details>`;
}

export function describeConsumableUse(id: ConsumableId, amount: number, resource: string): string {
  const item = readConsumable(id)!;
  const effect =
    item.kind === 'health-potion'
      ? `Restored ${amount} Health.`
      : item.kind === 'resource-potion'
        ? `Restored ${amount} ${resource}. Overextended.`
        : `+${amount} ${capitalize(item.attribute)}.`;
  return `${consumableLabel(id)} used. ${effect}`;
}
