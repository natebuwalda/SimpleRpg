import { test, expect } from '@playwright/test';
import { createCheckpoint, generateWorld } from '../src/game/world';
import { STEP_OFFSETS, isWalkable } from '../src/game/terrain';
import { failNextSave, seed, steps, readCheckpoint } from './helpers';

test('Adventure reveals a secret passage, saves its treasure and keeps the ordinary chest', async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 568 });
  const world = generateWorld(() => 0);
  const room = world.secretRoom!;
  room.seed = 2;
  const cp = createCheckpoint(world);
  const { approach, entrance } = room;
  const [from, offset] = Object.entries(STEP_OFFSETS).find(([, step]) =>
    isWalkable(world, { x: approach.x - step.x, y: approach.y - step.y }),
  )!;
  const [into] = Object.entries(STEP_OFFSETS).find(
    ([, step]) => approach.x + step.x === entrance.x && approach.y + step.y === entrance.y,
  )!;
  await seed(page, {
    ...cp,
    position: { x: approach.x - offset.x, y: approach.y - offset.y },
    completedEncounterIds: world.encounters.map((e) => e.id),
  });
  const map = page.locator('#canvas');
  await expect(map).not.toHaveAttribute('aria-description', /Secret/);
  await failNextSave(page);
  await steps(page, from);
  const retry = page.getByRole('button', { name: 'Retry save' });
  await expect(retry).toBeVisible();
  expect((await readCheckpoint(page)).secretSearch).toBeUndefined();
  await retry.click();
  await expect(page.getByLabel('Map result')).toContainText('Secret room found');
  await expect(map).toHaveAttribute('aria-description', /Secret entrance/);
  await steps(page, into, 2);
  const open = page.getByRole('button', { name: 'Open secret chest' });
  await expect(open).toBeVisible();
  await page.reload();
  await page.getByRole('button', { name: 'Resume', exact: true }).click();
  await failNextSave(page);
  await open.click();
  await expect(retry).toBeVisible();
  expect((await readCheckpoint(page)).gold).toBe('0');
  await retry.click();
  await expect(page.getByLabel('Map result')).toContainText('gold');
  const saved = await readCheckpoint(page);
  expect(saved.secretSearch?.opened).toBe(true);
  expect(saved.mapFeatures?.chestOpened).toBe(false);
  expect(saved.gold).not.toBe('0');
  await page.reload();
  await page.getByRole('button', { name: 'Resume', exact: true }).click();
  await expect(page.getByLabel('Position')).toBeVisible();
  await expect(open).toHaveCount(0);
  expect((await readCheckpoint(page)).inventory).toEqual(saved.inventory);
});
