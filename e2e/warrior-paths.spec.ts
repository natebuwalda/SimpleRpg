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
test('Spellsword carries only unspent starting Momentum through escape and reload', async ({ page }) => {
  const key = 'simple-rpg.acceptance.save.v29';
  const save = wrapCheckpoint({
    ...checkpoint,
    progression: { ...checkpoint.progression, level: 10 },
    equipment: { weapon: 'weapon:melee:prowess:1', armor: null },
    position: { x: 14, y: 15 },
  });
  const server = await createServer({
    configFile: false,
    cacheDir: 'node_modules/.vite-spellsword',
    base: '/SimpleRpg/acceptance/',
    server: { host: '127.0.0.1', port: 0, watch: null, hmr: false },
  });
  const button = (name: string) => page.getByRole('button', { name, exact: true });
  try {
    await server.listen();
    await page.setViewportSize({ width: 320, height: 568 });
    await page.goto(server.resolvedUrls!.local[0]!);
    await page.evaluate(({ key, save }) => localStorage.setItem(key, JSON.stringify(save)), { key, save });
    await page.reload();
    await button('View').click();
    await button('Choose Warrior path').click();
    await page.getByRole('radio', { name: 'Spellsword' }).check();
    await button('Choose Spellsword').click();
    await expect(page.getByLabel('Character class')).toHaveText('Spellsword');
    await page.reload();
    await button('Resume').click();
    const origin = await mapSpriteOrigin(page, { x: 14, y: 15 });
    expect(
      await spritePixelMismatches(page, './sprites/classes/spellsword.png', origin, 0),
    ).toBeLessThanOrEqual(1);
    await steps(page, 'right');
    await expect(page.locator('.battle-hero-portrait')).toHaveAttribute('src', /spellsword-portrait\.png$/);
    expect(
      await spritePixelMismatches(page, './sprites/classes/spellsword-battle.png', { x: 132, y: 208 }),
    ).toBeLessThanOrEqual(1);
    await expect(button('Execute')).toHaveCount(0);
    await expect(button('Momentum')).toBeEnabled();
    await expect(button('Flame')).toBeDisabled();
    await setCombatFaces(page, Array(40).fill(1));
    await button('Strike').click();
    await expect(button('Flame')).toBeDisabled();
    await setCombatFaces(page, Array(40).fill(1));
    await button('Momentum').click();
    await button('Flame').click();
    await expect(button('Flame')).toHaveAttribute('aria-pressed', 'true');
    await page.evaluate(() => window.scrollTo(0, 0));
    await expect(button('Run')).toBeInViewport({ ratio: 1, timeout: 2000 });
    await button('Siphon').click();
    await expect(button('Siphon')).toHaveAttribute('aria-pressed', 'true');
    await expect(button('Flame')).toHaveAttribute('aria-pressed', 'false');
    await setCombatFaces(page, Array(40).fill(1));
    await button('Strike').click();
    await expect(button('Strike')).toBeDisabled();
    await expect(button('Flame')).toBeDisabled();
    await expect(button('Release Siphon')).toBeEnabled();
    await page.evaluate(() => window.scrollTo(0, 0));
    await expect(button('Release Siphon')).toBeInViewport({ ratio: 1 });
    await button('Release Siphon').click();
    await expect(button('Strike')).toBeEnabled();
    await setCombatFaces(page, Array(40).fill(1));
    await button('Run').click();
    await expect(page.locator('.map-position')).toContainText('Momentum ×0');
    await page.reload();
    await button('Resume').click();
    await expect(page.locator('.map-position')).toContainText('Momentum ×0');
    await steps(page, 'right');
    await setCombatFaces(page, Array(40).fill(1));
    await button('Momentum').click();
    await expect(button('Flame')).toBeEnabled();
    await setCombatFaces(page, [8, 8, 8, 8, 8, ...Array(50).fill(1)]);
    await button('Strike').click();
    await expect(page.getByRole('heading', { name: 'Victory!' })).toBeVisible();
    await expect(page.locator('#screen')).toHaveAttribute('aria-busy', 'false');
    await page.reload();
    await button('Resume').click();
    await expect(page.locator('.map-position')).toContainText('Momentum ×1');
  } finally {
    await page.close();
    await server.close();
  }
});

test('Rage gives one recovery turn before victory or Death by Victory', async ({ page }) => {
  const key = 'simple-rpg.acceptance.save.v29';
  const save = wrapCheckpoint({
    ...checkpoint,
    hp: 3,
    progression: { ...checkpoint.progression, level: 10 },
    equipment: { weapon: 'weapon:melee:prowess:1', armor: null },
    position: { x: 14, y: 15 },
  });
  const server = await createServer({
    configFile: false,
    cacheDir: 'node_modules/.vite-rage',
    base: '/SimpleRpg/acceptance/',
    server: { host: '127.0.0.1', port: 0, watch: null, hmr: false },
  });
  const button = (name: string) => page.getByRole('button', { name, exact: true });
  try {
    await server.listen();
    await page.setViewportSize({ width: 320, height: 568 });
    await page.goto(server.resolvedUrls!.local[0]!);
    await page.evaluate(({ key, save }) => localStorage.setItem(key, JSON.stringify(save)), { key, save });
    await page.reload();
    await button('View').click();
    await button('Choose Warrior path').click();
    await page.getByRole('radio', { name: 'Berserker' }).check();
    await button('Choose Berserker').click();
    await expect(page.getByLabel('Character class')).toHaveText('Berserker');
    await page.reload();
    const before = await page.evaluate((key) => localStorage.getItem(key)!, key);
    await button('Resume').click();
    await setCombatFaces(page, Array(80).fill(1));
    await steps(page, 'right');
    await button('Rage').click();
    await expect(button('Run')).toHaveCount(0);
    for (const [width, height] of [
      [320, 568],
      [844, 390],
      [1280, 800],
      [320, 568],
    ] as const) {
      await page.setViewportSize({ width, height });
      await expect(button('Rampage')).toBeInViewport({ ratio: 1 });
      await expect(page.getByLabel('Damage Debt')).toBeVisible();
    }
    await setCombatFaces(page, [9, 9, 9, 9, 9, ...Array(75).fill(1)]);
    await button('Frenzy').click();
    await expect(button('Accept the Pain')).toBeInViewport({ ratio: 1 });
    await button('Second Wind').click();
    await expect(page.getByRole('heading', { name: 'Victory!' })).toBeVisible();

    await page.evaluate(({ key, before }) => localStorage.setItem(key, before), { key, before });
    await page.reload();
    await button('Resume').click();
    await setCombatFaces(page, Array(80).fill(1));
    await steps(page, 'right');
    await button('Rage').click();
    // Two five-die swings against four Defense each, then three unblocked damage.
    await setCombatFaces(page, [...Array(18).fill(1), 9, 9, 9, ...Array(30).fill(1)]);
    await button('Frenzy').click();
    await expect(page.getByLabel('Damage Debt')).toHaveAttribute('value', '3');
    await setCombatFaces(page, [9, 9, 9, 9, 9, ...Array(40).fill(1)]);
    await button('Frenzy').click();
    await button('Accept the Pain').click();
    await expect(page.getByRole('heading', { name: 'Death by Victory' })).toBeVisible();
    await expect(page.getByText(/Unfortunately, you were also dead/)).toBeVisible();
    await expect(page.getByLabel('Battle rewards')).toHaveCount(0);
  } finally {
    await page.close();
    await server.close();
  }
});
