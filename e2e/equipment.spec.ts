import { expect, test, type Page } from '@playwright/test';
import { attack, checkpoint, seed, steps, walkToEncounter, worldWithSpecies } from './helpers';

const sheet = (page: Page) => page.getByText('Character', { exact: true });
const weapon = (page: Page) => page.getByRole('combobox', { name: 'Weapon setup', exact: true });
const armor = (page: Page) => page.getByRole('combobox', { name: 'Armor', exact: true });
const apply = (page: Page) => page.getByRole('button', { name: 'Apply equipment', exact: true });
const preview = (page: Page) => page.getByRole('status', { name: 'Equipment preview', exact: true });
const pools = (page: Page) => page.getByLabel('Combat pools', { exact: true });
const saveStatus = (page: Page) => page.getByRole('status', { name: 'Save status', exact: true });
const readSave = (page: Page) => page.evaluate(() => localStorage.getItem('simple-rpg.save.v18'));

test('a preview is separate from saved gear, and equipped pools reach combat and reload', async ({ page }) => {
  await seed(page, { ...checkpoint, position: { x: 14, y: 15 } });
  await sheet(page).click();
  const before = await readSave(page);
  await expect(apply(page)).toBeDisabled();
  await expect(weapon(page).getByRole('option', { name: /Tier 2 Weapon 1.*Wave 4/ })).toBeDisabled();
  await weapon(page).selectOption('t1-weapon-1');
  await armor(page).selectOption('t1-armor-1');
  await expect(preview(page)).toHaveText('Melee 6d10 · Defense 4d10 · Initiative 7d10');
  await expect(pools(page)).toHaveText('Melee 5d10 · Defense 4d10');
  expect(await readSave(page)).toBe(before);
  await apply(page).tap();
  await expect(saveStatus(page)).toHaveText('Equipment saved.');
  await expect(apply(page)).toBeDisabled();
  await expect(pools(page)).toHaveText('Melee 6d10 · Defense 4d10');
  expect(JSON.parse((await readSave(page))!).slots[0]).toMatchObject({ revision: 2, checkpoint: {
    equipment: { unlockedTier: 1, weapon: 't1-weapon-1', armor: 't1-armor-1' },
  } });
  await steps(page, 'right');
  await expect(page.locator('.combat-result')).toContainText('Melee 6d10');
  await expect(weapon(page)).toHaveCount(0);
  await page.reload();
  await page.getByRole('button', { name: 'View', exact: true }).tap();
  await expect(page.getByLabel('Equipped weapon')).toHaveText('Tier 1 Weapon 1');
  await expect(page.getByLabel('Equipped armor')).toHaveText('Tier 1 Armor 1');
  await page.getByRole('button', { name: 'Resume adventure' }).tap();
  await sheet(page).click();
  await expect(weapon(page)).toHaveValue('t1-weapon-1');
  await expect(armor(page)).toHaveValue('t1-armor-1');
  await weapon(page).selectOption('');
  await armor(page).selectOption('');
  await apply(page).tap();
  await expect(pools(page)).toHaveText('Melee 5d10 · Defense 4d10');
});

