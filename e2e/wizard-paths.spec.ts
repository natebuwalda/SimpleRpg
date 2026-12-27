import { expect, test } from '@playwright/test';
import { mapSpriteOrigin, spritePixelMismatches } from './sprite-pixels';
import { createServer } from 'vite';
import { checkpoint, wrapCheckpoint, steps, setCombatFaces } from './helpers';

test('Wizard playtest saves each path and offers only its spells on phone and desktop', async ({ page }) => {
  const save = wrapCheckpoint({
    ...checkpoint,
    character: { ...checkpoint.character, classId: 'wizard' },
    progression: { ...checkpoint.progression, level: 10 },
    equipment: { weapon: 'weapon:magic:prowess:1', armor: null },
    position: { x: 14, y: 15 },
  });
  const button = (name: string) => page.getByRole('button', { name, exact: true });
  const server = await createServer({
    configFile: false,
    cacheDir: 'node_modules/.vite-wizard-paths',
    base: '/SimpleRpg/acceptance/',
    server: { host: '127.0.0.1', port: 0, watch: null, hmr: false },
  });
  try {
    await server.listen();
    await page.goto(server.resolvedUrls!.local[0]!);
    await page.evaluate(
      (value) => localStorage.setItem('simple-rpg.acceptance.save.v29', JSON.stringify(value)),
      save,
    );
    for (const [path, spells] of [
      ['Archmage', ['Shield', 'Nuke', 'Missile', 'Rest']],
      ['Evoker', ['Explosion', 'Rest']],
      ['Abjurer', ['Enfeeblement', 'Retribution', 'Immolation', 'Celerity', 'Rest']],
    ] as const) {
      await page.setViewportSize({ width: 320, height: 568 });
      await page.reload();
      await button('View').click();
      await button(path === 'Archmage' ? 'Choose Wizard path' : 'Switch Wizard path').click();
      await page.getByRole('radio', { name: path }).check();
      await button('Choose ' + path).click();
      await expect(page.getByLabel('Character class')).toHaveText(path);
      const sprite = 'sprites/classes/' + path.toLowerCase();
      const portrait = '/SimpleRpg/acceptance/' + sprite + '-portrait.png';
      await expect(page.locator('.character-portrait')).toHaveAttribute('src', portrait);
      await page.reload();
      await expect(page.locator('.class-sprite')).toHaveAttribute('src', portrait);
      await button('Resume').click();
      const origin = await mapSpriteOrigin(page, { x: 14, y: 15 });
      expect(await spritePixelMismatches(page, './' + sprite + '.png', origin, 0)).toBeLessThanOrEqual(1);
      await steps(page, 'right');
      await expect(page.locator('.battle-hero-portrait')).toHaveAttribute('src', portrait);
      await expect(button('Nuke')).toHaveCount(path === 'Archmage' ? 1 : 0);
      await expect(button('Meditation')).toHaveCount(path === 'Archmage' ? 1 : 0);
      await expect(button('Explosion')).toHaveCount(path === 'Evoker' ? 1 : 0);
      await expect(button('Magic')).toBeEnabled();
      for (const [width, height, buffer, x, y] of [
        [320, 568, 704, 132, 208],
        [844, 390, 768, 144, 252],
        [1280, 800, 1280, 284, 140],
      ] as const) {
        await page.setViewportSize({ width, height });
        await expect(page.locator('#canvas canvas')).toHaveAttribute('width', String(buffer));
        expect(
          await spritePixelMismatches(page, './' + sprite + '-battle.png', {
            x,
            y,
          }),
        ).toBeLessThanOrEqual(1);
        await expect(button('Run')).toBeInViewport({ ratio: 1 });
        await button('Study').click();
        if (path === 'Abjurer' && width === 320) {
          await expect(page.getByRole('radio', { name: 'Rest' })).toBeInViewport({ ratio: 1 });
          await page.getByRole('radio', { name: 'Enfeeblement' }).check();
          await expect(button('Prepare Enfeeblement')).toBeInViewport({ ratio: 1 });
        }
        await expect(page.getByRole('radio')).toHaveCount(spells.length);
        for (const name of spells) await expect(page.getByRole('radio', { name, exact: true })).toBeVisible();
        await expect(button('Cancel')).toBeInViewport({ ratio: 1 });
        await button('Cancel').click();
      }
      await page.setViewportSize({ width: 320, height: 568 });
      const slot = path === 'Archmage' ? 'Shield' : path === 'Evoker' ? 'Explosion' : 'Immolation';
      await button('Study').click();
      await page.getByRole('radio', { name: slot }).check();
      await setCombatFaces(page, Array(60).fill(1));
      await button('Prepare ' + slot).click();
      await expect(page.getByLabel('Active preparations')).toContainText(slot + ' 1');
      await setCombatFaces(page, Array(60).fill(1));
      if (path === 'Abjurer') {
        await button('Discharge').click();
        await page.getByRole('radio', { name: 'Immolation' }).check();
        await expect(button('Discharge Immolation')).toBeInViewport({ ratio: 1 });
        await button('Discharge Immolation').click();
        await expect(page.getByLabel('Active preparations')).toHaveCount(0);
        const bomb = button('Arcane Bomb ×1');
        await button('Study').click();
        await page.getByRole('radio', { name: 'Retribution' }).check();
        await setCombatFaces(page, Array(60).fill(1));
        await button('Prepare Retribution').click();
        await expect(page.getByLabel('Active preparations')).toContainText('Retribution 1');
        await expect(bomb).toHaveCount(0);
        await button('Study').evaluate((button) => button.scrollIntoView({ block: 'center' }));
        await button('Study').click();
        await page.getByRole('radio', { name: 'Rest' }).check();
        await setCombatFaces(page, [8, ...Array(59).fill(1)]);
        await button('Prepare Rest').click();
        await expect(bomb).toBeInViewport({ ratio: 1 });
        await expect(button('Discharge')).toBeInViewport({ ratio: 1 });
        await bomb.tap();
        await expect(page.locator('#hero-effect-detail')).toContainText('1 damage before Defense');
        await bomb.tap();
        await button('Discharge').click();
        await setCombatFaces(page, Array(60).fill(1));
        await button('Discharge Retribution').click();
        await expect(bomb).toHaveCount(0);

        // Wider fallback fonts can push the second command row below the fold.
        await page.addStyleTag({ content: '.combat-hero { font-family: monospace; font-size: 18px; }' });
        await button('Study').click();
        await page.getByRole('radio', { name: 'Retribution' }).check();
        await page.evaluate(() => window.scrollTo(0, 0));
        await setCombatFaces(page, [8, ...Array(59).fill(1)]);
        await button('Prepare Retribution').click();
        await expect(bomb).toBeInViewport({ ratio: 1 });
        await expect(button('Discharge')).toBeInViewport({ ratio: 1 });
        await setCombatFaces(page, Array(60).fill(1));
      }
      await button(path === 'Archmage' ? 'Nuke' : path === 'Evoker' ? 'Explosion' : 'Magic').click();
      if (path === 'Archmage') {
        await expect(button('Meditation')).toBeEnabled();
        await setCombatFaces(page, Array(60).fill(1));
        await button('Meditation').click();
        await expect(button('Meditation')).toBeDisabled();
      }
    }
  } finally {
    await page.close();
    await server.close();
  }
});
