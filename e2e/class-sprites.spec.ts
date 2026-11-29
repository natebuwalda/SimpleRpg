import { expect, test, type Page } from '@playwright/test';
import { attack, checkpoint, losingFaces, seed, startAdventure, steps, wrapCheckpoint } from './helpers';

const battleOrigin = { x: 28, y: 80 };
// Sample the game buffer without fractional viewport scaling or subpixel positioning.
const nativeScreenshot = {
  scale: 'css',
  style: `#canvas {
    position: fixed !important; top: 0 !important; left: 0 !important; margin: 0 !important;
    width: 160px !important; height: 160px !important; max-width: none !important;
    border-radius: 0 !important; z-index: 100 !important;
  }`,
} as const;

async function expectSprite(page: Page, file: string, frame?: number) {
  const stage = page.locator('#canvas');
  await expect(stage).toHaveAttribute('aria-description', frame === undefined ? 'Battle scene.' : /^World columns /);
  const map = await stage.getAttribute('aria-description');
  const origin = { ...battleOrigin };
  if (frame !== undefined) {
    const scope = map?.match(/World columns (\d+)–\d+, rows (\d+)–\d+/);
    if (!scope) throw Error('Expected the overworld');
    const [x, y] = (await page.getByLabel('Position', { exact: true }).innerText()).split(', ').map(Number);
    origin.x = (x - Number(scope[1])) * 16;
    origin.y = (y - Number(scope[2])) * 16;
  }
  const screenshot = await stage.locator('canvas').screenshot(nativeScreenshot);
  const mismatches = await page.evaluate(async ({ file, frame, origin, shot }) => {
    const decode = async (src: string) => {
      const image = new Image();
      image.src = src;
      await image.decode();
      const canvas = document.createElement('canvas');
      canvas.width = image.naturalWidth;
      canvas.height = image.naturalHeight;
      const context = canvas.getContext('2d')!;
      context.drawImage(image, 0, 0);
      return context.getImageData(0, 0, canvas.width, canvas.height);
    };
    const source = await decode(`./sprites/classes/${file}.png`);
    const actual = await decode(`data:image/png;base64,${shot}`);
    if (actual.width !== 160 || actual.height !== 160) throw Error(`Expected a 160×160 canvas screenshot, received ${actual.width}×${actual.height}`);
    const size = frame === undefined ? 32 : 16;
    const sx = frame === undefined ? 0 : frame % 4 * size;
    const sy = frame === undefined ? 0 : Math.floor(frame / 4) * size;
    let differences = 0;
    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        const expected = ((sy + y) * source.width + sx + x) * 4;
        if (source.data[expected + 3] !== 255) continue;
        const observed = ((origin.y + y) * actual.width + origin.x + x) * 4;
        if ([0, 1, 2].some(channel => Math.abs(source.data[expected + channel] - actual.data[observed + channel]) > 2)) differences++;
      }
    }
    return differences;
  }, { file, frame, origin, shot: screenshot.toString('base64') });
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
    const resources = classId === 'cleric' ? { currentResources: 3 } : classId === 'rogue' ? { currentResources: 0 } : {};
    await seed(page, { ...checkpoint, ...resources, position: { x: 14, y: 15 }, character: { ...checkpoint.character, classId } });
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
  for (const [direction, first] of [['left', 1], ['down', 0], ['right', 2], ['up', 3]] as const) {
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
  const world = { ...checkpoint.world, encounters: [
    { ...checkpoint.world.encounters[0], position: { x: 6, y: 3 } },
    ...checkpoint.world.encounters.slice(1),
  ] };
  await seed(page, { ...checkpoint, world });
  await steps(page, 'up');
  await expectSprite(page, 'warrior', 0);
  await steps(page, 'right', 2);
  await expectSprite(page, 'warrior', 6);
  await steps(page, 'right');
  await page.getByRole('button', { name: 'Run', exact: true }).tap();
  await expectSprite(page, 'warrior', 6);
  await steps(page, 'right');
  await attack(page, [8,8,8,8,8, 1,1,1,1]);
  await expect(page.getByRole('heading', { name: 'Victory!' })).toBeVisible();
  await expectSprite(page, 'warrior-battle');
  await page.getByRole('button', { name: 'Back to clearing' }).tap();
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
  await page.getByRole('button', { name: 'Restart', exact: true }).tap();
  await expectSprite(page, 'warrior', 0);
});

test('switching roster slots swaps the class and resets facing', async ({ page }) => {
  const roster = wrapCheckpoint();
  const wizard = wrapCheckpoint({ ...checkpoint, character: { ...checkpoint.character, classId: 'wizard', name: 'Ash' } }).slots[0];
  roster.slots.push({ ...wizard, id: '00000000-0000-4000-8000-000000000002' });
  await page.goto('./');
  await page.evaluate(value => localStorage.setItem('simple-rpg.save.v15', JSON.stringify(value)), roster);
  await page.reload();
  await page.getByRole('article', { name: 'Adventurer' }).getByRole('button', { name: 'Resume', exact: true }).tap();
  await steps(page, 'right');
  await expectSprite(page, 'warrior', 2);
  await page.getByRole('button', { name: 'Return to characters' }).tap();
  await page.getByRole('article', { name: 'Ash' }).getByRole('button', { name: 'Resume', exact: true }).tap();
  await expectSprite(page, 'wizard', 0);
});

test('movement received while textures load keeps its latest pose', async ({ page }) => {
  let releaseTexture!: () => void;
  const textureGate = new Promise<void>(resolve => { releaseTexture = resolve; });
  await page.route('**/sprites/classes/warrior.png', async route => {
    await textureGate;
    await route.continue();
  });
  await page.addInitScript(roster => localStorage.setItem('simple-rpg.save.v15', JSON.stringify(roster)), wrapCheckpoint());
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
  await page.route('**/sprites/classes/warrior*.png', route => route.abort());
  await page.goto('./');
  await startAdventure(page);
  const screenshot = await page.locator('#canvas canvas').screenshot(nativeScreenshot);
  const pixel = await page.evaluate(async shot => {
    const image = new Image();
    image.src = `data:image/png;base64,${shot}`;
    await image.decode();
    const canvas = document.createElement('canvas');
    canvas.width = image.width;
    canvas.height = image.height;
    const context = canvas.getContext('2d')!;
    context.drawImage(image, 0, 0);
    return [...context.getImageData(56, 52, 1, 1).data];
  }, screenshot.toString('base64'));
  expect(pixel).toEqual([0xe4, 0xc6, 0x9a, 255]);
});
