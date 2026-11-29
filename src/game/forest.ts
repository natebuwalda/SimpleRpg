import type { BiomeId } from './biomes';
import type { RandomSource } from './dice';
import { isValidLayout, MAP_BORDER } from './terrain';
import type { WorldGeometry } from './types';

const MAX_CANDIDATES = 6;

function carveTerrain(tileset: BiomeId, width: number, height: number, rng: RandomSource): WorldGeometry {
  const randomInt = (range: number) => Math.floor(rng() * range);
  const variation = (base: number) => String(base + Number(rng() < .25));
  const tiles = Array.from({ length: height }, () => Array.from({ length: width }, () => variation(4)));
  const west = 6 + randomInt(2);
  const east = width - 7 - randomInt(2);
  const north = 6 + randomInt(2);
  const south = height - 7 - randomInt(2);
  const clearings = [{ x: west, y: north }, { x: east, y: north }, { x: east, y: south }, { x: west, y: south }];
  const open = (x: number, y: number, base: number) => { tiles[y][x] = variation(base); };
  for (const { x, y } of clearings) {
    const radiusX = 2 + randomInt(2);
    const radiusY = 2 + randomInt(2);
    for (let row = y - radiusY; row <= y + radiusY; row++)
      for (let column = x - radiusX; column <= x + radiusX; column++) open(column, row, 0);
  }

  for (let x = west; x <= east; x++) {
    open(x, north, 2);
    open(x, south, 2);
  }
  for (let y = north; y <= south; y++) {
    open(west, y, 2);
    open(east, y, 2);
  }

  const side = Math.floor((west + east) / 2);
  const sideLength = 1 + randomInt(3);
  for (let step = 1; step <= sideLength; step++) open(side, north - step, 0);

  const rocks: { x: number; y: number }[] = [];
  for (let y = MAP_BORDER; y < height - MAP_BORDER; y++)
    for (let x = MAP_BORDER; x < width - MAP_BORDER; x++) if (tiles[y][x] >= '4') rocks.push({ x, y });
  for (let i = 0; i < 3 && rocks.length; i++) {
    const [{ x, y }] = rocks.splice(randomInt(rocks.length), 1);
    tiles[y][x] = variation(6);
  }
  return { tileset, width, height, spawn: { x: west, y: north }, tiles: tiles.map(row => row.join('')) };
}

function repeatsLayout(world: WorldGeometry, previous?: WorldGeometry): boolean {
  if (!previous || world.width !== previous.width || world.height !== previous.height) return false;
  const mask = (row: string) => row.replace(/[0-3]/g, '0').replace(/[4-7]/g, '4');
  return world.tiles.every((row, y) => mask(row) === mask(previous.tiles[y]));
}

export function generateTerrain(tileset: BiomeId, rng: RandomSource, previous?: WorldGeometry): WorldGeometry {
  const width = 20 + Math.floor(rng() * 21);
  const height = 20 + Math.floor(rng() * 21);
  for (let attempt = 0; attempt < MAX_CANDIDATES; attempt++) {
    const candidate = carveTerrain(tileset, width, height, rng);
    if (!repeatsLayout(candidate, previous) && isValidLayout(candidate, [])) return candidate;
  }
  // Opposite fixed draws place the ring differently, even if the caller repeats every random draw.
  const firstFallback = carveTerrain(tileset, width, height, () => 0);
  return repeatsLayout(firstFallback, previous) ? carveTerrain(tileset, width, height, () => .999) : firstFallback;
}

export function generateForest(rng: RandomSource, previous?: WorldGeometry): WorldGeometry {
  return generateTerrain('forest', rng, previous);
}