test('wave 8 unlocks all Tier 3 options and a Warrior retains the loadout on Restart', async ({ page }) => {
  await seed(page, { ...checkpoint, wave: 7, world: worldWithSpecies(checkpoint.world, ['pudding', 'thug', 'warg']), completedEncounterIds: checkpoint.world.encounters.map(slime => slime.id) });
  await sheet(page).click();
  await expect(armor(page).getByRole('option', { name: /Tier 3 Armor 1.*Wave 8/ })).toBeDisabled();
  // Keep the named target reachable without crossing the other two encounters.
  await page.evaluate(() => { Math.random = () => .026; });
  await page.getByRole('button', { name: 'Find more monsters' }).tap();
  await expect(page.getByLabel('Current wave')).toHaveText('Wave 8');
  for (const [control, label] of [[weapon(page), 'Weapon'], [armor(page), 'Armor']] as const) {
    for (const number of [1, 2]) await expect(control.getByRole('option', { name: new RegExp(`Tier 3 ${label} ${number}`) })).toBeEnabled();
  }
  await weapon(page).selectOption('t3-weapon-2');
  await armor(page).selectOption('t3-armor-1');
  await expect(preview(page)).toHaveText('Melee 5d10 · Defense 7d10 · Initiative 8d10');
  await apply(page).tap();
  await expect(page.getByLabel('Equipped armor')).toHaveText('Tier 3 Armor 1');
  await armor(page).selectOption('t3-armor-2');
  await expect(preview(page)).toHaveText('Melee 5d10 · Defense 9d10 · Initiative 6d10');
  await apply(page).tap();
  await expect(pools(page)).toHaveText('Melee 5d10 · Defense 9d10');
  await walkToEncounter(page, 'ooze');
  await expect(page.getByRole('heading', { name: 'Ooze', exact: true })).toBeVisible();
  await attack(page, [...Array(12).fill(1), ...Array(7).fill(8), ...Array(9).fill(1)]);
  await expect(page.getByRole('heading', { name: 'Defeated' })).toBeVisible();
  await page.getByRole('button', { name: 'Restart', exact: true }).tap();
  await expect(page.getByLabel('Current wave')).toHaveText('Wave 1');
  await expect(page.getByLabel('Hero health')).toHaveText('5 / 5 HP');
  if (!(await weapon(page).isVisible())) await sheet(page).click();
  await expect(armor(page)).toHaveValue('t3-armor-2');
  await expect(pools(page)).toHaveText('Melee 5d10 · Defense 9d10');
});

test('a failed save retains the draft for retry and a stale tab cannot overwrite it', async ({ page, context }) => {
  await seed(page);
  await sheet(page).click();
  const second = await context.newPage();
  await second.goto('./');
  await second.getByRole('button', { name: 'Resume', exact: true }).tap();
  await sheet(second).click();
  await armor(second).selectOption('t1-armor-2');

  await page.bringToFront();
  const before = await readSave(page);
  await page.evaluate(() => {
    const write = Storage.prototype.setItem;
    let failed = false;
    Storage.prototype.setItem = function (key, value) {
      if (key.endsWith('.save.v18') && !failed) { failed = true; throw Error('quota'); }
      write.call(this, key, value);
    };
  });
  await weapon(page).selectOption('t1-weapon-1');
  await apply(page).tap();
  await expect(saveStatus(page)).toContainText('cannot be saved');
  expect(await readSave(page)).toBe(before);
  await expect(weapon(page)).toHaveValue('t1-weapon-1');
  await expect(pools(page)).toHaveText('Melee 5d10 · Defense 4d10');
  await apply(page).tap();
  await expect(saveStatus(page)).toHaveText('Equipment saved.');

  await second.bringToFront();
  await apply(second).tap();
  await expect(saveStatus(second)).toContainText('changed in another tab');
  await expect(apply(second)).toBeDisabled();
  expect(JSON.parse((await readSave(second))!).slots[0].checkpoint.equipment).toEqual({ unlockedTier: 1, weapon: 't1-weapon-1', armor: null });
});

for (const viewport of [{ width: 320, height: 568 }, { width: 390, height: 844 }, { width: 844, height: 390 }]) {
  test(`equipment controls support keyboard and focus at ${viewport.width}×${viewport.height}`, async ({ page }) => {
    await page.setViewportSize(viewport);
    await seed(page);
    await sheet(page).focus();
    await page.keyboard.press('Enter');
    const picker = weapon(page);
    await picker.focus();
    await page.keyboard.press('ArrowDown');
    await page.keyboard.press('Enter');
    await expect(picker).toHaveValue('t1-weapon-1');
    await expect(picker).toBeFocused();
    await expect(preview(page)).toContainText('Melee 6d10');
    await apply(page).focus();
    await page.keyboard.press('Enter');
    await expect(saveStatus(page)).toHaveText('Equipment saved.');
    await expect(picker).toBeFocused();
    const box = (await picker.boundingBox())!;
    expect(box.height).toBeGreaterThanOrEqual(48);
    expect(box.x + box.width).toBeLessThanOrEqual(viewport.width);
  });
}
