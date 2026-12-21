import {
  consumableBuyPrice,
  consumableSellPrice,
  readConsumable,
  type ConsumableId,
} from '../game/consumables';
import { consumableDescription, consumableDetail, consumableLabel, ownedConsumables } from './items';
import { AFFIX_LABELS } from '../game/affixes';
import { readGear, type GearId } from '../game/gear';
import { SHOP_LABELS, buyPrice, sellPrice, type Shop } from '../game/shops';
import type { Checkpoint, UiAction } from '../game/types';
import { compareLoadouts, equipmentPreview, equipmentStats, gearDetail, gearLabel } from './equipment';
import { affixDescription } from './gear-actions';
import { itemArtIcon } from './ui-art';

export function mountShop(
  root: HTMLElement,
  dispatch: (action: UiAction) => void,
  claimClick: (event: MouseEvent) => boolean,
) {
  let mode: 'buy' | 'sell' = 'buy';
  let offerIndex = 0;
  let consumableOffer = false;
  let saleItem: GearId | ConsumableId | undefined;
  let checkpoint: Checkpoint;
  let shop: Shop;
  let canTrade = false;
  let busy = false;
  let tradeFocus = false;
  const events = new AbortController();
  const query = <T extends HTMLElement>(selector: string) => root.querySelector<T>(selector);
  const purchase = () => (consumableOffer ? shop.consumableOffers : shop.offers)[offerIndex];
  const selection = () => (mode === 'buy' ? purchase()?.item : saleItem);

  function renderPreview(statsOpen?: boolean) {
    const id = selection();
    const gear = readGear(id);
    const consumable = readConsumable(id);
    const preview = query('[aria-label="Item preview"]')!;
    const overview = query('[data-shop-preview-overview]')!;
    const details = query('[data-shop-preview-details]')!;
    const button = query<HTMLButtonElement>('[data-shop-trade]')!;
    if (!gear && !consumable) {
      overview.innerHTML = '<p>Your bag is empty.</p>';
      details.replaceChildren();
      button.textContent = 'Sell';
      button.disabled = true;
      return;
    }
    const tradeBalance = () => {
      const price = consumable
        ? mode === 'buy'
          ? consumableBuyPrice(consumable.id)
          : consumableSellPrice(consumable.id)
        : mode === 'buy'
          ? buyPrice(shop, offerIndex)
          : sellPrice(gear!.id);
      const sold = mode === 'buy' && purchase().sold;
      const balance = BigInt(checkpoint.gold);
      const total = mode === 'buy' ? balance - BigInt(price) : balance + BigInt(price);
      const affordable = total >= 0n;
      const balanceText =
        mode === 'sell'
          ? `After sale · ${total} gold`
          : affordable
            ? `After purchase · ${total} gold`
            : `Short by ${-total} gold`;
      return { price, sold, affordable, balanceText };
    };
    const { price, sold, affordable, balanceText } = tradeBalance();
    const renderItemDetails = () => {
      const comparison =
        gear && mode === 'buy'
          ? compareLoadouts(checkpoint, { ...checkpoint.equipment, [gear.slot]: gear.id })
          : null;
      const equipped = gear ? checkpoint.equipment[gear.slot] : null;
      const wasOpen = statsOpen ?? !!preview.querySelector('.equipment-stats[open]');
      overview.innerHTML = `<p><strong>${consumable ? consumableDetail(consumable.id) : gearDetail(gear!.id)}</strong></p>
      ${mode === 'buy' && !consumableOffer && shop.discountIndex === offerIndex ? '<p class="shop-deal">25% off</p>' : ''}
      ${mode === 'sell' ? `<p>In your bag · ${consumable ? checkpoint.consumables[consumable.id] : checkpoint.inventory[gear!.id]}</p>` : ''}
      ${!sold ? `<p class="trade-balance ${affordable ? '' : 'trade-shortfall'}">${balanceText}</p>` : ''}`;
      details.innerHTML = `${
        comparison
          ? `<p>Equipped ${gear!.slot} · ${equipped ? gearDetail(equipped) : 'None'}</p>
        <h2 class="shop-comparison-heading">If equipped</h2><p class="equipment-preview">${equipmentPreview(comparison)}</p>
        <details class="equipment-stats" ${wasOpen ? 'open' : ''}><summary>Effective stats</summary><ul>${equipmentStats(comparison)}</ul></details>`
          : ''
      }
      ${consumable ? `<p>${consumableDescription(consumable.id)}</p>` : gear!.affixes.map((affix) => `<p><strong>${AFFIX_LABELS[affix]}</strong> · ${affixDescription(affix, gear!.tier)}</p>`).join('')}`;
    };
    renderItemDetails();
    button.textContent = sold
      ? 'Sold out'
      : !affordable
        ? `Need ${price} gold`
        : `${mode === 'buy' ? 'Buy' : 'Sell'} for ${price} gold`;
    button.disabled = busy || !canTrade || sold || !affordable;
  }

  function render() {
    const statsOpen = !!query('.equipment-stats[open]');
    const stocked = Object.keys(checkpoint.inventory)
      .map(readGear)
      .filter((item) => item !== null);
    const stockedItems = ownedConsumables(checkpoint.consumables);
    if (![...stocked.map((item) => item.id), ...stockedItems].some((id) => id === saleItem))
      saleItem = stocked[0]?.id ?? stockedItems[0];
    const buyOptions = shop.offers.map(
      ({ item, sold }, index) =>
        `<option value="${index}" ${!consumableOffer && index === offerIndex ? 'selected' : ''}>${gearLabel(item)} · ${sold ? 'Sold out' : buyPrice(shop, index) + ' gold'}</option>`,
    );
    buyOptions.push(
      ...shop.consumableOffers.map(
        ({ item, sold }, index) =>
          `<option value="item:${index}" ${consumableOffer && index === offerIndex ? 'selected' : ''}>${consumableLabel(item)} · ${sold ? 'Sold out' : consumableBuyPrice(item) + ' gold'}</option>`,
      ),
    );
    const sellOptions = stocked.map(
      ({ id }) =>
        `<option value="${id}" ${id === saleItem ? 'selected' : ''}>${gearLabel(id)} ×${checkpoint.inventory[id]} · ${sellPrice(id)} gold</option>`,
    );
    sellOptions.push(
      ...stockedItems.map(
        (id) =>
          `<option value="${id}" ${id === saleItem ? 'selected' : ''}>${consumableLabel(id)} ×${checkpoint.consumables[id]} · ${consumableSellPrice(id)} gold</option>`,
      ),
    );
    const choices = mode === 'buy' ? buyOptions : sellOptions;
    const label = mode === 'buy' ? 'Offer' : 'Item to sell';
    root.innerHTML = `<section class="shop-screen" aria-labelledby="shop-heading">
      <header class="shop-heading">
        <h1 id="shop-heading" tabindex="-1">${SHOP_LABELS[shop.kind]}</h1>
        <p class="shop-gold" aria-label="Shop gold">${itemArtIcon('gold')}${checkpoint.gold} gold</p>
      </header>
      <div class="shop-scene" aria-hidden="true">
        <img class="shop-backdrop" src="${import.meta.env.BASE_URL}sprites/shops/scenes/${shop.kind}-background.jpg" width="1120" height="630" alt="">
        <img class="shop-merchant" src="${import.meta.env.BASE_URL}sprites/shops/scenes/${shop.kind}-merchant.png" width="420" height="560" alt="">
      </div>
      <div class="shop-stock">
        <div class="actions shop-modes" role="group" aria-label="Trade type">
          <button type="button" data-shop-mode="buy" aria-pressed="${mode === 'buy'}">Buy</button>
          <button type="button" data-shop-mode="sell" aria-pressed="${mode === 'sell'}">Sell</button>
        </div>
        ${choices.length ? `<label class="shop-selection">${label}<select data-shop-choice>${choices.join('')}</select></label>` : ''}
        <section class="shop-preview" aria-label="Item preview">
          <div data-shop-preview-overview aria-live="polite"></div>
          ${!canTrade ? '<p class="action-reason">Trades require a current saved adventure.</p>' : ''}
          <div class="actions shop-controls">
            <button class="primary" type="button" data-shop-trade></button>
            <button type="button" data-shop-close>Back to map</button>
          </div>
          <div class="shop-preview-details" data-shop-preview-details></div>
        </section>
      </div>
    </section>`;
    for (const control of root.querySelectorAll<HTMLButtonElement | HTMLSelectElement>(
      '[data-shop-mode], [data-shop-close], [data-shop-choice]',
    )) {
      control.disabled = busy;
    }
    renderPreview(statsOpen);
  }

  root.addEventListener(
    'change',
    (event) => {
      if (
        !(event.target instanceof HTMLSelectElement) ||
        !event.target.hasAttribute('data-shop-choice') ||
        busy
      )
        return;
      const value = event.target.value;
      if (mode === 'buy') {
        consumableOffer = value.startsWith('item:');
        offerIndex = Number(consumableOffer ? value.slice(5) : value);
      } else saleItem = readGear(value)?.id ?? readConsumable(value)?.id;
      renderPreview();
    },
    { signal: events.signal },
  );

  root.addEventListener(
    'click',
    (event) => {
      if (busy || !(event.target instanceof Element)) return;
      const button = event.target.closest<HTMLButtonElement>('button');
      if (!button || button.disabled || !claimClick(event)) return;
      if (button.hasAttribute('data-shop-close')) dispatch({ type: 'closeShop' });
      else if (button.dataset.shopMode === 'buy' || button.dataset.shopMode === 'sell') {
        mode = button.dataset.shopMode;
        render();
        query(`[data-shop-mode="${mode}"]`)?.focus();
      } else if (button.hasAttribute('data-shop-trade') && canTrade) {
        tradeFocus = true;
        if (mode === 'buy')
          dispatch({ type: consumableOffer ? 'buyConsumable' : 'buyGear', shop: shop.kind, offerIndex });
        else {
          const gear = readGear(saleItem);
          const item = readConsumable(saleItem);
          if (gear) dispatch({ type: 'sellGear', shop: shop.kind, item: gear.id });
          if (item) dispatch({ type: 'sellConsumable', shop: shop.kind, item: item.id });
        }
      }
    },
    { signal: events.signal },
  );

  return {
    update(next: Checkpoint, merchant: Shop, enabled: boolean) {
      const entering = shop === undefined;
      checkpoint = next;
      shop = merchant;
      canTrade = enabled;
      render();
      if (entering) query('#shop-heading')?.focus();
    },
    setBusy(value: boolean) {
      if (busy === value) return;
      busy = value;
      for (const control of root.querySelectorAll<HTMLButtonElement | HTMLSelectElement>(
        '[data-shop-mode], [data-shop-close], [data-shop-choice]',
      )) {
        control.disabled = busy;
      }
      renderPreview();
      if (!busy && tradeFocus) {
        const trade = query<HTMLButtonElement>('[data-shop-trade]');
        (trade && !trade.disabled
          ? trade
          : (query('[data-shop-choice]') ?? query(`[data-shop-mode="${mode}"]`))
        )?.focus();
        tradeFocus = false;
      }
    },
    destroy() {
      events.abort();
    },
  };
}
