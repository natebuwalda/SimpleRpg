import { expect, test } from '@playwright/test';
import { attack, checkpoint, readCheckpoint, seed, steps } from './helpers';

test('short landscape fits the turn and next attack and keeps the open roll details on resize', async ({ page }) => {
  await page.setViewportSize({ width: 640, height: 360 });
  await seed(page, { ...checkpoint, position: { x: 14, y: 15 },
    equipment: { weapon: 'weapon:melee:cunning:2:epic:harm,growth', armor: 'armor:resistance:2:epic:aid,bind' } });
  await steps(page, 'right');
  const canvas = page.locator('#canvas canvas');
  await expect(canvas).toHaveAttribute('width', '192');
  await expect(canvas).toHaveAttribute('height', '112');
  await attack(page, Array(60).fill(1));
  const current = page.locator('.combat-result');
  const next = page.getByRole('button', { name: 'Melee', exact: true });
  await expect(current).toBeInViewport();
  await expect(next).toBeInViewport();
  const resultRows = current.getByRole('listitem');
  const orderRows = page.getByRole('list', { name: 'Turn Order' }).getByRole('listitem');
  const result = await resultRows.allTextContents();
  const order = await orderRows.allTextContents();
  const beforeResize = await readCheckpoint(page);
  await page.locator('[data-roll-details] summary').click();
  for (const [width, height] of [[360, 640], [640, 360]]) {
    await page.setViewportSize({ width, height });
    await expect(resultRows).toHaveText(result);
    await expect(orderRows).toHaveText(order);
    await expect(next).toBeEnabled();
    await expect(page.locator('[data-roll-details]')).toHaveAttribute('open', '');
    await expect(current).toBeInViewport({ ratio: 1 });
    await expect(next).toBeInViewport({ ratio: 1 });
    expect(await readCheckpoint(page)).toEqual(beforeResize);
  }
  await page.getByRole('button', { name: 'Run', exact: true }).click();
  await expect(canvas).toHaveAttribute('width', '160');
  await expect(canvas).toHaveAttribute('height', '160');
  await expect(page.getByLabel('Position')).toHaveText('14, 15');
});

test('combat history starts closed and preserves completed rounds when opened', async ({ page }) => {
  await page.setViewportSize({ width: 640, height: 360 });
  await seed(page, { ...checkpoint, position: { x: 14, y: 15 } });
  await steps(page, 'right');
  const current = page.getByRole('region', { name: 'Current turn' });
  const history = page.locator('[data-combat-log]');
  await attack(page, Array(25).fill(1));
  await expect(current).toContainText('0 defense successes');
  await expect(history.locator('summary')).toHaveText('Combat log');
  await expect(history).not.toHaveAttribute('open', '');
  for (let turn = 0; turn < 4; turn++) await attack(page, Array(25).fill(1));
  await history.locator('summary').tap();
  await expect(current).toBeInViewport({ ratio: 1 });
  await history.getByRole('heading', { name: 'Round 5' }).scrollIntoViewIfNeeded();
  const next = page.getByRole('button', { name: 'Melee', exact: true });
  await expect(current).toBeInViewport({ ratio: 1 });
  await expect(next).toBeInViewport({ ratio: 1 });
  await attack(page, Array(25).fill(1));
  await expect(history).toHaveAttribute('open', '');
  await expect(history.getByRole('heading')).toHaveText(['Round 1', 'Round 2', 'Round 3', 'Round 4', 'Round 5', 'Round 6']);
});
