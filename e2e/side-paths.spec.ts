import { expect, test } from '@playwright/test';
import { checkpoint, readCheckpoint, seed, steps } from './helpers';
import { sidePathWorld } from './side-path-world';

test('a long empty side trail remains explorable after reload', async ({ page }) => {
  const world = sidePathWorld();
  await seed(page, { ...checkpoint, world, initialWorld: world, position: world.spawn });
  await steps(page, 'right', 6);
  await steps(page, 'down', 6);
  await expect(page.getByLabel('Position')).toHaveText('10, 13');
  await steps(page, 'down');
  await expect(page.getByLabel('Position')).toHaveText('10, 13');
  await expect(page.getByLabel('Monsters remaining')).toHaveText('3 monsters remain.');
  const saved = await readCheckpoint(page);
  expect(saved.world).toEqual(world);
  await page.reload();
  await page.getByRole('button', { name: 'Resume', exact: true }).click();
  await expect(page.getByLabel('Position')).toHaveText('10, 13');
  expect(await readCheckpoint(page)).toEqual(saved);
  await steps(page, 'up', 6);
  await expect(page.getByLabel('Position')).toHaveText('10, 7');
  await expect(page.getByLabel('Monsters remaining')).toHaveText('3 monsters remain.');
});
