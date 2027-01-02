import { test, expect } from '@playwright/test';
import { createServer } from 'vite';
import { checkpoint, wrapCheckpoint, steps, setCombatFaces } from './helpers';
test('Necromancer prepares and raises four groups, keeps them after escape and reload', async ({
  page,
}, info) => {
  const save = wrapCheckpoint({
    ...checkpoint,
    character: { ...checkpoint.character, classId: 'wizard' },
    progression: { ...checkpoint.progression, level: 10 },
    equipment: { weapon: 'weapon:magic:cunning:6', armor: 'armor:cunning-resistance:6' },
    position: { x: 14, y: 15 },
  });
  const server = await createServer({
    configFile: false,
    cacheDir: 'node_modules/.vite-necromancer',
    base: '/SimpleRpg/acceptance/',
    server: { host: '127.0.0.1', port: 0, watch: null, hmr: false },
  });
  const button = (name: string) => page.getByRole('button', { name, exact: true });
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  try {
    await server.listen();
    await page.setViewportSize({ width: 320, height: 568 });
    await page.goto(server.resolvedUrls!.local[0]!);
    await page.evaluate(
      (value) => localStorage.setItem('simple-rpg.acceptance.save.v30', JSON.stringify(value)),
      save,
    );
    await page.reload();
    await button('View').click();
    await button('Choose Wizard path').click();
    await page.getByRole('radio', { name: 'Necromancer' }).check();
    await button('Choose Necromancer').click();
    await expect(page.getByLabel('Character class')).toHaveText('Necromancer');
    const portrait = '/SimpleRpg/acceptance/sprites/classes/necromancer-portrait.png';
    await expect(page.locator('.character-portrait')).toHaveAttribute('src', portrait);
    const atlas = page.waitForResponse('**/sprites/classes/necromancer.png');
    await page.reload();
    await expect(page.locator('.class-sprite')).toHaveAttribute('src', portrait);
    await button('Resume').click();
    await expect(page.locator('.map-rail-portrait')).toHaveAttribute('src', portrait);
    expect((await atlas).ok()).toBe(true);
    await expect(button('Raise Dead')).toBeInViewport({ ratio: 1 });
    await page.screenshot({ path: info.outputPath('map-study.png') });
    await button('Study').click();
    await page.getByRole('radio', { name: 'Skeleton', exact: true }).check();
    await page.getByLabel('Number of servants').fill('3');
    await button('Prepare Skeleton').click();
    await button('Raise Dead').click();
    await button('Raise Skeleton').click();
    await expect(page.getByText(/Undead ×3/)).toBeVisible();
    await page.reload();
    await button('Resume').click();
    await steps(page, 'right');
    await expect(page.locator('.hero-row')).toHaveText('Back row');
    await expect(page.locator('.battle-hero-portrait')).toHaveAttribute('src', portrait);
    await setCombatFaces(page, Array(2500).fill(1));
    await expect(button('Magic')).toBeVisible();
    await expect(button('Nuke')).toHaveCount(0);
    for (const [name, count] of [
      ['Zombie', 2],
      ['Skeletal Archer', 1],
      ['Death Knight', 1],
    ] as const) {
      await button('Study').click();
      await page.getByRole('radio', { name, exact: true }).check();
      await page.getByLabel('Number of servants').fill(String(count));
      await button('Prepare ' + name).click();
      const health = page.getByRole('meter', { name: name + ' Health' });
      await expect(health).toHaveAttribute('aria-valuenow', '0');
      await button('Raise Dead').click();
      await page.getByRole('radio', { name, exact: true }).check();
      await button('Raise ' + name).click();
      await expect(health).toHaveAttribute('aria-valuenow', (await health.getAttribute('aria-valuemax'))!);
      await expect(page.locator('#canvas')).toHaveAttribute(
        'aria-description',
        new RegExp(name + ' ×' + count),
      );
    }
    for (const [width, height] of [
      [320, 568],
      [844, 390],
      [1280, 800],
    ] as const) {
      await page.setViewportSize({ width, height });
      await expect(button('Run')).toBeEnabled();
      await page.evaluate(async () => {
        await new Promise(requestAnimationFrame);
        await new Promise(requestAnimationFrame);
        window.scrollTo({ top: 0, behavior: 'instant' });
      });
      await expect(page.getByLabel('Undead host').getByRole('meter')).toHaveCount(4);
      await expect(
        page.getByRole('meter', { name: 'Skeleton Health' }).locator('.battle-meter'),
      ).toBeVisible();
      for (const action of ['Raise Dead', 'Command', 'Run'])
        await expect.soft(button(action)).toBeInViewport({ ratio: 1, timeout: 1500 });
      await expect(page.getByLabel('Undead host')).toContainText('Skeleton 3/3');
      await page.screenshot({ path: info.outputPath('host-' + width + '.png') });
    }
    await page.setViewportSize({ width: 320, height: 568 });
    await button('Command').click();
    await page.getByRole('radio', { name: 'Empower Skeleton', exact: true }).check();
    await button('Empower Skeleton').click();
    await expect(page.getByLabel('Undead host')).toContainText('Skeleton 3/3 ↑');
    await button('Command').click();
    await page.getByRole('radio', { name: 'Sacrifice Skeleton', exact: true }).check();
    await button('Sacrifice Skeleton').click();
    await expect(page.getByLabel('Undead host')).toContainText('Skeleton 2/3');
    await button('Raise Dead').click();
    await button('Raise Skeleton').click();
    await expect(page.getByLabel('Undead host')).toContainText('Skeleton 3/3');
    await button('Run').click();
    await expect(page.getByText(/Undead ×7/)).toBeVisible();
    await page.reload();
    await button('Resume').click();
    await steps(page, 'right');
    await setCombatFaces(page, Array(2500).fill(1));
    await expect(page.getByLabel('Undead host')).toContainText('Death Knight 1/1');
    await expect(page.getByLabel('Active preparations')).toContainText('21 Mana reserved');
    await button('Study').click();
    await page.getByRole('radio', { name: 'Zombie' }).check();
    await button('Dismiss Zombie').click();
    await expect(page.getByLabel('Active preparations')).toContainText('15 Mana reserved');
    expect(errors).toEqual([]);
  } finally {
    await page.close();
    await server.close();
  }
});
