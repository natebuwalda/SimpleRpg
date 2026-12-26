import type { MonsterRarity } from '../game/monster-rarity';

export const GLOW_COLORS = { rare: 0x529bff, epic: 0x9a63d8 } as const;

// Fit the painted silhouette, ignoring the transparent margins in the original map tile.
function silhouette({ data, width, height }: ImageData) {
  let left = width,
    top = height,
    right = -1,
    bottom = -1;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      if (!data[(y * width + x) * 4 + 3]) continue;
      left = Math.min(left, x);
      top = Math.min(top, y);
      right = Math.max(right, x);
      bottom = Math.max(bottom, y);
    }
  }
  if (right < left) return null;
  return { left, top, width: right - left + 1, height: bottom - top + 1 };
}

// Expand the silhouette one pixel at a time without smoothing the sprite edges.
function addOutline(context: CanvasRenderingContext2D, layer: CanvasRenderingContext2D, color: string) {
  const size = context.canvas.width;
  layer.clearRect(0, 0, size, size);
  layer.drawImage(context.canvas, 0, 0);
  context.drawImage(layer.canvas, -1, 0);
  context.drawImage(layer.canvas, 1, 0);
  context.drawImage(layer.canvas, 0, -1);
  context.drawImage(layer.canvas, 0, 1);
  context.globalCompositeOperation = 'source-in';
  context.fillStyle = color;
  context.fillRect(0, 0, size, size);
  context.globalCompositeOperation = 'source-over';
  context.drawImage(layer.canvas, 0, 0);
}

function drawSilhouette(context: CanvasRenderingContext2D, source: HTMLImageElement, style: MapMonsterStyle) {
  const size = context.canvas.width;
  context.drawImage(source, 0, 0);
  const bounds = silhouette(context.getImageData(0, 0, size, size));
  if (!bounds) return;
  // Keep boss pixels at native resolution. Lift shorter sprites to expose the
  // shadow only when there is room for both outline pixels above the sprite.
  if (style === 'boss') {
    if (bounds.top >= 4) {
      context.clearRect(0, 0, size, size);
      context.drawImage(source, 0, -2);
    }
    return;
  }
  context.clearRect(0, 0, size, size);
  context.imageSmoothingEnabled = false;

  // Keep the same sprite footprint for every rarity. The tile clips the outer rim at its edges.
  const footLine = size - 3;
  const scale = Math.min((size - 2) / bounds.width, (footLine - 1) / bounds.height);
  const width = Math.round(bounds.width * scale);
  const height = Math.round(bounds.height * scale);
  const x = Math.floor((size - width) / 2);
  const y = footLine - height;
  context.drawImage(source, bounds.left, bounds.top, bounds.width, bounds.height, x, y, width, height);
}

export type MapMonsterStyle = 'boss' | MonsterRarity;

const MAP_RIMS = {
  boss: '#ff8a30',
  common: '#ffe6ac',
  rare: '#' + GLOW_COLORS.rare.toString(16),
  epic: '#' + GLOW_COLORS.epic.toString(16),
};

export function drawMapMonster(
  context: CanvasRenderingContext2D,
  source: HTMLImageElement,
  style: MapMonsterStyle,
) {
  drawSilhouette(context, source, style);

  const size = context.canvas.width;

  const layer = document.createElement('canvas');
  layer.width = layer.height = size;
  const snapshot = layer.getContext('2d')!;
  addOutline(context, snapshot, '#100c13');
  addOutline(context, snapshot, MAP_RIMS[style]);
}
