import { expect, test } from '@playwright/test';
import { starterGear } from '../src/game/gear';
import { checkpoint, readRoster, seed, steps } from './helpers';

for (const viewport of [
  { width: 320, height: 568 },
  { width: 1280, height: 720 },
]) {
  test(`character views use saved data and preserve focus at ${viewport.width}×${viewport.height}`, async ({
    page,
  }) => {
    await page.setViewportSize(viewport);
    await seed(page, {
      ...checkpoint,
      position: { x: 14, y: 15 },
      equipment: starterGear('warrior'),
      inventory: { 'armor:resistance:2': 1 },
      gold: '12',
    });
    const before = await readRoster(page);
    await page.getByRole('button', { name: 'Return to characters', exact: true }).click();
    const view = page.getByRole('button', { name: 'View', exact: true });
    await view.click();
    await expect(page.getByRole('heading', { name: 'Adventurer', exact: true })).toBeFocused();
    const selected = page.getByRole('tab', { name: 'Overview', exact: true });
    await expect(selected).toHaveAttribute('aria-selected', 'true');
    await expect(page.getByLabel('Gold balance')).toHaveText('Gold 12');
    await expect(page.getByLabel('Equipped weapon')).toContainText('Tier 1 Weapon');
    await expect(page.locator('.class-action-description img').first()).toHaveAttribute(
      'src',
      /momentum\.png$/,
    );
    await selected.focus();
    await page.keyboard.press('ArrowRight');
    await expect(page.getByRole('tab', { name: 'Inventory', exact: true })).toBeFocused();
    await expect(page.getByRole('tabpanel', { name: 'Inventory' })).toContainText(
      'Tier 1 Common Health Potion',
    );
    await expect(page.getByRole('tabpanel', { name: 'Inventory' })).toContainText('Kit (Tier 1) · Equipped');
    await page.keyboard.press('ArrowRight');
    const panel = page.getByRole('tabpanel', { name: 'Equipment' });
    await expect(panel).toContainText('Tier 2 Armor');
    await page.keyboard.press('End');
    await expect(page.getByRole('tab', { name: 'Skills', exact: true })).toBeFocused();
    await expect(page.getByRole('tabpanel', { name: 'Skills' })).toContainText(
      'AoE defense and Exploration success',
    );
    await page.keyboard.press('Home');
    await expect(selected).toBeFocused();
    expect(await readRoster(page)).toEqual(before);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
      viewport.width,
    );
    await page.getByRole('button', { name: 'Back', exact: true }).click();
    await expect(view).toBeFocused();
    await page.getByRole('button', { name: 'Resume', exact: true }).click();
    await steps(page, 'right');
    const attack = page.getByRole('button', { name: 'Strike', exact: true });
    await expect(attack.locator('img')).toHaveAttribute('src', /melee\.png$/);
    await expect(page.getByRole('button', { name: 'Momentum', exact: true }).locator('img')).toHaveAttribute(
      'src',
      /momentum\.png$/,
    );
  });
}
