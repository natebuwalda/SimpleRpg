import type { BiomeId } from './biomes';
import type { RandomSource } from './dice';
import { isReachableLayout, isValidLayout, MAP_BORDER, STEP_OFFSETS } from './terrain';
import { hasInteriorThroughTrail, planTrails, TRAIL_FAMILIES, trailTiles, type TrailFamily } from './trail-layouts';
import { carveSidePathsWithTerminals } from './side-paths';
import { placeShops } from './shop-placement';
import type { ShopKind } from './shops';
import type { Position, WorldGeometry } from './types';

const MAX_CANDIDATES = 6;

function carveTerrain(tileset: BiomeId, width: number, height: number, family: TrailFamily, rng: RandomSource) {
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
  const world: WorldGeometry = { tileset, width, height, spawn, tiles: tiles.map(row => row.join('')) };
  const start = clearings[0];
  const startingRoom: Position[] = [];
  for (let y = spawn.y - start.radiusY; y <= spawn.y + start.radiusY; y++)
    for (let x = spawn.x - start.radiusX; x <= spawn.x + start.radiusX; x++) startingRoom.push({ x, y });
  startingRoom.sort((a, b) => Math.abs(a.x - spawn.x) + Math.abs(a.y - spawn.y) - Math.abs(b.x - spawn.x) - Math.abs(b.y - spawn.y));
  const junctions = trails.flatMap(trailTiles).filter(({ x, y }) => Object.values(STEP_OFFSETS)
    .filter(step => /^[23]$/.test(world.tiles[y + step.y]?.[x + step.x] ?? '')).length >= 3);
  return { world, startingRoom, junctions };
}

function repeatsLayout(world: WorldGeometry, previous?: WorldGeometry): boolean {
  if (!previous || world.width !== previous.width || world.height !== previous.height) return false;
  const mask = (row: string) => row.replace(/[0-3]/g, '0').replace(/[4-7]/g, '4');
  return world.tiles.every((row, y) => mask(row) === mask(previous.tiles[y]));
}

export function generateTerrain(tileset: BiomeId, rng: RandomSource, previous?: WorldGeometry): WorldGeometry {
  return generateTerrainWithShops(tileset, rng, [], previous).world;
}

export function generateTerrainWithShops(tileset: BiomeId, rng: RandomSource, kinds: readonly ShopKind[], previous?: WorldGeometry) {
  const width = 20 + Math.floor(rng() * 21);
  const height = 20 + Math.floor(rng() * 21);
  function accept(candidate: ReturnType<typeof carveTerrain>, useSidePaths: boolean) {
    const { world, startingRoom, junctions } = candidate;
    if (!hasInteriorThroughTrail(world) || !isValidLayout(world, [])) return null;
    let expanded = useSidePaths ? carveSidePathsWithTerminals(world, rng) : { world, terminals: [] };
    if (kinds.includes('black-market') && expanded.terminals.length === 0) {
      expanded = carveSidePathsWithTerminals(world, rng, 'required');
    }
    const shops = placeShops(world.spawn, startingRoom, junctions, expanded.terminals, kinds);
    if (!shops || repeatsLayout(expanded.world, previous) || !isReachableLayout(expanded.world, Object.values(shops))) return null;
    return { world: expanded.world, shops };
  }

  for (let attempt = 0; attempt < MAX_CANDIDATES; attempt++) {
    const family = TRAIL_FAMILIES[Math.floor(rng() * TRAIL_FAMILIES.length)];
    const result = accept(carveTerrain(tileset, width, height, family, rng), true);
    if (result) return result;
  }
  // Cross and spiral have different masks on every supported rectangle.
  for (const family of ['cross', 'spiral', 'offset-loop'] as const) {
    const result = accept(carveTerrain(tileset, width, height, family, () => 0), false);
    if (result) return result;
  }
  throw new Error('No valid trail layout found.');
}

export function generateForest(rng: RandomSource, previous?: WorldGeometry): WorldGeometry {
  return generateTerrain('forest', rng, previous);
}
