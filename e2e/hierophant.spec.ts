import { test, expect, type Page } from '@playwright/test';
import { createServer } from 'vite';
import { mapSpriteOrigin, spritePixelMismatches } from './sprite-pixels';
import { checkpoint, wrapCheckpoint, steps, setCombatFaces } from './helpers';

async function clericPath(
  page: Page,
  path: 'Hierophant' | 'Paladin' | 'Priest' | 'Cultist',
  run: (button: (name: string) => ReturnType<Page['getByRole']>) => Promise<void>,
) {
  const button = (name: string) => page.getByRole('button', { name, exact: true });
  const save = wrapCheckpoint({
    ...checkpoint,
    ...(path === 'Priest' && { activeElixir: { item: 'prowess-elixir:rare:1' as const, remaining: 2 } }),
    equipment:
      path === 'Cultist'
        ? { weapon: 'weapon:magic:cunning:1', armor: null }
        : path === 'Paladin'
          ? { weapon: 'weapon:melee:prowess:1', armor: null }
          : checkpoint.equipment,
    character: { ...checkpoint.character, classId: 'cleric' },
    progression: {
      ...checkpoint.progression,
      level: 10,
      investments: {
        ...checkpoint.progression.investments,
        skills: {
          ...checkpoint.progression.investments.skills,
          arcana: 7,
          medicine: path === 'Cultist' ? 0 : 5,
          willpower: path === 'Cultist' ? 5 : 0,
          defense: 6,
        },
      },
    },
    currentResources: path === 'Paladin' ? 3 : path === 'Cultist' ? 2 : 0,
    position: { x: 14, y: 15 },
  });
  const server = await createServer({
    configFile: false,
    cacheDir: 'node_modules/.vite-' + path,
    base: '/SimpleRpg/acceptance/',
    server: { host: '127.0.0.1', port: 0, watch: null, hmr: false },
  });
  try {
    await server.listen();
    await page.setViewportSize({ width: 320, height: 568 });
    await page.goto(server.resolvedUrls!.local[0]!);
    await page.evaluate(
      (v) => localStorage.setItem('simple-rpg.acceptance.save.v30', JSON.stringify(v)),
      save,
    );
    await page.reload();
    await button('View').click();
    await button('Choose Cleric path').click({ timeout: 5000 });
    await page.getByRole('radio', { name: path }).check();
    await button('Choose ' + path).click();
    await expect(page.getByLabel('Character class')).toHaveText(path);
    await page.reload();
    await button('Resume').click();
    const art = './sprites/classes/' + path.toLowerCase();
    const origin = await mapSpriteOrigin(page, { x: 14, y: 15 });
    expect(await spritePixelMismatches(page, art + '.png', origin, 0)).toBeLessThanOrEqual(1);
    await steps(page, 'right');
    const portrait = page.locator('.battle-hero-portrait');
    await expect(portrait).toHaveAttribute('src', new RegExp('/' + path.toLowerCase() + '-portrait[.]png$'));
    await expect(portrait).toHaveJSProperty('naturalWidth', 128);
    expect(await spritePixelMismatches(page, art + '-battle.png', { x: 132, y: 208 })).toBeLessThanOrEqual(1);
    await run(button);
  } finally {
    await page.close();
    await server.close();
  }
}
test('Hierophant keeps Devotion after escape and previews the same bonus dice on phone and desktop', async ({
  page,
}) => {
  await clericPath(page, 'Hierophant', async (button) => {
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
      // Floating combat text can outlast the action lock and overlap the sprite.
      await expect
        .poll(() => spritePixelMismatches(page, './sprites/classes/hierophant-battle.png', { x, y }))
        .toBeLessThanOrEqual(1);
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
    await expect(page.locator('[aria-label="Devotion"]:not([role=meter])')).toHaveText('4 / 5 Devotion');
    await expect(page.getByLabel('Character class')).toHaveText('Hierophant');
  });
});
test('Paladin switches Presence with melee strikes and keeps all controls in view', async ({ page }) => {
  await clericPath(page, 'Paladin', async (button) => {
    const presence = page.getByRole('group', { name: 'Divine Presence' });
    await expect(presence).toContainText('Neutral');
    await expect(button('Smite')).toHaveCount(0);
    await setCombatFaces(page, Array(150).fill(1));
    await button('Consecrate').tap();
    await expect(button('Judgment')).toBeEnabled();
    await expect(presence).toContainText('Inspiration · 8d10');
    for (const [width, height] of [
      [320, 568],
      [844, 390],
      [1280, 800],
    ] as const) {
      await page.setViewportSize({ width, height });
      await page.evaluate(() => window.scrollTo(0, 0));
      for (const label of ['Strike', 'Consecrate', 'Desecrate', 'Judgment', 'Domination', 'Run']) {
        await expect(button(label)).toBeInViewport({ ratio: 1, timeout: 2500 });
        expect(
          await button(label).evaluate((b) => {
            const range = document.createRange();
            range.selectNodeContents(b);
            return (
              range.getBoundingClientRect().width <= b.clientWidth && range.getClientRects().length === 1
            );
          }),
          label + ' at ' + width,
        ).toBe(true);
      }
    }
    await button('Judgment').click();
    await button('Desecrate').click();
    await expect(presence).toContainText('Fear · 6d10');
    await button('Domination').click();
    await expect(presence).toContainText('Neutral');
  });
});

