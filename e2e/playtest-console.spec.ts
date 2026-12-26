import { expect, test } from '@playwright/test';
import { createServer } from 'vite';
import { checkpoint, wrapCheckpoint } from './helpers';

test('Playtest console creates a separate Warrior ready to specialize and resume at the chosen wave', async ({
  page,
}) => {
  const button = (name: string) => page.getByRole('button', { name, exact: true });
  const save = wrapCheckpoint(checkpoint);
  const key = 'simple-rpg.acceptance.save.v29';
  await page.goto('./');
  await page.evaluate((value) => localStorage.setItem('simple-rpg.save.v29', JSON.stringify(value)), save);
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
    await wave.fill('0');
    await button('Create test copy').click();
    await expect(wave).toBeVisible();
    await wave.fill('19');
    await button('Create test copy').click();
    await expect(button('Choose Warrior path')).toBeVisible();
    await button('Choose Warrior path').click();
    await page.getByRole('radio', { name: 'Berserker' }).check();
    await button('Choose Berserker').click();
    await expect(page.getByLabel('Character class')).toHaveText('Berserker');
    await page.reload();
    const data = await page.evaluate((key) => JSON.parse(localStorage.getItem(key)!), key);
    expect(data.slots).toHaveLength(2);
    expect(data.slots[0]).toEqual(save.slots[0]);
    await page
      .getByRole('article', { name: 'Test Adventurer' })
      .getByRole('button', { name: 'Resume' })
      .click();
    await expect(page.getByLabel('Current wave')).toHaveText('Wave 19');
  } finally {
    await page.close();
    await server.close();
  }
});
