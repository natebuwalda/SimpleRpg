import { expect, test } from '@playwright/test';
import { checkpoint, readCheckpoint, seed, steps } from './helpers';
import { mapSpriteOrigin, spritePixelMismatches } from './sprite-pixels';

test('the Canvas fallback uses the same muted Forest tiles when WebGL is unavailable', async ({ page }) => {
  await page.addInitScript(() => {
    const getContext = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function (
      this: HTMLCanvasElement,
      kind: string,
      ...args: unknown[]
    ) {
      return kind.includes('webgl') ? null : Reflect.apply(getContext, this, [kind, ...args]);
    } as typeof getContext;
  });
  await seed(page, checkpoint);
  const origin = await mapSpriteOrigin(page, { x: 1, y: 1 });
  expect(await spritePixelMismatches(page, './sprites/terrain/forest.png', origin, 4, [191, 200, 203])).toBe(
    0,
  );
});

test('Forest tiles render from saved codes and retain collision through rotation', async ({ page }) => {
  const tiles = [...checkpoint.world.tiles];
  // The start has two blocked neighbors and two routes that lead into the clearing.
  tiles[5] = tiles[5].slice(0, 5) + '46' + tiles[5].slice(7);
  tiles[6] = tiles[6].slice(0, 4) + '32' + tiles[6].slice(6);
  const world = { ...checkpoint.world, tiles };
  const position = { x: 5, y: 6 };
  await page.setViewportSize({ width: 390, height: 844 });
  await seed(page, { ...checkpoint, world, position });
  for (const [frame, x, y, tint] of [
    [3, 4, 6, [255, 239, 218]],
    [4, 5, 5, [191, 200, 203]],
    [6, 6, 5, [191, 200, 203]],
    [0, 6, 6, [237, 241, 232]],
  ] as const) {
    const origin = await mapSpriteOrigin(page, { x, y });
    expect(await spritePixelMismatches(page, './sprites/terrain/forest.png', origin, frame, [...tint])).toBe(
      0,
    );
  }
  await steps(page, 'up');
  await expect(page.getByLabel('Position')).toHaveText('5, 6');
  await steps(page, 'right');
  await steps(page, 'up');
  await expect(page.getByLabel('Position')).toHaveText('6, 6');
  await page.setViewportSize({ width: 844, height: 390 });
  await steps(page, 'right', 2);
  await expect(page.getByLabel('Position')).toHaveText('8, 6');
  await expect(page.locator('#canvas')).toHaveAttribute('aria-description', 'World columns 2–11, rows 0–9.');
  expect((await readCheckpoint(page)).world).toEqual(world);
});

test('Find recenters the viewport, Resume preserves the new map, and an old roster stays isolated', async ({
  page,
}) => {
  await page.addInitScript(() => localStorage.setItem('simple-rpg.save.v15', 'previous roster'));
  await seed(page, {
    ...checkpoint,
    position: { x: 16, y: 16 },
    completedEncounterIds: ['slime-1', 'slime-2', 'slime-3'],
  });
  await expect(page.locator('#canvas')).toHaveAttribute(
    'aria-description',
    'World columns 10–19, rows 10–19.',
  );
  await page.evaluate(() => {
    Math.random = () => 0;
  });
  await page.getByRole('button', { name: /^Find (more monsters|in next biome)$/ }).click();
  await expect(page.getByLabel('Current wave')).toHaveText('Wave 2');
  const found = await readCheckpoint(page);
  expect(found.world.tiles).not.toEqual(checkpoint.world.tiles);
  expect(found.position).toEqual(found.world.spawn);
  const left = Math.max(0, found.position.x - 6),
    top = Math.max(0, found.position.y - 6);
  await expect(page.locator('#canvas')).toHaveAttribute(
    'aria-description',
    `World columns ${left}–${left + 9}, rows ${top}–${top + 9}.`,
  );
  await page.reload();
  await page.getByRole('button', { name: 'Resume', exact: true }).click();
  expect(await readCheckpoint(page)).toEqual(found);
  expect(await page.evaluate(() => localStorage.getItem('simple-rpg.save.v15'))).toBe('previous roster');
});
