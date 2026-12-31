import { expect, test, type Page } from '@playwright/test';
import {
  attack,
  checkpoint,
  losingFaces,
  seed,
  startAdventure,
  steps,
  wrapCheckpoint,
  readCheckpoint,
} from './helpers';
import {
  battleSpritePixelOrigin,
  mapSpriteOrigin,
  nativeScreenshot,
  spritePixelMismatches,
} from './sprite-pixels';

async function expectSprite(page: Page, file: string, frame?: number) {
  let origin = battleSpritePixelOrigin(page, 'hero', 64, 62);
  if (frame === undefined) {
    await expect(page.locator('#canvas canvas')).not.toHaveAttribute('data-motion', /.+/);
    await expect(page.locator('#canvas')).toHaveAttribute('aria-description', 'Battle scene.');
  } else {
    const [x, y] = (await page.getByLabel('Position', { exact: true }).innerText()).split(', ').map(Number);
    origin = await mapSpriteOrigin(page, { x, y });
  }
  const mismatches = await spritePixelMismatches(page, `./sprites/classes/${file}.png`, origin, frame);
  expect(mismatches, `Rendered pixels for ${file} frame ${frame ?? 'battle'}`).toBeLessThanOrEqual(1);
}

for (const [classId, viewport] of [
  ['warrior', { width: 390, height: 844 }],
  ['wizard', { width: 320, height: 568 }],
  ['rogue', { width: 844, height: 390 }],
  ['cleric', { width: 390, height: 844 }],
] as const) {
  test(`${classId} uses its own walk and battle art`, async ({ page }) => {
    await page.setViewportSize(viewport);
    const resources =
      classId === 'cleric' ? { currentResources: 3 } : classId === 'rogue' ? { currentResources: 0 } : {};
    await seed(page, {
      ...checkpoint,
      ...resources,
      position: { x: 14, y: 15 },
      character: { ...checkpoint.character, classId },
    });
    await expectSprite(page, classId, 0);
    await steps(page, 'right');
    await expectSprite(page, `${classId}-battle`);
    await page.getByRole('button', { name: 'Run', exact: true }).tap();
    await expect(page.getByLabel('Position', { exact: true })).toHaveText('14, 15');
    await expectSprite(page, classId, 0);
  });
}

test('successful moves alternate frames in all directions across scrolling', async ({ page }) => {
  await seed(page, { ...checkpoint, position: { x: 6, y: 7 } });
  for (const [direction, first] of [
    ['left', 1],
    ['down', 0],
    ['right', 2],
    ['up', 3],
  ] as const) {
    await steps(page, direction);
    await expectSprite(page, 'warrior', first);
    await steps(page, direction);
    await expectSprite(page, 'warrior', first + 4);
  }
  await steps(page, 'right');
  await expect(page.locator('#canvas')).toHaveAttribute('aria-description', 'World columns 1–10, rows 3–12.');
  await expectSprite(page, 'warrior', 2);
  await steps(page, 'left', 4);
  await expectSprite(page, 'warrior', 5);
  await steps(page, 'left');
  await expectSprite(page, 'warrior', 5);
});

