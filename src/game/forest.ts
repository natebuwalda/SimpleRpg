import type { BiomeId } from './biomes';
import type { RandomSource } from './dice';
import { isReachableLayout, isValidLayout, MAP_BORDER } from './terrain';
import { hasInteriorThroughTrail, planTrails, TRAIL_FAMILIES, trailTiles, type TrailFamily } from './trail-layouts';
import { carveSidePaths } from './side-paths';
import type { WorldGeometry } from './types';

const MAX_CANDIDATES = 6;

function carveTerrain(tileset: BiomeId, width: number, height: number, family: TrailFamily, rng: RandomSource): WorldGeometry {
  const { spawn, clearings, trails } = planTrails(family, width, height, rng);
  const randomInt = (range: number) => Math.floor(rng() * range);
  const variation = (base: number) => String(base + Number(rng() < .25));
  const tiles = Array.from({ length: height }, () => Array.from({ length: width }, () => variation(4)));
  for (const { center, radiusX, radiusY } of clearings) {
    for (let y = center.y - radiusY; y <= center.y + radiusY; y++)
      for (let x = center.x - radiusX; x <= center.x + radiusX; x++) tiles[y][x] = variation(0);
  }
  for (const trail of trails) for (const { x, y } of trailTiles(trail)) tiles[y][x] = variation(2);

  const rocks: { x: number; y: number }[] = [];
  for (let y = MAP_BORDER; y < height - MAP_BORDER; y++)
    for (let x = MAP_BORDER; x < width - MAP_BORDER; x++) if (tiles[y][x] >= '4') rocks.push({ x, y });
  for (let i = 0; i < 3 && rocks.length; i++) {
    const [{ x, y }] = rocks.splice(randomInt(rocks.length), 1);
    tiles[y][x] = variation(6);
  }
  return { tileset, width, height, spawn, tiles: tiles.map(row => row.join('')) };
}

function repeatsLayout(world: WorldGeometry, previous?: WorldGeometry): boolean {
  if (!previous || world.width !== previous.width || world.height !== previous.height) return false;
  const mask = (row: string) => row.replace(/[0-3]/g, '0').replace(/[4-7]/g, '4');
  return world.tiles.every((row, y) => mask(row) === mask(previous.tiles[y]));
}

export function generateTerrain(tileset: BiomeId, rng: RandomSource, previous?: WorldGeometry): WorldGeometry {
  const width = 20 + Math.floor(rng() * 21);
  const height = 20 + Math.floor(rng() * 21);
  const validBase = (candidate: WorldGeometry) => hasInteriorThroughTrail(candidate) && isValidLayout(candidate, []);
  for (let attempt = 0; attempt < MAX_CANDIDATES; attempt++) {
    const family = TRAIL_FAMILIES[Math.floor(rng() * TRAIL_FAMILIES.length)];
    const candidate = carveTerrain(tileset, width, height, family, rng);
    if (!validBase(candidate)) continue;
    const expanded = carveSidePaths(candidate, rng);
    if (!repeatsLayout(expanded, previous) && isReachableLayout(expanded, [])) return expanded;
  }
  // Cross and spiral have different masks on every supported rectangle.
  for (const family of ['cross', 'spiral'] as const) {
    const candidate = carveTerrain(tileset, width, height, family, () => 0);
    if (validBase(candidate) && !repeatsLayout(candidate, previous)) return candidate;
  }
  throw new Error('No valid trail layout found.');
}

export function generateForest(rng: RandomSource, previous?: WorldGeometry): WorldGeometry {
  return generateTerrain('forest', rng, previous);
}
