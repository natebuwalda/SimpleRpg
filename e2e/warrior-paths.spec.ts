import { expect, test } from '@playwright/test';
import { spritePixelMismatches, mapSpriteOrigin } from './sprite-pixels';
import { createServer } from 'vite';
import { checkpoint, wrapCheckpoint, steps, setCombatFaces } from './helpers';

test('level 10 Warriors can defer, choose, reload and switch paths in Acceptance', async ({ page }) => {
  const save = wrapCheckpoint({
    ...checkpoint,
    progression: { ...checkpoint.progression, level: 10 },
    hp: 3,
    equipment: { weapon: 'weapon:melee:prowess:1', armor: null },
    position: { x: 14, y: 15 },
  });
  const button = (name: string) => page.getByRole('button', { name, exact: true });
  const checkWalk = async (path: string) => {
    const origin = await mapSpriteOrigin(page, { x: 14, y: 15 });
    expect(
      await spritePixelMismatches(page, './sprites/classes/' + path + '.png', origin, 0),
    ).toBeLessThanOrEqual(1);
  };
  const checkBattle = async (path: string, width: number, x: number, y: number) => {
    await expect(page.locator('.battle-hero-portrait')).toHaveAttribute(
      'src',
      '/SimpleRpg/acceptance/sprites/classes/' + path + '-portrait.png',
    );
    await expect(page.locator('#canvas canvas')).toHaveAttribute('width', String(width));
    expect(
      await spritePixelMismatches(page, './sprites/classes/' + path + '-battle.png', { x, y }),
    ).toBeLessThanOrEqual(1);
  };
  const load = async (url: string, key: string) => {
    await page.goto(url);
    await page.evaluate(({ key, save }) => localStorage.setItem(key, JSON.stringify(save)), { key, save });
    await page.reload();
    await button('View').click();
  };
  await load('./', 'simple-rpg.save.v29');
  await expect(button('Choose Warrior path')).toHaveCount(0);
  const server = await createServer({
    configFile: false,
    cacheDir: 'node_modules/.vite-warrior-paths',
    base: '/SimpleRpg/acceptance/',
    server: { host: '127.0.0.1', port: 0, watch: null, hmr: false },
  });
  try {
    await server.listen();
    await page.setViewportSize({ width: 320, height: 568 });
    await load(server.resolvedUrls!.local[0]!, 'simple-rpg.acceptance.save.v29');
    await button('Choose Warrior path').click();
    await button('Cancel').click();
    await expect(page.getByLabel('Character class')).toHaveText('Warrior');
    await button('Choose Warrior path').click();
    await button('Choose Champion').click();
    await expect(page.getByLabel('Character class')).toHaveText('Champion');
    await expect(page.locator('.character-portrait')).toHaveAttribute('src', /champion-portrait\.png$/);
    await page.reload();
    await expect(page.locator('.class-sprite')).toHaveAttribute('src', /champion-portrait\.png$/);
    await button('Resume').click();
    await checkWalk('champion');
    await steps(page, 'right');
    await expect(button('Execute')).toBeVisible();
    await expect(button('Rally')).toBeDisabled();
    await expect(button('Log & rolls')).toBeInViewport({ ratio: 1 });
    for (const [width, height] of [
      [320, 568],
      [844, 390],
      [1280, 800],
      [320, 568],
    ] as const) {
      await page.setViewportSize({ width, height });
      await expect(button('Run')).toBeInViewport({ ratio: 1 });
      if (width === 844) await checkBattle('champion', 768, 144, 252);
      if (width === 1280) await checkBattle('champion', 1280, 284, 140);
      if (width === 320) await checkBattle('champion', 704, 132, 208);
    }
    await setCombatFaces(page, Array(30).fill(1));
    await button('Momentum').click();
    await expect(button('Rally')).toBeEnabled();
    await setCombatFaces(page, Array(30).fill(1));
    await button('Rally').click();
    await expect(page.getByLabel('Hero health')).toHaveText('4 / 7 Health');
    await page.reload();
    await button('View').click();
    await button('Switch Warrior path').click();
    await page.getByRole('radio', { name: 'Berserker' }).check();
    await button('Choose Berserker').click();
    await expect(page.getByLabel('Character class')).toHaveText('Berserker');
    await expect(page.locator('.character-portrait')).toHaveAttribute('src', /berserker-portrait\.png$/);
    await page.reload();
    await expect(page.locator('.class-sprite')).toHaveAttribute('src', /berserker-portrait\.png$/);
    await button('Resume').click();
    await checkWalk('berserker');
    await steps(page, 'right');
    await checkBattle('berserker', 704, 132, 208);
    await expect(button('Bloodlust')).toBeDisabled();
    await expect(button('Run')).toBeInViewport({ ratio: 1 });
    await expect(button('Second Wind')).toBeDisabled();
    await setCombatFaces(page, Array(30).fill(1));
    await button('Momentum').click();
    await setCombatFaces(page, Array(30).fill(1));
    await button('Second Wind').click();
    await expect(page.getByLabel('Hero health')).toHaveText('4 / 7 Health');
    await expect(button('Second Wind')).toBeDisabled();
    await expect(button('Execute')).toHaveCount(0);
    await expect(button('Rally')).toHaveCount(0);
    await setCombatFaces(page, Array(40).fill(1));
    await button('Strike').click();
    await setCombatFaces(page, Array(40).fill(1));
    await button('Momentum').click();
    await expect(button('Bloodlust')).toBeEnabled();
    await setCombatFaces(page, [8, ...Array(40).fill(1)]);
    await button('Bloodlust').click();
    await expect(button('Bloodlust')).toBeDisabled();
    await button('Log & rolls').click();
    await expect(page.getByRole('dialog')).toContainText('Bloodlust: Harm tier 1. +1 Momentum.');
    await button('Close').click();
    await button('Run').click();
    await checkWalk('berserker');
  } finally {
    await page.close();
    await server.close();
  }
});
