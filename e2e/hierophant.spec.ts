import { test, expect } from '@playwright/test';
import { createServer } from 'vite';
import { mapSpriteOrigin, spritePixelMismatches } from './sprite-pixels';
import { checkpoint, wrapCheckpoint, steps, setCombatFaces } from './helpers';

test('Hierophant keeps Devotion after escape and previews the same bonus dice on phone and desktop', async ({
  page,
}) => {
  const button = (name: string) => page.getByRole('button', { name, exact: true });
  const save = wrapCheckpoint({
    ...checkpoint,
    character: { ...checkpoint.character, classId: 'cleric' },
    progression: {
      ...checkpoint.progression,
      level: 10,
      investments: {
        ...checkpoint.progression.investments,
        skills: { ...checkpoint.progression.investments.skills, arcana: 7, medicine: 5, defense: 6 },
      },
    },
    currentResources: 0,
    position: { x: 14, y: 15 },
  });
  const server = await createServer({
    configFile: false,
    cacheDir: 'node_modules/.vite-hierophant',
    base: '/SimpleRpg/acceptance/',
    server: { host: '127.0.0.1', port: 0, watch: null, hmr: false },
  });
  try {
    await server.listen();
    await page.setViewportSize({ width: 320, height: 568 });
    await page.goto(server.resolvedUrls!.local[0]!);
    await page.evaluate(
      (v) => localStorage.setItem('simple-rpg.acceptance.save.v29', JSON.stringify(v)),
      save,
    );
    await page.reload();
    await button('View').click();
    await button('Choose Cleric path').click({ timeout: 5000 });
    await page.getByRole('radio', { name: 'Hierophant' }).check();
    await button('Choose Hierophant').click();
    await expect(page.getByLabel('Character class')).toHaveText('Hierophant');
    await page.reload();
    await button('Resume').click();
    const origin = await mapSpriteOrigin(page, { x: 14, y: 15 });
    expect(await spritePixelMismatches(page, './sprites/classes/cleric.png', origin, 0)).toBeLessThanOrEqual(
      1,
    );
    await steps(page, 'right');
    await expect(page.locator('.battle-hero-portrait')).toHaveAttribute('src', /\/cleric-portrait\.png$/);
    const bonus = page.getByRole('group', { name: 'Equilibrium' });
    await expect(bonus).toContainText('+0%');
    await expect(button('Heal')).toBeDisabled();
    await setCombatFaces(page, Array(80).fill(1));
    await button('Balance').tap();
    await expect(button('Balance')).toBeDisabled();
    await expect(page.getByRole('meter', { name: 'Devotion' })).toHaveAttribute('aria-valuenow', '3');
    await expect(bonus).toContainText('+25%');
    for (const label of ['Smite 12d10 (+2)', 'Heal 10d10 (+2)', 'Defense 12d10 (+2)'])
      await expect(bonus).toContainText(label);
    for (const [width, height, buffer, x, y] of [
      [320, 568, 704, 132, 208],
      [844, 390, 768, 144, 252],
      [1280, 800, 1280, 284, 140],
    ] as const) {
      await page.setViewportSize({ width, height });
      await page.evaluate(() => window.scrollTo(0, 0));
      await expect(button('Strike')).toBeEnabled();
      await expect(page.locator('#canvas canvas')).toHaveAttribute('width', String(buffer));
      expect(
        await spritePixelMismatches(page, './sprites/classes/hierophant-battle.png', { x, y }),
      ).toBeLessThanOrEqual(1);
      for (const control of [bonus, button('Balance'), button('Smite'), button('Run')])
        await expect(control).toBeInViewport({ ratio: 1 });
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
    }
    await setCombatFaces(page, Array(80).fill(1));
    await button('Smite').click();
    await expect(bonus).toContainText('+12.5%');
    await expect(bonus).toContainText('Defense 11d10 (+1)');
    await button('Run').click();
    await expect(page.getByLabel('Position')).toHaveText('14, 15');
    await page.reload();
    await button('View').click();
    await expect(page.getByLabel('Resources', { exact: true })).toHaveText('4 / 5 Resources');
    await expect(page.getByLabel('Character class')).toHaveText('Hierophant');
  } finally {
    await page.close();
    await server.close();
  }
});
