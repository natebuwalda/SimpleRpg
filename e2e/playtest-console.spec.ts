import { expect, test } from '@playwright/test';
import { createServer } from 'vite';
import { checkpoint, wrapCheckpoint, readRoster } from './helpers';

test('Playtest console creates a separate Warrior ready to specialize and resume at the chosen wave', async ({
  page,
}) => {
  const button = (name: string) => page.getByRole('button', { name, exact: true });
  const save = wrapCheckpoint(checkpoint);
  const key = 'simple-rpg.acceptance.save.v30';
  await page.goto('./');
  await page.evaluate((value) => localStorage.setItem('simple-rpg.save.v30', JSON.stringify(value)), save);
  await page.reload();
  await button('View').click();
  await expect(button('Playtest console')).toHaveCount(0);
  const server = await createServer({
    configFile: false,
    cacheDir: 'node_modules/.vite-console',
    base: '/SimpleRpg/acceptance/',
    server: { host: '127.0.0.1', port: 0, watch: null, hmr: false },
  });
  try {
    await server.listen();
    await page.setViewportSize({ width: 320, height: 568 });
    await page.goto(server.resolvedUrls!.local[0]!);
    await page.evaluate(({ key, save }) => localStorage.setItem(key, JSON.stringify(save)), { key, save });
    await page.reload();
    await button('View').click();
    await expect(button('Choose Warrior path')).toHaveCount(0);
    await button('Playtest console').click();
    await expect(page.getByLabel('Character level', { exact: true })).toHaveValue('10');
    await page.keyboard.press('Escape');
    await expect(button('Playtest console')).toBeFocused();
    await button('Playtest console').click();
    const wave = page.getByLabel('Adventure wave', { exact: true });
    const panel = page.getByRole('dialog', { name: 'Playtest console' });
    await expect(panel).toContainText('Tier 4 Weapon · Melee');
    const weapon = panel.getByRole('combobox', { name: 'Weapon' });
    const armor = panel.getByRole('combobox', { name: 'Armor' });
    const supplies = panel.getByRole('combobox', { name: 'Supplies' });
    await expect(supplies).toHaveValue('rare');
    await expect(panel).toContainText('Tier 4 · 5 Health Potions (+6 HP each)');
    await supplies.selectOption('keep');
    await expect(panel).toContainText('No items added.');
    await supplies.selectOption('epic');
    await expect(panel).toContainText('Tier 4 · 5 Health Potions (+7 HP each)');
    await armor.selectOption({ label: 'Keep current' });
    await expect(panel).toContainText('Empty');
    await armor.selectOption({ label: 'Resistance' });
    await expect(weapon).toHaveValue('Match wave');
    await expect(button('Create test copy')).toBeInViewport({ ratio: 1 });
    expect(await panel.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true);
    await wave.fill('0');
    await button('Create test copy').click();
    await expect(wave).toBeVisible();
    await wave.fill('19');
    await expect(panel).toContainText('Tier 5 · 5 Health Potions (+8 HP each)');
    await expect(panel).toContainText('Tier 5 Armor · +10 Resistance');
    await expect(panel).toContainText('Tier 5 Weapon · Melee');
    await button('Create test copy').click();
    await expect(button('Choose Warrior path')).toBeVisible();
    await button('Choose Warrior path').click();
    await page.getByRole('radio', { name: 'Berserker' }).check();
    await button('Choose Berserker').click();
    await expect(page.getByLabel('Character class')).toHaveText('Berserker');
    await page.reload();
    const data = await readRoster(page, key);
    expect(data.slots).toHaveLength(2);
    expect(data.vault).toEqual(save.vault);
    expect(data.slots[1]!.playtest).toBe(true);
    expect(data.slots[0]).toEqual(save.slots[0]);
    expect(data.slots[1]!.shared.consumables).toMatchObject({
      'health-potion:epic:5': 5,
      'resource-potion:epic:5': 3,
      'cunning-elixir:epic:5': 1,
    });
    expect(data.slots[1]!.shared.equipment).toEqual({
      weapon: 'weapon:melee:prowess-resistance:5',
      armor: 'armor:resistance:5',
    });
    await expect(page.getByRole('article', { name: 'Test Adventurer' })).toContainText(
      '18 skill points available',
    );
    await page
      .getByRole('article', { name: 'Test Adventurer' })
      .getByRole('button', { name: 'Resume' })
      .click();
    await expect(page.getByLabel('Current wave')).toHaveText('Wave 19');
    await page.getByText('Items', { exact: true }).tap();
    await expect(page.locator('[data-item-choice]')).toHaveValue('health-potion:epic:5');
  } finally {
    await page.close();
    await server.close();
  }
});
