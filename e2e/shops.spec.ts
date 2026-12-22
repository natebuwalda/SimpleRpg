import { expect, test } from '@playwright/test';
import { nextBiome } from '../src/game/biome-rotation';
import { stockShop } from '../src/game/shops';
import { mapSpriteOrigin, nativeScreenshot, spritePixelMismatches } from './sprite-pixels';
import { checkpoint, readCheckpoint, seed, steps, worldWithSpecies } from './helpers';

const biome = nextBiome(1, null, () => 0);
const world = { ...worldWithSpecies(checkpoint.world, ['slime', 'thug', 'warg']), tileset: biome.tileset };
const common = 'weapon:melee:prowess:1';
const rare = 'armor:resistance:2:rare:aid';
const saved = {
  ...checkpoint,
  wave: 2,
  world,
  biomeRotation: biome.rotation,
  earlyBlackMarketWave: 2,
  shops: [
    stockShop('general', { x: 4, y: 3 }, 2, () => 0),
    stockShop('traveling', { x: 6, y: 3 }, 2, () => 0),
    stockShop('black-market', { x: 9, y: 3 }, 2, () => 0),
  ],
  gold: '8',
  inventory: { [rare]: 2 },
};

test('a sale covers the exact shortfall and buying keeps the current weapon equipped', async ({ page }) => {
  const epic = 'weapon:melee:prowess:1:epic:aid,growth';
  const sale = 'armor:resistance:1:rare:aid';
  const shop = saved.shops[2];
  await seed(page, {
    ...saved,
    position: { x: 8, y: 3 },
    gold: '14',
    inventory: { [sale]: 1 },
    equipment: { weapon: common, armor: null },
    shops: [
      ...saved.shops.slice(0, 2),
      { ...shop, offers: [...shop.offers.slice(0, 2), { item: epic, sold: false }] },
    ],
  });
  await page.getByRole('button', { name: 'Visit Black Market' }).tap();
  await page.getByRole('combobox', { name: 'Offer' }).selectOption('2');
  const preview = page.getByLabel('Item preview');
  await expect(preview).toContainText('Short by 4 gold');
  await expect(preview).toContainText('Aid T1 gained');
  await page.getByRole('button', { name: 'Sell', exact: true }).tap();
  await page.getByRole('button', { name: 'Sell for 4 gold' }).tap();
  await page.getByRole('button', { name: 'Buy', exact: true }).tap();
  await expect(preview).toContainText('After purchase · 0 gold');
  await page.getByRole('button', { name: 'Buy for 18 gold' }).tap();
  await expect(page.getByRole('button', { name: 'Sold out' })).toBeDisabled();
  expect(await readCheckpoint(page)).toMatchObject({
    gold: '0',
    equipment: { weapon: common },
    inventory: { [epic]: 1 },
  });
});

test('three distinct merchant markers render in the map viewport', async ({ page }) => {
  await seed(page, saved);
  for (const shop of saved.shops) {
    const origin = await mapSpriteOrigin(page, shop.position);
    expect(await spritePixelMismatches(page, `./sprites/shops/${shop.kind}.png`, origin)).toBeLessThanOrEqual(
      1,
    );
  }
  await expect(page.getByRole('button', { name: 'Visit Black Market' })).toHaveCount(0);
});

test('a missing Black Market sprite leaves a visible marker and usable merchant', async ({ page }) => {
  await page.route('**/sprites/shops/black-market.png', (route) => route.abort());
  await seed(page, { ...saved, position: { x: 8, y: 3 } });
  const origin = await mapSpriteOrigin(page, saved.shops[2].position);
  const image = await page.locator('#canvas canvas').screenshot(nativeScreenshot);
  const pixel = await page.evaluate(
    async ({ source, x, y }) => {
      const picture = new Image();
      picture.src = 'data:image/png;base64,' + source;
      await picture.decode();
      const canvas = document.createElement('canvas');
      canvas.width = canvas.height = 320;
      const context = canvas.getContext('2d')!;
      context.drawImage(picture, 0, 0);
      return [...context.getImageData(x + 16, y + 14, 1, 1).data].slice(0, 3);
    },
    { source: image.toString('base64'), ...origin },
  );
  expect(pixel).toEqual([157, 112, 168]);
  await page.getByRole('button', { name: 'Visit Black Market' }).tap();
  await expect(page.getByRole('heading', { name: 'Black Market' })).toBeVisible();
});

test('an interrupted pointer gesture cannot buy gear', async ({ page }) => {
  await seed(page, saved);
  await page.getByRole('button', { name: 'Visit General Store' }).tap();
  const buy = page.getByRole('button', { name: 'Buy for 6 gold' });
  await buy.evaluate((button) => {
    button.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }));
    window.dispatchEvent(new Event('blur'));
    window.dispatchEvent(new Event('focus'));
    button.dispatchEvent(new MouseEvent('click', { bubbles: true, detail: 1 }));
  });
  await expect(page.locator('#screen')).toHaveAttribute('aria-busy', 'false');
  expect(await readCheckpoint(page)).toMatchObject({ gold: '8' });
  await expect(buy).toBeEnabled();
});

