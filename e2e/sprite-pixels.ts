import { expect, type Page } from '@playwright/test';
import type { Position } from '../src/game/types';

// Sample the game buffer without fractional viewport scaling or subpixel positioning.
const nativeScreenshotFor = (width: number, height: number) =>
  ({
    scale: 'css',
    style: `#canvas {
    position: absolute !important; top: 0 !important; left: 0 !important; margin: 0 !important;
    width: ${width}px !important; height: ${height}px !important; max-width: none !important;
    border-radius: 0 !important; z-index: 100 !important;
  }`,
  }) as const;
export const nativeScreenshot = nativeScreenshotFor(320, 320);

export async function captureStage(page: Page) {
  const canvas = page.locator('#canvas canvas');
  // Compare map art at its native atlas scale. Verify the 2× render buffer
  // separately so a regression to low resolution can't pass unnoticed.
  if (await page.locator('#canvas[data-stage="world"]').count()) {
    await expect(canvas).toHaveAttribute('width', '640');
    await expect(canvas).toHaveAttribute('height', '640');
    const screenshot = await canvas.screenshot(nativeScreenshot);
    return { width: 320, height: 320, shot: screenshot.toString('base64') };
  }
  const { width, height } = await canvas.evaluate((element: HTMLCanvasElement) => ({
    width: element.width,
    height: element.height,
  }));
  const screenshot = await canvas.screenshot(nativeScreenshotFor(width, height));
  return { width, height, shot: screenshot.toString('base64') };
}

export function battleSpritePixelOrigin(
  page: Page,
  side: 'hero' | 'enemy',
  width: number,
  feet: number,
): Position {
  const viewport = page.viewportSize()!;
  const portrait = viewport.width <= 600 && viewport.width < viewport.height;
  const tallPortrait = portrait && viewport.width >= 360 && viewport.height >= 700;
  const anchors = tallPortrait
    ? { hero: [106, 214], enemy: [278, 214] }
    : portrait
      ? { hero: [98, 166], enemy: [250, 166] }
      : { hero: [104, 188], enemy: [264, 186] };
  const [x, y] = anchors[side];
  return { x: x - width / 2, y: y - feet };
}

export async function mapSpriteOrigin(page: Page, position: Position): Promise<Position> {
  const stage = page.locator('#canvas');
  await expect(stage).toHaveAttribute('aria-description', /^World columns /);
  const description = await stage.getAttribute('aria-description');
  const bounds = description?.match(/World columns (\d+)–\d+, rows (\d+)–\d+/);
  if (!bounds) throw Error('Expected the overworld');
  return { x: (position.x - Number(bounds[1])) * 32, y: (position.y - Number(bounds[2])) * 32 };
}

export async function spritePixelMismatches(
  page: Page,
  file: string,
  origin: Position,
  frame?: number,
  tint = [255, 255, 255],
): Promise<number> {
  const stage = await captureStage(page);
  return page.evaluate(
    async ({ file, frame, origin, shot, width, height, tint }) => {
      const decode = async (src: string) => {
        const image = new Image();
        image.src = src;
        await image.decode();
        const canvas = document.createElement('canvas');
        canvas.width = image.naturalWidth;
        canvas.height = image.naturalHeight;
        const context = canvas.getContext('2d')!;
        context.drawImage(image, 0, 0);
        // Compare each species against its original opaque pixels at the new map scale.
        if (src === file && file.includes('/monsters/') && file.endsWith('-map.png')) {
          const { data } = context.getImageData(0, 0, 32, 32);
          const indices = Array.from({ length: 1024 }, (_, i) => i).filter((i) => data[i * 4 + 3] === 255);
          if (!indices.length) throw Error('Empty monster sprite: ' + file);
          const xs = indices.map((i) => i % 32);
          const ys = indices.map((i) => Math.floor(i / 32));
          const left = Math.min(...xs),
            top = Math.min(...ys);
          const w = Math.max(...xs) - left + 1,
            h = Math.max(...ys) - top + 1;
          const fit = Math.min(30 / w, 28 / h);
          const targetW = Math.round(w * fit);
          const targetH = Math.round(h * fit);
          context.imageSmoothingEnabled = false;
          context.clearRect(0, 0, 32, 32);
          context.drawImage(
            image,
            left,
            top,
            w,
            h,
            Math.floor((32 - targetW) / 2),
            29 - targetH,
            targetW,
            targetH,
          );
        }
        return context.getImageData(0, 0, canvas.width, canvas.height);
      };
      const source = await decode(file);
      const actual = await decode(`data:image/png;base64,${shot}`);
      if (actual.width !== width || actual.height !== height)
        throw Error(
          `Expected a ${width}×${height} canvas screenshot, received ${actual.width}×${actual.height}`,
        );
      const size = frame === undefined ? source.width : 32;
      const sx = frame === undefined ? 0 : (frame % 4) * size;
      const sy = frame === undefined ? 0 : Math.floor(frame / 4) * size;
      let differences = 0;
      for (let y = 0; y < size; y++) {
        for (let x = 0; x < size; x++) {
          const expected = ((sy + y) * source.width + sx + x) * 4;
          if (source.data[expected + 3] !== 255) continue;
          const observed = ((origin.y + y) * actual.width + origin.x + x) * 4;
          if (
            [0, 1, 2].some(
              (channel) =>
                Math.abs(
                  (source.data[expected + channel] * tint[channel]) / 255 - actual.data[observed + channel],
                ) > 2,
            )
          )
            differences++;
        }
      }
      return differences;
    },
    { file, frame, origin, tint, ...stage },
  );
}

