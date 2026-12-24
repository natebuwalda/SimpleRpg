import { expect, test } from '@playwright/test';
import { attack, checkpoint, readCheckpoint, seed, setCombatFaces, startAdventure, steps } from './helpers';

const potion = 'health-potion:common:1';
const resource = 'resource-potion:rare:1';

test('a new adventure starts with two Health Potions', async ({ page }) => {
  await page.goto('./');
  await startAdventure(page);
  await page.getByText('Items', { exact: true }).click();
  await expect(page.getByRole('option', { name: 'Tier 1 Common Health Potion ×2' })).toBeAttached();
  expect((await readCheckpoint(page)).consumables).toEqual({ [potion]: 2 });
});

test('victory retains damage and shop and map item changes survive reload', async ({ page }) => {
  await seed(page, {
    ...checkpoint,
    hp: 2,
    gold: '10',
    position: { x: 15, y: 14 },
    completedEncounterIds: ['slime-2', 'slime-3'],
  });
  await steps(page, 'down');
  await attack(page, [8, 8, 8, 8, 8, 1, 1, 1, 1]);
  await expect(page.getByLabel('Hero health')).toHaveText('2 / 5 Health');
  await page.getByRole('button', { name: 'Return to map' }).click();
  await steps(page, 'left');
  expect((await readCheckpoint(page)).position).toEqual({ x: 14, y: 14 });
  await page.evaluate(() => {
    Math.random = () => 0;
  });
  await page.getByRole('button', { name: /^Find (more monsters|in next biome)$/ }).click();
  await page.getByRole('button', { name: 'Visit General Store' }).click();
  const offer = page.getByRole('combobox', { name: 'Offer' });
  await offer.selectOption('item:0');
  await expect(page.getByLabel('Item preview')).toContainText('Restores up to 2 Health.');
  await expect(page.getByLabel('Item preview').locator('.item-art-icon').first()).toHaveAttribute(
    'src',
    /health-potion\.png$/,
  );
  await page.getByRole('button', { name: 'Buy for 3 gold' }).click();
  await expect(page.getByRole('button', { name: 'Sold out' })).toBeDisabled();
  expect((await readCheckpoint(page)).consumables[potion]).toBe(3);
  await page.getByRole('button', { name: 'Sell', exact: true }).click();
  await page.getByRole('combobox', { name: 'Item to sell' }).selectOption(potion);
  await page.getByRole('button', { name: 'Sell for 1 gold' }).click();
  await page.getByRole('button', { name: 'Back to map' }).click();
  await page.getByText('Items', { exact: true }).click();
  const use = page.getByRole('button', { name: 'Use item' });
  await page.evaluate(() => {
    const write = Storage.prototype.setItem;
    Storage.prototype.setItem = function (key, value) {
      Storage.prototype.setItem = write;
      if (key.endsWith('.save.v29')) throw Error('Quota');
      write.call(this, key, value);
    };
  });
  await use.click();
  await expect(page.getByRole('status', { name: 'Save status' })).toContainText('Progress cannot be saved');
  expect(await readCheckpoint(page)).toMatchObject({ hp: 2, consumables: { [potion]: 2 } });
  await use.click();
  await expect(page.getByLabel('Hero health')).toHaveText('4 / 5 Health');
  await use.click();
  await expect(page.getByLabel('Hero health')).toHaveText('5 / 5 Health');
  await expect(page.getByText('No consumables in your bag.')).toBeVisible();
  await page.reload();
  await page.getByRole('button', { name: 'Resume', exact: true }).click();
  await expect(page.getByLabel('Hero health')).toHaveText('5 / 5 Health');
  expect((await readCheckpoint(page)).consumables).toEqual({});
});

test('battle potion spends the hero turn and Run persists the bag and cooldown', async ({ page }) => {
  await seed(page, {
    ...checkpoint,
    position: { x: 15, y: 14 },
    consumables: { [potion]: 2, [resource]: 2 },
  });
  await page.getByText('Items', { exact: true }).click();
  const use = page.getByRole('button', { name: 'Use item' });
  await expect(use).toBeDisabled();
  await expect(page.getByText('Health is full.', { exact: true })).toBeVisible();
  await steps(page, 'down');
  await page.getByRole('combobox', { name: 'Item', exact: true }).selectOption(resource);
  await setCombatFaces(page, Array(7).fill(1));
  await use.click();
  await expect(page.getByRole('status', { name: 'Combat result' })).toContainText('Restored 1 Resource');
  await expect(page.getByLabel('Enemy health')).toHaveText('4 / 4 Health');
  await expect(use).toBeDisabled();
  await expect(page.getByText('Overextended blocks Resource Potions.', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Run', exact: true }).click();
  await expect(page.getByLabel('Position')).toHaveText('15, 14');
  expect(await readCheckpoint(page)).toMatchObject({
    consumables: { [potion]: 2, [resource]: 1 },
    overextended: 2,
  });
});

for (const viewport of [
  { width: 320, height: 568 },
  { width: 844, height: 390 },
]) {
  test(`elixir replacement and combat controls fit at ${viewport.width}×${viewport.height}`, async ({
    page,
  }) => {
    await page.setViewportSize(viewport);
    const previous = 'resistance-elixir:common:1';
    const replacement = 'cunning-elixir:rare:2';
    await seed(page, {
      ...checkpoint,
      hp: 4,
      position: { x: 15, y: 14 },
      activeElixir: { item: previous, remaining: 1 },
      consumables: { [replacement]: 1 },
      equipment: { ...checkpoint.equipment, armor: 'armor:cunning:1:rare:growth' },
    });
    await steps(page, 'down');
    await page.getByText('Items', { exact: true }).tap();
    await expect(page.getByRole('button', { name: 'Resistance Elixir · 1 victory' })).toBeVisible();
    await expect(page.getByText('+2 Cunning for 3 victories. Replaces any active elixir.')).toBeVisible();
    await expect(page.getByLabel('Selected item').locator('.rarity-rare')).toHaveText('Rare');
    await expect(page.getByRole('option', { name: 'Tier 2 Rare Cunning Elixir ×1' })).toBeAttached();
    const use = page.getByRole('button', { name: 'Use item' });
    await setCombatFaces(page, Array(8).fill(1));
    await use.focus();
    await page.keyboard.press('Enter');
    const items = page.getByText('Items', { exact: true });
    await expect(items).toBeFocused();
    await expect(page.getByRole('button', { name: 'Cunning Elixir · 3 victories' })).toBeVisible();
    await expect(page.getByLabel('Hero health')).toHaveText('4 / 5 Health');
    await expect(page.getByRole('button', { name: 'Strike', exact: true })).toBeEnabled();
    await expect(page.getByRole('button', { name: 'Growth', exact: true })).toBeEnabled();
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
      viewport.width,
    );
  });
}