test('Priest can build Devotion from empty, inspect costs and invoke a Miracle', async ({ page }) => {
  await clericPath(page, 'Priest', async (button) => {
    await setCombatFaces(page, Array(300).fill(1));
    const panel = page.getByRole('group', { name: 'Priest powers' });
    await expect(panel).toContainText('Sanctuary · 0d10');
    await expect(button('Heal')).toHaveCount(0);
    await button('Miracles').tap();
    await expect(button('Invoke')).toBeDisabled();
    await button('Cancel').tap();
    await expect(button('Miracles')).toBeFocused();
    for (let i = 0; i < 3; i++) await button('Prayer').tap();
    await expect(panel).toContainText('Sanctuary · 4d10');
    for (const [width, height] of [
      [320, 568],
      [844, 390],
      [1280, 800],
    ] as const) {
      await page.setViewportSize({ width, height });
      await page.evaluate(() => window.scrollTo(0, 0));
      for (const label of ['Strike', 'Prayer', 'Divine Light', 'Miracles', 'Run'])
        await expect(button(label)).toBeInViewport({ ratio: 1, timeout: 2500 });
      await button('Miracles').click();
      const dialog = page.getByRole('dialog', { name: 'Miracles' });
      await expect(dialog.getByRole('radio')).toHaveCount(4);
      await dialog.getByRole('radio', { name: 'Divine Wrath' }).check();
      await expect(dialog).toContainText('10 damage before Defense');
      await expect(dialog.getByRole('status')).toContainText('2 Devotion left · Sanctuary 1d10');
      await expect(button('Invoke')).toBeInViewport({ ratio: 1 });
      await expect(dialog.getByRole('radio', { name: 'Divine Intervention' })).toBeInViewport({ ratio: 1 });
      await button('Cancel').click();
    }
    await button('Miracles').click();
    await page.getByRole('radio', { name: 'Divine Intervention' }).check();
    await button('Invoke').click();
    await expect(page.getByRole('meter', { name: 'Devotion' })).toHaveAttribute('aria-valuenow', '1');
    await expect(page.locator('[data-status-id="divine-intervention"]')).toBeVisible();
    await page.setViewportSize({ width: 844, height: 390 });
    await page.evaluate(() => window.scrollTo(0, 0));
    await expect(page.locator('.combat-hero .status-chit')).toHaveCount(2);
    await expect(page.locator('.hero-region')).not.toContainText('undefined');
    await expect(button('Run')).toBeInViewport({ ratio: 1, timeout: 2000 });
    await button('Run').click();
    await expect(page.getByLabel('Position')).toHaveText('14, 15');
    await expect(page.getByRole('status', { name: 'Save status' })).toContainText('Adventure saved');
    await page.reload();
    await button('View').click();
    await expect(page.locator('[aria-label="Devotion"]:not([role=meter])')).toHaveText('1 / 5 Devotion');
  });
});
test('Cultist sees a lethal price, escapes through Absolution or lets the demon collect', async ({
  page,
}) => {
  await clericPath(page, 'Cultist', async (button) => {
    await setCombatFaces(page, Array(400).fill(1));
    const forecast = page.getByRole('group', { name: 'Pact forecast' });
    const input = page.getByRole('spinbutton', { name: 'Rank · 0 dismisses' });
    await expect(button('Smite')).toHaveCount(0);
    for (const [width, height] of [
      [320, 568],
      [844, 390],
      [1280, 800],
    ] as const) {
      await page.setViewportSize({ width, height });
      await page.evaluate(() => window.scrollTo(0, 0));
      for (const label of ['Magic', 'Blood Offering', 'Absolution', 'Pacts', 'Run'])
        await expect(button(label)).toBeInViewport({ ratio: 1, timeout: 2500 });
      await button('Pacts').tap();
      await expect(page.getByRole('radio')).toHaveCount(5);
      await input.fill('5');
      await expect(page.locator('#submenu-preview')).toContainText('FATAL');
      await expect(button('Sign Pact')).toBeEnabled();
      await expect(page.locator('#submenu-preview')).toBeInViewport({ ratio: 1 });
      await button('Cancel').click();
    }
    await button('Pacts').click();
    await input.fill('3');
    await button('Sign Pact').click();
    await expect(forecast).toContainText('FATAL');
    await button('Absolution').click();
    await expect(forecast).toContainText('No Pacts');
    await expect(page.getByLabel('Hero health')).toHaveText('4 / 5 Health');
    await button('Pacts').click();
    await input.fill('1');
    await button('Sign Pact').click();
    await button('Pacts').click();
    await button('Decrease amount').click();
    await button('Change Pact').click();
    await expect(forecast).toContainText('No Pacts');
    await button('Pacts').click();
    await input.fill('3');
    await button('Sign Pact').click();
    await expect(page.getByText('Your debts have been collected.', { exact: true })).toBeVisible();
    await expect(page.locator('#canvas')).toHaveAttribute('aria-description', /demon/);
    await button('Restart adventure').click();
    await expect(page.getByLabel('Position')).toBeVisible();
  });
});
