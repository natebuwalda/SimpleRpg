import { expect, test } from '@playwright/test';
import { attack, checkpoint, losingFaces, readCheckpoint, seed, steps } from './helpers';

for (const [width, height] of [[360, 640], [640, 360], [1280, 720]]) {
  test(`victory returns focus and position to the map at ${width}×${height}`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await seed(page, { ...checkpoint, position: { x: 14, y: 15 } });
    const before = await readCheckpoint(page);
    await steps(page, 'right');
    await attack(page, [8,8,8,8,8,1,1,1,1]);
    const returnToMap = page.getByRole('button', { name: 'Return to map', exact: true });
    await expect(returnToMap).toBeFocused();
    await expect(returnToMap).toBeInViewport();
    await expect(page.getByLabel('Battle rewards')).toContainText('+1 XP');
    await expect(page.getByRole('region', { name: 'Current turn' })).toBeVisible();
    await page.keyboard.press('Enter');
    await expect(page.getByRole('button', { name: 'Move up' })).toBeFocused();
    await expect(page.getByLabel('Position')).toHaveText('14, 15');
    const after = await readCheckpoint(page);
    expect(after.position).toEqual(before.position);
    expect(after.progression.xp).toBe(before.progression.xp + 1);
  });
}

test('restart restores the original spawn and preserves advancement', async ({ page }) => {
  await seed(page, { ...checkpoint, position: { x: 14, y: 15 }, hp: 1, gold: '5',
    progression: { ...checkpoint.progression, xp: 2 }, equipment: { weapon: 'weapon:melee:cunning:1', armor: null } });
  const before = await readCheckpoint(page);
  await steps(page, 'right');
  await attack(page, losingFaces);
  await expect(page.getByRole('button', { name: 'Restart adventure', exact: true })).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(page.getByRole('button', { name: 'Move up' })).toBeFocused();
  const after = await readCheckpoint(page);
  expect(after.position).toEqual(before.initialWorld.spawn);
  expect(after.wave).toBe(1);
  expect(after.progression).toEqual(before.progression);
  expect(after.equipment).toEqual(before.equipment);
  expect(after.gold).toBe(before.gold);
});
