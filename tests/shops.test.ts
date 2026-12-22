import { expect, test, vi } from 'vitest';
import {
  buyPrice,
  chooseEarlyBlackMarketWave,
  sellPrice,
  shopsForWave,
  stockShop,
  type Shop,
} from '../src/game/shops';
import { MAX_GEAR_TIER, readGear, type GearId } from '../src/game/gear';

const position = { x: 5, y: 5 };

test('appearances match the biome block, independent odds and one early Black Market', () => {
  const unused = vi.fn(() => 0);
  expect(shopsForWave(1, true, 2, unused)).toEqual([]);
  expect(unused).not.toHaveBeenCalled();
  expect([0, 0.25, 0.5, 0.999].map((draw) => chooseEarlyBlackMarketWave(1, () => draw))).toEqual([
    2, 3, 4, 5,
  ]);
  expect(chooseEarlyBlackMarketWave(4, () => 0)).toBe(5);
  expect(chooseEarlyBlackMarketWave(5, () => 0)).toBeNull();
  expect(
    [2, 3, 4, 5].filter((wave) => shopsForWave(wave, false, 4, () => 0.2).includes('black-market')),
  ).toEqual([4]);
  expect(shopsForWave(5, true, 5, () => 0.199)).toEqual(['general', 'traveling', 'black-market']);
  const draw = vi.fn().mockReturnValueOnce(0.2).mockReturnValueOnce(0.049);
  expect(shopsForWave(6, false, 3, draw)).toEqual(['black-market']);
  expect(shopsForWave(7, true, 3, () => 0.05)).toEqual(['general', 'traveling']);
});

test('each shop sells its selected catalog at the wave base tier', () => {
  const weaponDraws = [0, 0.4, 0, 0.8];
  const general = stockShop('general', position, 9, () => weaponDraws.shift() ?? 0);
  expect(general.discountIndex).toBeNull();
  expect(general.offers.map(({ item }) => readGear(item))).toMatchObject([
    { slot: 'weapon', weaponType: 'magic', variant: 'prowess', rarity: 'common', tier: 3 },
    { slot: 'weapon', weaponType: 'ranged', variant: 'prowess-cunning', rarity: 'common', tier: 3 },
    { slot: 'armor', variant: 'prowess', rarity: 'common', tier: 3 },
    { slot: 'armor', variant: 'prowess-cunning', rarity: 'common', tier: 3 },
  ]);
  for (const epic of [true, false]) {
    const blackMarket = stockShop('black-market', position, 5, () => (epic ? 0.249 : 0.25));
    expect(blackMarket.offers.map(({ item }) => readGear(item)?.rarity)).toEqual([
      'rare',
      'rare',
      epic ? 'epic' : 'rare',
    ]);
    expect(blackMarket.offers.every(({ item, sold }) => !sold && readGear(item)?.tier === 2)).toBe(true);
  }
  const traveling = stockShop('traveling', position, 8, () => 0.88);
  expect(traveling.offers).toHaveLength(3);
  expect(traveling.offers.every(({ item }) => readGear(item)?.rarity === 'epic')).toBe(true);
  expect(traveling.discountIndex).toBe(2);
});

test('discounts never reach resale and round down at Tier 1', () => {
  const suffixes = ['', ':rare:aid', ':epic:aid,harm'] as const;
  for (const tier of [1, MAX_GEAR_TIER])
    for (const [i, suffix] of suffixes.entries()) {
      const item = `weapon:melee:prowess:${tier}${suffix}` as GearId;
      const shop: Shop = {
        kind: 'traveling',
        position,
        discountIndex: 0,
        consumableOffers: [],
        offers: [
          { item, sold: false },
          { item, sold: false },
        ],
      };
      expect(sellPrice(item)).toBe(2 * (i + 1) * tier);
      expect(buyPrice(shop, 1)).toBe(6 * (i + 1) * tier);
      expect(buyPrice(shop, 0)).toBe(Math.floor(buyPrice(shop, 1) * 0.75));
      expect(buyPrice(shop, 0)).toBeGreaterThan(sellPrice(item));
    }
});
