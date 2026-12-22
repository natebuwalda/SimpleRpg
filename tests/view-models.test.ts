import { expect, test } from 'vitest';
import type { Shop } from '../src/game/shops';
import { shopViewModel } from '../src/presentation/shop-view-model';
import { adventureViewModel } from '../src/presentation/adventure-view-model';
import { rosterSlotViewModel } from '../src/presentation/roster-view-model';
import { characterId, currentRosterFixture, makeCheckpoint } from './fixtures';

const shop: Shop = {
  kind: 'traveling',
  position: { x: 3, y: 3 },
  discountIndex: 0,
  offers: [{ item: 'weapon:melee:prowess:1', sold: false }],
  consumableOffers: [],
};
const selection = { shop, offerIndex: 0, consumableOffer: false };

test('a discounted item preview and purchase refer to the same offer', () => {
  const model = shopViewModel({ ...selection, mode: 'buy', gold: '3' });
  expect(model).toMatchObject({
    affordable: false,
    balanceText: 'Short by 1 gold',
    buttonLabel: 'Need 4 gold',
    command: { type: 'buyGear', shop: 'traveling', offerIndex: 0 },
  });
  expect(shop.offers[0].sold).toBe(false);
});

test('a sale preview keeps exact balances beyond safe integer range', () => {
  const model = shopViewModel({
    ...selection,
    mode: 'sell',
    gold: '9007199254740992',
    saleItem: shop.offers[0].item,
  });
  expect(model).toMatchObject({
    balanceText: 'After sale · 9007199254740994 gold',
    command: { type: 'sellGear', shop: 'traveling', item: shop.offers[0].item },
  });
});

test('roster progress and exploration counts describe the same checkpoint', () => {
  const checkpoint = makeCheckpoint();
  checkpoint.completedEncounterIds = ['slime-1'];
  const { slots } = currentRosterFixture({
    slots: [{ id: characterId(0), revision: 1, status: 'active', checkpoint }],
  });
  expect(rosterSlotViewModel(slots[0])).toMatchObject({
    progress: '1 / 3 monsters defeated',
    playLabel: 'Resume adventure',
  });
  expect(adventureViewModel({ kind: 'exploring', checkpoint }, false)).toMatchObject({
    remaining: 2,
    remainingText: '2 monsters remain.',
  });
});
