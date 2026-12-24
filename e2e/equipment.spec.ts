import { expect, test, type Page } from '@playwright/test';
import { attack, checkpoint, readCheckpoint, seed, steps } from './helpers';

const sheet = (page: Page) => page.getByText('Character', { exact: true });
const weapon = (page: Page) => page.getByRole('combobox', { name: 'Weapon setup', exact: true });
const apply = (page: Page) => page.getByRole('button', { name: 'Apply equipment', exact: true });
const preview = (page: Page) => page.getByRole('status', { name: 'Equipment preview' });
const save = (page: Page) => page.getByRole('status', { name: 'Save status' });
const weaponDrop = 'weapon:melee:prowess:3';
const hero = {
  ...checkpoint,
  position: { x: 14, y: 15 },
  hp: 9,
  equipment: { weapon: 'weapon:melee:prowess-resistance:1', armor: 'armor:prowess-resistance:1' } as const,
  inventory: { [weaponDrop]: 1 },
};

test('a narrow equipment preview shows the full selected Epic and both affixes', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 568 });
  const epic = 'weapon:melee:prowess-resistance:3:epic:aid,growth';
  await seed(page, { ...hero, inventory: { [epic]: 1 } });
  await sheet(page).click();
  await expect(weapon(page).getByRole('option', { name: /Epic · Aid · Growth/ })).toBeAttached();
  await weapon(page).selectOption(epic);
  const selection = page.getByLabel('Selected equipment');
  await expect(selection.locator('.rarity-epic')).toHaveText('Epic');
  await expect(selection).toContainText('Aid · Growth');
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
});

test('victory reports loot, keeps it through a failed save, and applies owned gear on a phone', async ({
  page,
}) => {
  await page.addInitScript(() => {
    Math.random = () => 0;
  });
  await seed(page, hero);
  await steps(page, 'right');
  await page.evaluate(() => {
    const write = Storage.prototype.setItem;
    let failed = false;
    Storage.prototype.setItem = function (key, value) {
      if (key.endsWith('.save.v29') && !failed) {
        failed = true;
        throw Error('Quota');
      }
      write.call(this, key, value);
    };
  });
  await attack(page, [...Array(7).fill(8), ...Array(4).fill(1)]);
  await expect(page.getByRole('heading', { name: 'Victory!' })).toBeVisible();
  await expect(
    page.locator('#screen .description').filter({ hasText: /\+1 XP\. \+1 gold\. Found Tier 3 Weapon/ }),
  ).toBeVisible();
  await expect(page.getByLabel('Battle rewards')).toHaveText(/Found Tier 3 Weapon.*Common$/);
  await expect(save(page)).toContainText('cannot be saved');
  expect((await readCheckpoint(page)).gold).toBe('0');
  await page.getByRole('button', { name: 'Retry save' }).tap();
  await expect(save(page)).toContainText('Adventure saved');
  expect((await readCheckpoint(page)).inventory).toEqual({ [weaponDrop]: 2 });
  await page.getByRole('button', { name: 'Return to map' }).tap();
  await sheet(page).click();
  await expect(page.getByLabel('Gold balance')).toHaveText('Gold 1');
  await expect(page.getByLabel('Inventory')).toContainText('Tier 3 Weapon · Melee · +6 Prowess · Common ×2');
  await weapon(page).selectOption(weaponDrop);
  await expect(preview(page)).toContainText('Strike 7d10 → 12d10 (+5 dice)');
  expect((await readCheckpoint(page)).equipment).toEqual(hero.equipment);
  await apply(page).tap();
  await expect(save(page)).toHaveText('Equipment saved.');
  await expect(page.getByLabel('Combat pools')).toHaveText('Strike 12d10 · Defense 5d10');
  await expect(page.getByLabel('Hero health')).toHaveText('9 / 13 Health');
  const durable = await readCheckpoint(page);
  expect(durable.inventory).toEqual({ [weaponDrop]: 1, [hero.equipment.weapon]: 1 });
  await page.reload();
  await page.getByRole('button', { name: 'View', exact: true }).tap();
  await expect(page.getByLabel('Equipped weapon')).toHaveText('Tier 3 Weapon · Melee · +6 Prowess · Common');
  await expect(page.getByLabel('Gold balance')).toHaveText('Gold 1');
});

