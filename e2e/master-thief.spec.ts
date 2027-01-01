import { spritePixelMismatches, mapSpriteOrigin } from './sprite-pixels';
import { test, expect } from '@playwright/test';
import { createServer } from 'vite';
import { checkpoint, wrapCheckpoint, readCheckpoint, steps, setCombatFaces } from './helpers';

async function withRogue(
  page: import('@playwright/test').Page,
  path: 'Master Thief' | 'Archer' | 'Assassin' | 'Scout',
  play: (button: (name: string) => import('@playwright/test').Locator, key: string) => Promise<void>,
) {
  const key = 'simple-rpg.acceptance.save.v29';
  const save = wrapCheckpoint({
    ...checkpoint,
    position: { x: 14, y: 15 },
    character: { ...checkpoint.character, classId: 'rogue' },
    progression: { ...checkpoint.progression, level: 10 },
    currentResources: path === 'Archer' ? 1 : 2,
    ...(path === 'Archer' && { activeElixir: { item: 'cunning-elixir:common:1' as const, remaining: 1 } }),
    equipment:
      path === 'Archer'
        ? { weapon: 'weapon:ranged:resistance:1', armor: null }
        : path === 'Assassin' || path === 'Scout'
          ? { weapon: 'weapon:melee:resistance:1', armor: null }
          : checkpoint.equipment,
  });
  const server = await createServer({
    configFile: false,
    cacheDir: 'node_modules/.vite-master-thief',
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
    await button('Choose Rogue path').click();
    await page.getByRole('radio', { name: path, exact: true }).check();
    await button('Choose ' + path).click();
    await expect(page.getByLabel('Character class')).toHaveText(path);
    await page.reload();
    await button('Resume').click();
    const id = path === 'Master Thief' ? 'masterThief' : path.toLowerCase();
    const art = './sprites/classes/' + id;
    const origin = await mapSpriteOrigin(page, { x: 14, y: 15 });
    expect(await spritePixelMismatches(page, art + '.png', origin, 0)).toBeLessThanOrEqual(1);
    if (path === 'Assassin') await setCombatFaces(page, Array(150).fill(1));
    await steps(page, 'right');
    const portrait = page.locator('.battle-hero-portrait');
    await expect(portrait).toHaveAttribute('src', new RegExp('/' + id + '-portrait[.]png$'));
    await expect(portrait).toHaveJSProperty('naturalWidth', 128);
    // Ambush intentionally makes the Assassin translucent until Stealth ends.
    if (path === 'Assassin') await play(button, key);
    await expect(page.locator('#canvas canvas')).not.toHaveAttribute('data-motion', /.+/);
    for (const [width, height, buffer, x, y] of [
      [1280, 800, 1280, 284, 140],
      [844, 390, 768, 144, 252],
      [320, 568, 704, 132, 208],
    ] as const) {
      await page.setViewportSize({ width, height });
      await expect(page.locator('#canvas canvas')).toHaveAttribute('width', String(buffer));
      expect(await spritePixelMismatches(page, art + '-battle.png', { x, y })).toBeLessThanOrEqual(1);
    }
    if (path !== 'Assassin') await play(button, key);
  } finally {
    await page.close();
    await server.close();
  }
}
test('Master Thief retains Prepare and Exploit and collects Mug once after reload', async ({ page }) => {
  await withRogue(page, 'Master Thief', async (button, key) => {
    await expect(button('Opening Prepare')).toBeVisible();
    await expect(button('Prepare')).toBeEnabled();
    await expect(button('Mug')).toBeDisabled();
    await setCombatFaces(page, Array(80).fill(1));
    await button('Strike').click();
    await expect(button('Exploit')).toBeEnabled();
    await expect(button('Mug')).toBeEnabled();
    await expect(page.getByLabel('Mug reward')).toContainText('+1 gold on victory');
    for (const stacks of [2, 3]) {
      await button('Strike').click();
      await expect(page.getByLabel('Mug reward')).toContainText('+' + stacks + ' gold');
    }
    await expect(page.getByLabel('Mug reward')).toContainText('+ 1 consumable');
    for (const [width, height] of [
      [320, 568],
      [844, 390],
      [1280, 800],
    ] as const) {
      await page.setViewportSize({ width, height });
      await page.evaluate(() => window.scrollTo(0, 0));
      await expect(button('Mug')).toBeInViewport({ ratio: 1, timeout: 2000 });
    }
    await setCombatFaces(page, [8, 8, 8, 8, 8, ...Array(70).fill(1)]);
    await button('Mug').click();
    await expect(page.getByLabel('Battle rewards')).toContainText('Mug +3 gold');
    const saved = await readCheckpoint(page, key);
    expect(saved.gold).toBe('4');
    expect(Object.values(saved.consumables).reduce<number>((sum, count) => sum + (count ?? 0), 0)).toBe(3);
    await page.reload();
    await button('Resume').click();
    await expect(page.getByLabel('Position')).toBeVisible();
    expect(await readCheckpoint(page, key)).toMatchObject({ gold: '4', consumables: saved.consumables });
  });
});
test('Archer can Shoot, Take Cover and pin on a phone', async ({ page }) => {
  await withRogue(page, 'Archer', async (button) => {
    await page.evaluate(() => window.scrollTo(0, 0));
    for (const name of ['Shoot', 'Take Cover', 'Pinning Shot', 'Piercing Shot', 'Run'])
      await expect(button(name)).toBeInViewport({ ratio: 1, timeout: 2000 });
    for (const name of ['Exploit', 'Prepare', 'Opening Prepare', 'Mug'])
      await expect(button(name)).toHaveCount(0);
    await expect(button('Take Cover')).toBeDisabled();
    await setCombatFaces(page, Array(80).fill(1));
    await button('Shoot').click();
    await button('Take Cover').click();
    await page.evaluate(() => window.scrollTo(0, 0));
    await expect(button('Run')).toBeInViewport({ ratio: 1, timeout: 2000 });
    for (const name of ['Pinning Shot', 'Piercing Shot']) {
      await expect(button(name)).toBeEnabled();
      await expect(button(name)).toBeInViewport({ ratio: 1, timeout: 2000 });
    }
    await setCombatFaces(page, [8, ...Array(70).fill(1)]);
    await button('Pinning Shot').click();
    await expect(button('Piercing Shot')).toBeDisabled();
    await expect(page.getByText(/was pinned and skipped its action/).first()).toBeAttached();
  });
});

test('Assassin starts in Stealth with Ambush and spends two Opportunity on Assassinate', async ({ page }) => {
  await withRogue(page, 'Assassin', async (button) => {
    await expect(page.getByRole('region', { name: 'Current turn' })).toContainText('Ambush');
    await expect(button('Stealth')).toBeVisible();
    await expect(button('Assassinate')).toBeEnabled();
    await setCombatFaces(page, Array(150).fill(1));
    await button('Strike').click();
    const result = page.getByRole('region', { name: 'Current turn' });
    await expect(result).toContainText('Blade Swarm · Added a blade.');
    await expect(button('Blade Swarm ×1')).toBeVisible();
    await button('Shadowstep').click();
    await button('Envenom').click();
    await expect(button('Blade Swarm ×2 · 1 envenomed')).toBeVisible();
    await expect(result).toContainText('1 attack, 0 damage. Added an envenomed blade.');
    await expect(page.locator('.battle-class-values')).toContainText(
      /2 blades · 1 envenomed.*4d10 per blade vs 4d10 Defense · Cost 2 Opportunity/,
    );
    await expect(page.getByRole('button', { name: 'Stealth' })).toBeVisible();
    await expect(button('Assassinate')).toBeInViewport({ ratio: 1 });
    await button('Assassinate').click();
    await expect(button('Blade Swarm ×2 · 1 envenomed')).toHaveCount(0);
    await expect(button('Assassinate')).toBeDisabled();
    await expect(page.getByRole('button', { name: 'Stealth' })).toHaveCount(0);
  });
});

test('Scout can transform freely on a phone and spend stacks before Opportunity', async ({ page }) => {
  await withRogue(page, 'Scout', async (button) => {
    await setCombatFaces(page, Array(150).fill(1));
    await button('Strike').click();
    const before = await page.getByLabel('Opportunity', { exact: true }).first().textContent();
    await button('Wolf Form').click();
    await expect(button('Run')).toHaveCount(0);
    await expect(button('Strike')).toHaveCount(0);
    for (const label of ['Bite', 'Savage Bite', 'Pounce', 'Human Form'])
      await expect(button(label)).toBeInViewport({ ratio: 1 });
    expect(
      await spritePixelMismatches(page, './sprites/classes/scout-wolf-battle.png', { x: 132, y: 208 }),
    ).toBeLessThanOrEqual(1);
    await button('Bite').click();
    await expect(page.getByLabel('Opportunity', { exact: true }).first()).toHaveText(before!);
    await button('Human Form').click();
    await expect(button('Run')).toBeEnabled();
    expect(
      await spritePixelMismatches(page, './sprites/classes/scout-battle.png', { x: 132, y: 208 }),
    ).toBeLessThanOrEqual(1);
  });
});
