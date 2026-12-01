import { AFFIX_LABELS } from '../game/affixes';
import { readGear, type GearId } from '../game/gear';
import { SHOP_LABELS, buyPrice, sellPrice, type Shop } from '../game/shops';
import type { Checkpoint, UiAction } from '../game/types';
import { gearLabel } from './equipment';
import { affixDescription } from './gear-actions';

export function mountShop(root: HTMLElement, dispatch: (action: UiAction) => void, claimClick: (event: MouseEvent) => boolean) {
  let mode: 'buy' | 'sell' = 'buy';
  let offerIndex = 0;
  let saleItem: GearId | undefined;
  let checkpoint: Checkpoint;
  let shop: Shop;
  let canTrade = false;
  let busy = false;
  let tradeFocus = false;
  const events = new AbortController();
  const query = <T extends HTMLElement>(selector: string) => root.querySelector<T>(selector);
  const purchase = () => shop.offers[offerIndex];
  const selection = () => mode === 'buy' ? purchase()?.item : saleItem;

  function renderPreview() {
    const id = selection();
    const preview = query('[aria-label="Item preview"]')!;
    const button = query<HTMLButtonElement>('[data-shop-trade]')!;
    if (!id) {
      preview.innerHTML = '<p>Your bag is empty.</p>';
      button.textContent = 'Sell';
      button.disabled = true;
      return;
    }
    const item = readGear(id)!;
    const price = mode === 'buy' ? buyPrice(shop, offerIndex) : sellPrice(id);
    const sold = mode === 'buy' && purchase().sold;
    const affordable = mode === 'sell' || BigInt(checkpoint.gold) >= BigInt(price);
    preview.innerHTML = `<p><strong>${gearLabel(id)}</strong></p>
      ${mode === 'buy' && shop.discountIndex === offerIndex ? '<p class="shop-deal">25% off</p>' : ''}
      ${mode === 'sell' ? `<p>In your bag · ${checkpoint.inventory[id]}</p>` : ''}
      ${item.affixes.map(affix => `<p><strong>${AFFIX_LABELS[affix]}</strong> · ${affixDescription(affix, item.tier)}</p>`).join('')}`;
    button.textContent = sold ? 'Sold out' : !affordable ? `Need ${price} gold` : `${mode === 'buy' ? 'Buy' : 'Sell'} for ${price} gold`;
    button.disabled = busy || !canTrade || sold || !affordable;
  }

  function render() {
    const stocked = Object.keys(checkpoint.inventory).map(readGear).filter(item => item !== null);
    if (!saleItem || !checkpoint.inventory[saleItem]) saleItem = stocked[0]?.id;
    const buyOptions = shop.offers.map(({ item, sold }, index) =>
      `<option value="${index}" ${index === offerIndex ? 'selected' : ''}>${gearLabel(item)} · ${sold ? 'Sold out' : buyPrice(shop, index) + ' gold'}</option>`);
    const sellOptions = stocked.map(({ id }) =>
      `<option value="${id}" ${id === saleItem ? 'selected' : ''}>${gearLabel(id)} ×${checkpoint.inventory[id]} · ${sellPrice(id)} gold</option>`);
    const choices = mode === 'buy' ? buyOptions : sellOptions;
    const label = mode === 'buy' ? 'Offer' : 'Item to sell';
    root.innerHTML = `<section class="shop-screen" aria-labelledby="shop-heading">
      <h1 id="shop-heading" tabindex="-1">${SHOP_LABELS[shop.kind]}</h1>
      <p class="shop-gold" aria-label="Shop gold">${checkpoint.gold} gold</p>
      <div class="actions shop-modes" role="group" aria-label="Trade type">
        <button type="button" data-shop-mode="buy" aria-pressed="${mode === 'buy'}">Buy</button>
        <button type="button" data-shop-mode="sell" aria-pressed="${mode === 'sell'}">Sell</button>
      </div>
      ${choices.length ? `<label class="shop-selection">${label}<select data-shop-choice>${choices.join('')}</select></label>` : ''}
      <section class="shop-preview" aria-label="Item preview" aria-live="polite"></section>
      ${!canTrade ? '<p class="action-reason">Trades require a current saved adventure.</p>' : ''}
      <div class="actions shop-controls">
        <button class="primary" type="button" data-shop-trade></button>
        <button type="button" data-shop-close>Back to map</button>
      </div>
    </section>`;
    for (const control of root.querySelectorAll<HTMLButtonElement | HTMLSelectElement>('[data-shop-mode], [data-shop-close], [data-shop-choice]')) {
      control.disabled = busy;
    }
    renderPreview();
  }

  root.addEventListener('change', event => {
    if (!(event.target instanceof HTMLSelectElement) || !event.target.hasAttribute('data-shop-choice') || busy) return;
    if (mode === 'buy') offerIndex = Number(event.target.value);
    else saleItem = readGear(event.target.value)?.id;
    renderPreview();
  }, { signal: events.signal });

  root.addEventListener('click', event => {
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
      if (mode === 'buy') dispatch({ type: 'buyGear', shop: shop.kind, offerIndex });
      else if (saleItem) dispatch({ type: 'sellGear', shop: shop.kind, item: saleItem });
    }
  }, { signal: events.signal });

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
      for (const control of root.querySelectorAll<HTMLButtonElement | HTMLSelectElement>('[data-shop-mode], [data-shop-close], [data-shop-choice]')) {
        control.disabled = busy;
      }
      renderPreview();
      if (!busy && tradeFocus) {
        const trade = query<HTMLButtonElement>('[data-shop-trade]');
        (trade && !trade.disabled ? trade : query('[data-shop-choice]') ?? query(`[data-shop-mode="${mode}"]`))?.focus();
        tradeFocus = false;
      }
    },
    destroy() { events.abort(); },
  };
}
