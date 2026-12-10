import { expect, type Page } from '@playwright/test';
import type { Position } from '../src/game/types';

// Sample the game buffer without fractional viewport scaling or subpixel positioning.
export const nativeScreenshot = {
  scale: 'css',
  style: `#canvas {
    position: fixed !important; top: 0 !important; left: 0 !important; margin: 0 !important;
    width: 160px !important; height: 160px !important; max-width: none !important;
    border-radius: 0 !important; z-index: 100 !important;
  }`,
} as const;

export async function mapSpriteOrigin(page: Page, position: Position): Promise<Position> {
  const stage = page.locator('#canvas');
  await expect(stage).toHaveAttribute('aria-description', /^World columns /);
  const description = await stage.getAttribute('aria-description');
  const bounds = description?.match(/World columns (\d+)–\d+, rows (\d+)–\d+/);
  if (!bounds) throw Error('Expected the overworld');
  return { x: (position.x - Number(bounds[1])) * 16, y: (position.y - Number(bounds[2])) * 16 };
}

export async function spritePixelMismatches(page: Page, file: string, origin: Position, frame?: number, tint = [255, 255, 255]): Promise<number> {
  const stage = page.locator('#canvas');
  const screenshot = await stage.locator('canvas').screenshot(nativeScreenshot);
  return page.evaluate(async ({ file, frame, origin, shot, tint }) => {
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
    const source = await decode(file);
    const actual = await decode(`data:image/png;base64,${shot}`);
    if (actual.width !== 160 || actual.height !== 160) throw Error(`Expected a 160×160 canvas screenshot, received ${actual.width}×${actual.height}`);
    const size = frame === undefined ? source.width : 16;
    const sx = frame === undefined ? 0 : frame % 4 * size;
    const sy = frame === undefined ? 0 : Math.floor(frame / 4) * size;
    let differences = 0;
    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        const expected = ((sy + y) * source.width + sx + x) * 4;
        if (source.data[expected + 3] !== 255) continue;
        const observed = ((origin.y + y) * actual.width + origin.x + x) * 4;
        if ([0, 1, 2].some(channel => Math.abs(source.data[expected + channel] * tint[channel] / 255 - actual.data[observed + channel]) > 2)) differences++;
      }
    }
    return differences;
  }, { file, frame, origin, tint, shot: screenshot.toString('base64') });
}



export async function glowPixels(page: Page, origin: Position, size: number, color: 'blue' | 'purple') {
  const screenshot = await page.locator('#canvas canvas').screenshot(nativeScreenshot);
  return page.evaluate(async ({ shot, origin, size, color }) => {
    const image = new Image();
    image.src = 'data:image/png;base64,' + shot;
    await image.decode();
    const area = document.createElement('canvas');
    area.width = image.naturalWidth;
    area.height = image.naturalHeight;
    const ctx = area.getContext('2d')!;
    ctx.drawImage(image, 0, 0);
    const pixels = ctx.getImageData(origin.x, origin.y, size, size).data;
    const expected = color === 'blue' ? [93, 180, 255] : [201, 121, 255];
    let matches = 0;
    for (let index = 0; index < pixels.length; index += 4) {
      if (expected.every((channel, offset) => Math.abs(pixels[index + offset] - channel) <= 2)) matches++;
    }
    return matches;
  }, { shot: screenshot.toString('base64'), origin, size, color });
}
