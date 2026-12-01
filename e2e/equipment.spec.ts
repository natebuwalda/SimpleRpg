import { expect, test, type Page } from '@playwright/test';
import { attack, checkpoint, readCheckpoint, seed, steps } from './helpers';

const sheet = (page: Page) => page.getByText('Character', { exact: true });
const weapon = (page: Page) => page.getByRole('combobox', { name: 'Weapon setup', exact: true });
const apply = (page: Page) => page.getByRole('button', { name: 'Apply equipment', exact: true });
const preview = (page: Page) => page.getByRole('status', { name: 'Equipment preview' });
const save = (page: Page) => page.getByRole('status', { name: 'Save status' });
const weaponDrop = 'weapon:prowess:3';
const hero = {
  ...checkpoint, position: { x: 14, y: 15 }, hp: 9,
  equipment: { weapon: 'weapon:prowess-resistance:1', armor: 'armor:prowess-resistance:1' } as const,
  inventory: { [weaponDrop]: 1 },
};

test('victory reports loot, keeps it through a failed save, and applies owned gear on a phone', async ({ page }) => {
  await page.addInitScript(() => { Math.random = () => 0; });
  await seed(page, hero);
  await steps(page, 'right');
  await page.evaluate(() => {
    const write = Storage.prototype.setItem;
    let failed = false;
    Storage.prototype.setItem = function (key, value) {
      if (key.endsWith('.save.v21') && !failed) { failed = true; throw Error('Quota'); }
      write.call(this, key, value);
    };
  });
  await attack(page, [...Array(7).fill(8), ...Array(4).fill(1)]);
  await expect(page.getByRole('heading', { name: 'Victory!' })).toBeVisible();
  await expect(page.locator('#screen .description').filter({ hasText: /\+1 XP\. \+1 gold\. Found Tier 3 Weapon/ })).toBeVisible();
  await expect(save(page)).toContainText('cannot be saved');
  expect((await readCheckpoint(page)).gold).toBe('0');
  await page.getByRole('button', { name: 'Retry save' }).tap();
  await expect(save(page)).toContainText('Adventure saved');
  expect((await readCheckpoint(page)).inventory).toEqual({ [weaponDrop]: 2 });
  await page.getByRole('button', { name: 'Back to clearing' }).tap();
  await sheet(page).click();
  await expect(page.getByLabel('Gold balance')).toHaveText('Gold 1');
  await expect(page.getByLabel('Inventory')).toContainText('Tier 3 Weapon · +6 Prowess · Common ×2');
  await weapon(page).selectOption(weaponDrop);
  await expect(preview(page)).toContainText('Melee 12d10');
  expect((await readCheckpoint(page)).equipment).toEqual(hero.equipment);
  await apply(page).tap();
  await expect(save(page)).toHaveText('Equipment saved.');
  await expect(page.getByLabel('Combat pools')).toHaveText('Melee 12d10 · Defense 5d10');
  await expect(page.getByLabel('Hero health')).toHaveText('9 / 13 HP');
  const durable = await readCheckpoint(page);
  expect(durable.inventory).toEqual({ [weaponDrop]: 1, [hero.equipment.weapon]: 1 });
  await page.reload();
  await page.getByRole('button', { name: 'View', exact: true }).tap();
  await expect(page.getByLabel('Equipped weapon')).toHaveText('Tier 3 Weapon · +6 Prowess · Common');
  await expect(page.getByLabel('Gold balance')).toHaveText('Gold 1');
});

test('the preview rejects unowned and wrong-slot options', async ({ page }) => {
  await seed(page, hero);
  await sheet(page).click();
  const picker = weapon(page);
  for (const id of ['weapon:cunning:2', 'armor:resistance:1']) {
    await picker.evaluate((select: HTMLSelectElement, value) => {
      const option = new Option('Invalid item', value);
      select.add(option);
      select.value = value;
      select.dispatchEvent(new Event('change', { bubbles: true }));
    }, id);
    await expect(apply(page)).toBeDisabled();
    expect((await readCheckpoint(page)).equipment).toEqual(hero.equipment);
  }
});

for (const viewport of [{ width: 320, height: 568 }, { width: 390, height: 844 }, { width: 844, height: 390 }]) {
  test(`equipment preview and Apply work with keyboard at ${viewport.width}×${viewport.height}`, async ({ page }) => {
    await page.setViewportSize(viewport);
    await seed(page, { ...checkpoint, inventory: { [weaponDrop]: 1 } });
    await sheet(page).focus();
    await page.keyboard.press('Enter');
    const picker = weapon(page);
    await picker.focus();
    await page.keyboard.press('ArrowDown');
    await page.keyboard.press('Enter');
    await expect(picker).toHaveValue(weaponDrop);
    await expect(picker).toBeFocused();
    await expect(preview(page)).toContainText('Melee 11d10');
    await apply(page).focus();
    await page.keyboard.press('Enter');
    await expect(save(page)).toHaveText('Equipment saved.');
    await expect(picker).toBeFocused();
    const box = (await picker.boundingBox())!;
    expect(box.height).toBeGreaterThanOrEqual(48);
    expect(box.x + box.width).toBeLessThanOrEqual(viewport.width);
  });
}