test('the preview rejects unowned and wrong-slot options', async ({ page }) => {
  await seed(page, hero);
  await sheet(page).click();
  const picker = weapon(page);
  for (const id of ['weapon:melee:cunning:2', 'armor:resistance:1']) {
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

test('equipment previews Health lost to the new cap without healing on the reverse swap', async ({
  page,
}) => {
  const durableWeapon = 'weapon:melee:prowess-resistance:4';
  const scoutingWeapon = 'weapon:melee:cunning:2';
  await seed(page, {
    ...checkpoint,
    hp: 21,
    character: { ...checkpoint.character, attributes: { prowess: 5, cunning: 1, resistance: 2 } },
    equipment: { weapon: durableWeapon, armor: 'armor:prowess-resistance:3' },
    inventory: { [scoutingWeapon]: 1 },
    activeElixir: { item: 'cunning-elixir:common:1', remaining: 1 },
  });
  await sheet(page).click();
  await expect(preview(page)).toHaveText('No stat or action changes.');
  await weapon(page).selectOption(scoutingWeapon);
  await expect(preview(page)).toContainText('Cunning 2 → 6 (+4)');
  await expect(preview(page)).toContainText('Health 21/21 → 13/13 (−8 current Health, −8 max Health)');
  await expect(page.getByLabel('Hero health')).toHaveText('21 / 21 Health');
  expect((await readCheckpoint(page)).hp).toBe(21);
  await apply(page).tap();
  await expect(page.getByLabel('Hero health')).toHaveText('13 / 13 Health');
  await expect(preview(page)).toHaveText('No stat or action changes.');
  await weapon(page).selectOption(durableWeapon);
  await expect(preview(page)).toContainText('Health 13/13 → 13/21 (+8 max Health)');
  await apply(page).tap();
  await expect(page.getByLabel('Hero health')).toHaveText('13 / 21 Health');
  await page.reload();
  await page.getByRole('button', { name: 'Resume', exact: true }).tap();
  await expect(page.getByLabel('Hero health')).toHaveText('13 / 21 Health');
});

test('stat-equivalent gear still previews its action change', async ({ page }) => {
  const replacement = 'weapon:melee:cunning:1:rare:harm';
  await seed(page, {
    ...checkpoint,
    equipment: { weapon: 'weapon:melee:cunning:1:rare:aid', armor: null },
    inventory: { [replacement]: 1 },
  });
  await sheet(page).click();
  await weapon(page).selectOption(replacement);
  await expect(preview(page)).toHaveText(/^[\s]*Aid T1 lost\s+Harm T1 gained[\s]*$/);
  await expect(apply(page)).toBeEnabled();
});

for (const viewport of [
  { width: 320, height: 568 },
  { width: 390, height: 844 },
  { width: 844, height: 390 },
]) {
  test(`equipment preview and Apply work with keyboard at ${viewport.width}×${viewport.height}`, async ({
    page,
  }) => {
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
    await expect(preview(page)).toContainText('Strike 5d10 → 11d10 (+6 dice)');
    await expect(preview(page)).not.toContainText('Defense');
    await apply(page).focus();
    await page.keyboard.press('Enter');
    await expect(save(page)).toHaveText('Equipment saved.');
    await expect(picker).toBeFocused();
    const box = (await picker.boundingBox())!;
    expect(box.height).toBeGreaterThanOrEqual(48);
    expect(box.x + box.width).toBeLessThanOrEqual(viewport.width);
  });
}
