import { expect, test } from '@playwright/test';
import { attack, checkpoint, readCheckpoint, seed, steps, walkToEncounter } from './helpers';
import { iteration20World } from './iteration20-world';

test('Find connects a saved perimeter adventure to a route through the middle', async ({ page }) => {
  const old = {
    ...checkpoint,
    world: iteration20World,
    initialWorld: iteration20World,
    position: iteration20World.spawn,
    completedEncounterIds: iteration20World.encounters.map((entry) => entry.id),
  };
  await seed(page, old);
  expect(await readCheckpoint(page)).toEqual(old);
  await page.evaluate(() => {
    Math.random = () => 0;
  });
  await page.getByRole('button', { name: /^Find (more monsters|in next biome)$/, exact: true }).click();
  await expect(page.getByLabel('Current wave')).toHaveText('Wave 2');
  const found = await readCheckpoint(page);
  const {
    position: { x, y },
    world,
  } = found;
  const rightOfCenter = world.width - (3 + Math.floor((world.width - 6) / 3));
  expect(x).toBeLessThan(3 + Math.floor((world.width - 6) / 3));
  expect(world.tiles[y].slice(x, rightOfCenter + 1)).toMatch(/^[23]+$/);
  await steps(page, 'right', 3);
  await page.setViewportSize({ width: 844, height: 390 });
  await steps(page, 'right', rightOfCenter - x - 3);
  await expect(page.getByLabel('Position')).toHaveText(`${rightOfCenter}, ${y}`);
  const left = rightOfCenter - 6;
  await expect(page.locator('#canvas')).toHaveAttribute(
    'aria-description',
    new RegExp(`World columns ${left}–${left + 9}, rows`),
  );
  const { encounter } = await walkToEncounter(page);
  await attack(page, [8, 8, 8, 8, 8, 1, 1, 1, 1]);
  await expect(page.getByRole('heading', { name: 'Victory!', exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Return to map' }).click();
  const reached = await readCheckpoint(page);
  expect(reached.completedEncounterIds).toEqual([encounter.id]);
  expect(reached.world).toEqual(world);
  await page.reload();
  await page.getByRole('button', { name: 'Resume', exact: true }).click();
  expect(await readCheckpoint(page)).toEqual(reached);

  await page.getByRole('button', { name: 'Return to characters', exact: true }).click();
  await page.evaluate(() => {
    const key = 'simple-rpg.save.v29';
    const roster = JSON.parse(localStorage.getItem(key)!);
    roster.slots[0].adventure.status = 'defeated';
    localStorage.setItem(key, JSON.stringify(roster));
  });
  await page.reload();
  await page.getByRole('button', { name: 'Restart', exact: true }).click();
  await expect(page.getByLabel('Current wave')).toHaveText('Wave 1');
  expect(await readCheckpoint(page)).toMatchObject({
    world: iteration20World,
    position: iteration20World.spawn,
    completedEncounterIds: [],
  });
});
