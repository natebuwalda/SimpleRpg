import { expect, test } from '@playwright/test';
import { checkpoint, readRoster, wrapCheckpoint } from './helpers';

test('legacy heroes share a Vault while worn gear stays with the wearer after reload', async ({
  page,
}, info) => {
  const weapon = 'weapon:melee:prowess:3';
  const first = wrapCheckpoint({ ...checkpoint, gold: '12', inventory: { [weapon]: 1 } }).slots[0]!;
  const second = wrapCheckpoint({
    ...checkpoint,
    gold: '5',
    character: { ...checkpoint.character, name: 'Rowan' },
  }).slots[0]!;
  second.id = '00000000-0000-4000-8000-000000000002';
  second.shared.materials = { 'armor:1': 3 };
  const legacy = JSON.stringify({ version: 29, slots: [first, second] });
  await page.goto('./');
  await page.evaluate((bytes) => localStorage.setItem('simple-rpg.save.v29', bytes), legacy);
  await page.reload();
  const panel = page.locator('.roster-vault');
  const toggle = panel.locator('summary');
  await toggle.click();
  await expect(panel).toContainText('17 Gold');
  await expect(panel).toContainText('Tier 3 Weapon');
  await expect(panel).toContainText('Armor Material');
  for (const width of [320, 1280]) {
    await page.setViewportSize({ width, height: width === 320 ? 568 : 800 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
    await page.screenshot({ path: info.outputPath('vault-' + width + '.png') });
  }
  await toggle.click();
  await page
    .getByRole('article', { name: 'Rowan' })
    .getByRole('button', { name: 'Resume', exact: true })
    .click();
  await page.getByText('Character', { exact: true }).click();
  await page.getByRole('combobox', { name: 'Weapon setup', exact: true }).selectOption(weapon);
  await page.getByRole('button', { name: 'Apply equipment', exact: true }).click();
  await expect(page.getByRole('status', { name: 'Save status' })).toHaveText('Equipment saved.');
  await page.reload();
  await toggle.click();
  await expect(panel).toContainText('No spare gear.');
  const saved = await readRoster(page);
  expect(saved.slots[0]!.shared.equipment.weapon).toBeNull();
  expect(saved.slots[1]!.shared.equipment.weapon).toBe(weapon);
  expect(await page.evaluate(() => localStorage.getItem('simple-rpg.save.v29'))).toBe(legacy);
});