test('a shop buy and sale persist and a failed write leaves gold, bag, and stock intact', async ({
  page,
}) => {
  await seed(page, saved);
  const open = page.getByRole('button', { name: 'Visit General Store' });
  await open.tap();
  await expect(page.getByRole('heading', { name: 'General Store' })).toBeFocused();
  await expect(page.getByLabel('Shop gold')).toHaveText('8 gold');
  await expect(page.getByLabel('Item preview')).toContainText('+2 Prowess');
  await page.keyboard.press('ArrowRight');
  expect((await readCheckpoint(page)).position).toEqual(saved.position);

  await page.evaluate(() => {
    const original = Storage.prototype.setItem;
    Storage.prototype.setItem = function (key, value) {
      if (key.endsWith('.save.v29')) {
        Storage.prototype.setItem = original;
        throw Error('Quota');
      }
      original.call(this, key, value);
    };
  });
  const buy = page.getByRole('button', { name: 'Buy for 6 gold' });
  await buy.tap();
  await expect(page.getByRole('status', { name: 'Save status' })).toContainText('cannot be saved');
  expect(await readCheckpoint(page)).toMatchObject({ gold: '8', inventory: { [rare]: 2 } });
  expect((await readCheckpoint(page)).shops[0].offers[0].sold).toBe(false);

  await buy.tap();
  await expect(page.getByLabel('Shop gold')).toHaveText('2 gold');
  await expect(page.getByRole('button', { name: 'Sold out', exact: true })).toBeDisabled();
  await expect(page.getByRole('combobox', { name: 'Offer' })).toBeFocused();
  await page.getByRole('button', { name: 'Sell', exact: true }).tap();
  await page.getByRole('combobox', { name: 'Item to sell' }).selectOption(rare);
  const preview = page.getByLabel('Item preview');
  await expect(preview).toContainText('Rare');
  await expect(preview.locator('.rarity-rare')).toHaveText('Rare');
  await expect(preview).toContainText('2 Resources');
  await expect(preview).toContainText('next two turns');
  await page.getByRole('button', { name: 'Sell for 8 gold' }).tap();
  await expect(page.getByLabel('Shop gold')).toHaveText('10 gold');
  await page.getByRole('button', { name: 'Back to map' }).tap();
  await expect(open).toBeFocused();
  await expect(page.getByLabel('Position')).toHaveText('3, 3');

  await page.reload();
  await page.getByRole('button', { name: 'Resume', exact: true }).tap();
  await open.tap();
  await expect(page.getByRole('button', { name: 'Sold out', exact: true })).toBeDisabled();
  expect(await readCheckpoint(page)).toMatchObject({ gold: '10', inventory: { [rare]: 1, [common]: 1 } });
  await expect(
    page.getByRole('combobox', { name: 'Offer' }).getByRole('option', { name: /Rare/ }),
  ).toHaveCount(0);
});

for (const viewport of [
  { width: 320, height: 568 },
  { width: 844, height: 390 },
  { width: 1280, height: 720 },
]) {
  test(`shop controls and item previews fit at ${viewport.width}×${viewport.height}`, async ({ page }) => {
    await page.setViewportSize(viewport);
    await seed(page, saved);
    await steps(page, 'right', 2);
    const travel = page.getByRole('button', { name: 'Visit Traveling Salesperson' });
    await travel.focus();
    await page.keyboard.press('Enter');
    await expect(page.getByRole('heading', { name: 'Traveling Salesperson' })).toBeFocused();
    await expect(page.getByLabel('Item preview')).toContainText('25% off');
    await expect(page.getByRole('button', { name: 'Buy for 4 gold' })).toBeEnabled();
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
      viewport.width,
    );
    const scene = page.locator('.shop-scene');
    await expect(scene.locator('.shop-backdrop')).toHaveAttribute('src', /traveling-background\.jpg$/);
    await expect(scene.locator('.shop-merchant')).toHaveAttribute('src', /traveling-merchant\.png$/);
    await expect
      .poll(() =>
        scene
          .locator('img')
          .evaluateAll((images) =>
            images.every(
              (image) => image instanceof HTMLImageElement && image.complete && image.naturalWidth > 0,
            ),
          ),
      )
      .toBe(true);
    await expect(page.getByLabel('Item preview').locator('.item-art-icon').first()).toHaveAttribute(
      'src',
      /weapon\.png$/,
    );
    const stock = (await page.locator('.shop-stock').boundingBox())!;
    const preview = (await page.getByLabel('Item preview').boundingBox())!;
    const sceneBounds = (await scene.boundingBox())!;
    expect(preview.width).toBeGreaterThanOrEqual(stock.width - 24);
    if (viewport.width >= 760) expect(sceneBounds.x + sceneBounds.width).toBeLessThan(stock.x);
    else expect(sceneBounds.y + sceneBounds.height).toBeLessThan(stock.y);
    for (const name of ['Buy for 4 gold', 'Back to map']) {
      const control = page.getByRole('button', { name });
      const box = await control.boundingBox();
      await expect(control).toBeInViewport({ ratio: 1 });
      expect(box?.height).toBeGreaterThanOrEqual(48);
    }
    await page.getByRole('button', { name: 'Back to map' }).tap();
    await expect(travel).toBeFocused();
    await steps(page, 'right', 3);
    await page.getByRole('button', { name: 'Visit Black Market' }).tap();
    await expect(page.getByRole('heading', { name: 'Black Market' })).toBeVisible();
    await expect(scene.locator('.shop-backdrop')).toHaveAttribute('src', /black-market-background\.jpg$/);
    await expect(page.getByRole('button', { name: 'Need 12 gold' })).toBeDisabled();
  });
}
