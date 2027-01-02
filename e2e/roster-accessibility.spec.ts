import { test, expect } from '@playwright/test';
import { checkpoint, seed, wrapCheckpoint } from './helpers';

test('defeated roster slots offer Restart and keep deletion behind Manage character', async ({ page }) => {
  await seed(page);
  await page.evaluate(() => {
    const key = 'simple-rpg.save.v30';
    const roster = JSON.parse(localStorage.getItem(key)!);
    const original = roster.slots[0];
    roster.slots.push({
      ...original,
      id: '00000000-0000-4000-8000-000000000002',
      adventure: { ...original.adventure, status: 'defeated' },
      shared: { ...original.shared, character: { ...original.shared.character, name: 'Rowan' } },
    });
    localStorage.setItem(key, JSON.stringify(roster));
  });
  await page.reload();
  const active = page.getByRole('article', { name: 'Adventurer' });
  const defeated = page.getByRole('article', { name: 'Rowan' });
  await expect(active.getByRole('button', { name: 'Resume', exact: true })).toBeVisible();
  await expect(defeated.getByRole('button', { name: 'Restart', exact: true })).toBeVisible();
  await expect(defeated.getByRole('button', { name: 'Resume', exact: true })).toHaveCount(0);
  const portrait = defeated.locator('img');
  await expect(portrait).toHaveAttribute('src', /warrior-portrait\.png$/);
  await expect.poll(() => portrait.evaluate((image: HTMLImageElement) => image.naturalWidth)).toBe(128);
  await expect(page.getByRole('button', { name: 'Delete character' })).toHaveCount(0);
  await defeated.getByRole('button', { name: 'View' }).click();
  const remove = page.getByRole('button', { name: 'Delete character' });
  await expect(remove).toBeHidden();
  await page.getByText('Manage character', { exact: true }).click();
  await remove.click();
  await expect(page.getByRole('button', { name: 'Keep character' })).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(remove).toBeFocused();
});
test('focus refresh does not replace a focused character detail action', async ({ page }) => {
  await seed(page);
  await page.reload();
  await page.getByRole('button', { name: 'View', exact: true }).click();
  const resume = page.getByRole('button', { name: 'Resume adventure', exact: true });
  await resume.focus();
  const element = await resume.elementHandle();
  await page.evaluate(() => {
    window.dispatchEvent(new Event('focus'));
    window.dispatchEvent(new StorageEvent('storage', { key: 'simple-rpg.save.v30' }));
  });
  expect(await element!.evaluate((node) => node.isConnected)).toBe(true);
  await expect(resume).toBeFocused();
});
test('physical double click and held pointer cannot click through deletion confirmation', async ({
  page,
}) => {
  await seed(page);
  await page.reload();
  await page.getByRole('button', { name: 'View', exact: true }).click();
  await page.getByText('Manage character', { exact: true }).click();
  await page.getByRole('button', { name: 'Delete character', exact: true }).dblclick();
  await expect(page.getByRole('heading', { name: 'End this story?' })).toBeVisible();
  const confirm = page.getByRole('button', { name: 'Delete permanently', exact: true });
  // Reopen and start a pointer press while the new confirmation is disabled.
  await page.getByRole('button', { name: 'Keep character', exact: true }).click();
  await page.getByRole('button', { name: 'Delete character', exact: true }).click();
  const box = (await confirm.boundingBox())!;
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await expect(confirm).toBeEnabled();
  await page.mouse.up();
  await expect(page.getByRole('heading', { name: 'End this story?' })).toBeVisible();
  await page.getByRole('button', { name: 'Keep character', exact: true }).focus();
  await page.keyboard.press('Tab');
  await page.keyboard.press('Enter');
  await expect(page.getByLabel('Roster capacity')).toHaveText('0 / 10 slots');
});
test('keyboard held before confirmation cannot delete and focus remains usable', async ({ page }) => {
  await seed(page);
  await page.reload();
  await page.getByRole('button', { name: 'View', exact: true }).click();
  await page.getByText('Manage character', { exact: true }).click();
  await page.getByRole('button', { name: 'Delete character', exact: true }).focus();
  await page.keyboard.down('Enter');
  await expect(page.getByRole('button', { name: 'Keep character', exact: true })).toBeFocused();
  await page.getByRole('button', { name: 'Delete permanently', exact: true }).focus();
  await page.keyboard.down('Enter');
  await page.keyboard.up('Enter');
  await expect(page.getByRole('heading', { name: 'End this story?' })).toBeVisible();
  await page.getByRole('button', { name: 'Keep character', exact: true }).click();
  await page.getByRole('button', { name: 'Back', exact: true }).click();
  await page.getByRole('button', { name: 'Resume', exact: true }).focus();
  await page.keyboard.press('Enter');
  await expect(page.getByRole('button', { name: 'Move up', exact: true })).toBeFocused();
});
for (const viewport of [
  { width: 320, height: 568 },
  { width: 390, height: 844 },
  { width: 844, height: 390 },
])
  test(`full roster and details scroll without overflow at ${viewport.width}x${viewport.height}`, async ({
    page,
  }) => {
    await page.setViewportSize(viewport);
    await seed(page);
    const saves = Array.from({ length: 10 }, (_, i) => ({
      ...wrapCheckpoint({ ...checkpoint, character: { ...checkpoint.character, name: 'W'.repeat(24) } })
        .slots[0],
      id: '00000000-0000-4000-8000-' + String(i).padStart(12, '0'),
    }));
    await page.evaluate((save) => localStorage.setItem('simple-rpg.save.v30', JSON.stringify(save)), {
      ...wrapCheckpoint(),
      slots: saves,
    });
    await page.reload();
    await page.addStyleTag({ content: '.description,.roster-slot p {font-size:20px;font-family:monospace}' });
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    const view = page.getByRole('button', { name: 'View', exact: true }).last();
    await view.scrollIntoViewIfNeeded();
    await expect(view).toBeInViewport();
    const box = (await view.boundingBox())!;
    expect(box.width).toBeGreaterThanOrEqual(48);
    expect(box.height).toBeGreaterThanOrEqual(48);
    await page.screenshot({ path: `test-results/iteration-5-roster-${viewport.width}.png`, fullPage: true });
    await view.click();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    await page.getByRole('button', { name: 'Resume adventure', exact: true }).scrollIntoViewIfNeeded();
    await page.getByRole('button', { name: 'Resume adventure', exact: true }).click();
    const back = page.getByRole('button', { name: 'Return to characters', exact: true });
    await back.scrollIntoViewIfNeeded();
    await expect(back).toBeInViewport();
    await back.click();
    await expect(page.getByLabel('Roster capacity')).toHaveText('10 / 10 slots');
  });