test('blocked movement, victory, defeat, Resume, and Restart keep the right pose', async ({ page }) => {
  const world = {
    ...checkpoint.world,
    encounters: [
      { ...checkpoint.world.encounters[0], position: { x: 6, y: 3 } },
      ...checkpoint.world.encounters.slice(1),
    ],
  };
  await seed(page, { ...checkpoint, world });
  await steps(page, 'up');
  await expectSprite(page, 'warrior', 0);
  await steps(page, 'right', 2);
  await expectSprite(page, 'warrior', 6);
  await steps(page, 'right');
  await page.getByRole('button', { name: 'Run', exact: true }).tap();
  await expectSprite(page, 'warrior', 6);
  await steps(page, 'right');
  await attack(page, [8, 8, 8, 8, 8, 1, 1, 1, 1]);
  await expect(page.getByRole('heading', { name: 'Victory!' })).toBeVisible();
  await expectSprite(page, 'warrior-battle');
  await page.getByRole('button', { name: 'Return to map' }).tap();
  await expectSprite(page, 'warrior', 6);
  await page.reload();
  await page.getByRole('button', { name: 'Resume', exact: true }).tap();
  await expectSprite(page, 'warrior', 0);

  await seed(page, { ...checkpoint, world, hp: 2, position: { x: 4, y: 3 } });
  await steps(page, 'right');
  await expectSprite(page, 'warrior', 2);
  await steps(page, 'right');
  await attack(page, losingFaces);
  await expect(page.getByRole('heading', { name: 'Defeated', exact: true })).toBeVisible();
  await expectSprite(page, 'warrior-battle');
  await page.getByRole('button', { name: 'Restart adventure', exact: true }).tap();
  await expectSprite(page, 'warrior', 0);
});

test('switching roster slots swaps the class and resets facing', async ({ page }) => {
  const roster = wrapCheckpoint();
  const wizard = wrapCheckpoint({
    ...checkpoint,
    character: { ...checkpoint.character, classId: 'wizard', name: 'Ash' },
  }).slots[0];
  roster.slots.push({ ...wizard, id: '00000000-0000-4000-8000-000000000002' });
  await page.goto('./');
  await page.evaluate((value) => localStorage.setItem('simple-rpg.save.v29', JSON.stringify(value)), roster);
  await page.reload();
  await page
    .getByRole('article', { name: 'Adventurer' })
    .getByRole('button', { name: 'Resume', exact: true })
    .tap();
  await steps(page, 'right');
  await expectSprite(page, 'warrior', 2);
  await page.getByRole('button', { name: 'Return to characters' }).tap();
  await page.getByRole('article', { name: 'Ash' }).getByRole('button', { name: 'Resume', exact: true }).tap();
  await expectSprite(page, 'wizard', 0);
});

test('movement received while textures load keeps its latest pose', async ({ page }) => {
  let releaseTexture!: () => void;
  const textureGate = new Promise<void>((resolve) => {
    releaseTexture = resolve;
  });
  await page.route('**/sprites/classes/warrior.png', async (route) => {
    await textureGate;
    await route.continue();
  });
  await page.addInitScript(
    (roster) => localStorage.setItem('simple-rpg.save.v29', JSON.stringify(roster)),
    wrapCheckpoint(),
  );
  try {
    await page.goto('./', { waitUntil: 'domcontentloaded' });
    await page.getByRole('button', { name: 'Resume', exact: true }).tap();
    await steps(page, 'right', 2);
    await expect(page.getByLabel('Position', { exact: true })).toHaveText('5, 3');
  } finally {
    releaseTexture();
  }
  await expectSprite(page, 'warrior', 6);
});

test('a missing class sprite still leaves a visible fallback hero', async ({ page }) => {
  await page.route('**/sprites/classes/warrior*.png', (route) => route.abort());
  await page.goto('./');
  await page.evaluate(() => {
    Math.random = () => 0;
  });
  await startAdventure(page);
  const screenshot = await page.locator('#canvas canvas').screenshot(nativeScreenshot);
  const origin = await mapSpriteOrigin(page, (await readCheckpoint(page)).position);
  const pixel = await page.evaluate(
    async ({ shot, origin }) => {
      const image = new Image();
      image.src = `data:image/png;base64,${shot}`;
      await image.decode();
      const canvas = document.createElement('canvas');
      canvas.width = image.width;
      canvas.height = image.height;
      const context = canvas.getContext('2d')!;
      context.drawImage(image, 0, 0);
      return [...context.getImageData(origin.x + 10, origin.y + 8, 1, 1).data];
    },
    { shot: screenshot.toString('base64'), origin },
  );
  expect(pixel).toEqual([0xe4, 0xc6, 0x9a, 255]);
});