export async function glowPixels(page: Page, origin: Position, size: number, color: 'blue' | 'purple') {
  const stage = await captureStage(page);
  return page.evaluate(
    async ({ shot, width, height, origin, size, color }) => {
      const image = new Image();
      image.src = 'data:image/png;base64,' + shot;
      await image.decode();
      if (image.naturalWidth !== width || image.naturalHeight !== height)
        throw Error('Screenshot dimensions differ from the game canvas');
      const area = document.createElement('canvas');
      area.width = image.naturalWidth;
      area.height = image.naturalHeight;
      const ctx = area.getContext('2d')!;
      ctx.drawImage(image, 0, 0);
      const pixels = ctx.getImageData(origin.x, origin.y, size, size).data;
      const expected = color === 'blue' ? [82, 155, 255] : [154, 99, 216];
      let matches = 0;
      for (let index = 0; index < pixels.length; index += 4) {
        if (expected.every((channel, offset) => Math.abs(pixels[index + offset] - channel) <= 2)) matches++;
      }
      return matches;
    },
    { ...stage, origin, size, color },
  );
}

export async function expectOutlinedMapSprites(
  page: Page,
  origins: Position[],
  kind: 'common' | 'rare' | 'epic' | 'boss' = 'common',
) {
  const { shot, width, height } = await captureStage(page);
  const rim = { boss: [255, 138, 48], common: [255, 230, 172], rare: [82, 155, 255], epic: [154, 99, 216] }[
    kind
  ];
  const markers = await page.evaluate(
    async ({ shot, width, height, origins, rim }) => {
      const image = new Image();
      image.src = 'data:image/png;base64,' + shot;
      await image.decode();
      const ctx = new OffscreenCanvas(width, height).getContext('2d')!;
      ctx.drawImage(image, 0, 0);
      return origins.map(({ x, y }) => {
        const { data } = ctx.getImageData(x, y, 32, 32);
        const rows = new Set<number>();
        const columns = new Set<number>();
        let shadow = 0;
        let darkEdge = 0;
        let goldBorder = 0;
        for (let pixel = 0; pixel < 1024; pixel++) {
          const i = pixel * 4;
          if (data[i] === 16 && data[i + 1] === 12 && data[i + 2] === 19) darkEdge++;
          if (pixel >= 24 * 32 && data[i] === 25 && data[i + 1] === 44 && data[i + 2] === 43) shadow++;
          if (pixel < 4 * 32 && data[i] === 255 && data[i + 1] === 212 && data[i + 2] === 131) goldBorder++;
          if (data[i] === rim[0] && data[i + 1] === rim[1] && data[i + 2] === rim[2]) {
            rows.add(Math.floor(pixel / 32));
            columns.add(pixel % 32);
          }
        }
        return { rows: rows.size, columns: columns.size, darkEdge, shadow, goldBorder };
      });
    },
    { shot, width, height, origins, rim },
  );
  for (const marker of markers) {
    if (kind === 'boss') expect(marker.goldBorder).toBe(0);
    expect(marker.darkEdge).toBeGreaterThan(28);
    expect(marker.rows).toBeGreaterThan(0);
    expect(marker.shadow).toBeGreaterThan(0);
  }
  return markers;
}
