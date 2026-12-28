import type { BossId } from './bosses';
import { chooseRoomSite } from './room-sites';
import { carveBossRoom } from './boss-room';
import type { BiomeId } from './biomes';
import type { RandomSource } from './dice';
import { isReachableLayout, isValidLayout, MAP_BORDER, STEP_OFFSETS } from './terrain';
import {
  hasInteriorThroughTrail,
  planTrails,
  TRAIL_FAMILIES,
  trailTiles,
  type TrailFamily,
} from './trail-layouts';
import { carveSidePathsWithTerminals } from './side-paths';
import { placeShops } from './shop-placement';
import type { ShopKind } from './shops';
import type { Position, WorldGeometry } from './types';

const MAX_CANDIDATES = 6;

function carveTerrain(
  tileset: BiomeId,
  width: number,
  height: number,
  family: TrailFamily,
  rng: RandomSource,
) {
  const { spawn, clearings, trails } = planTrails(family, width, height, rng);
  const randomInt = (range: number) => Math.floor(rng() * range);
  const variation = (base: number) => String(base + Number(rng() < 0.25));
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
  const world: WorldGeometry = { tileset, width, height, spawn, tiles: tiles.map((row) => row.join('')) };
  const start = clearings[0];
  const startingRoom: Position[] = [];
  for (let y = spawn.y - start.radiusY; y <= spawn.y + start.radiusY; y++)
    for (let x = spawn.x - start.radiusX; x <= spawn.x + start.radiusX; x++) startingRoom.push({ x, y });
  startingRoom.sort(
    (a, b) =>
      Math.abs(a.x - spawn.x) + Math.abs(a.y - spawn.y) - Math.abs(b.x - spawn.x) - Math.abs(b.y - spawn.y),
  );
  const junctions = trails
    .flatMap(trailTiles)
    .filter(
      ({ x, y }) =>
        Object.values(STEP_OFFSETS).filter((step) =>
          /^[23]$/.test(world.tiles[y + step.y]?.[x + step.x] ?? ''),
        ).length >= 3,
    );
  return { world, startingRoom, junctions, mainTrail: trails.flatMap(trailTiles) };
}

function repeatsLayout(world: WorldGeometry, previous?: WorldGeometry): boolean {
  if (!previous || world.width !== previous.width || world.height !== previous.height) return false;
  const mask = (row: string) => row.replace(/[0-3]/g, '0').replace(/[4-7]/g, '4');
  return world.tiles.every((row, y) => mask(row) === mask(previous.tiles[y]));
}

export function generateTerrain(
  tileset: BiomeId,
  rng: RandomSource,
  previous?: WorldGeometry,
): WorldGeometry {
  return generateTerrainWithShops(tileset, rng, [], previous).world;
}

export function generateTerrainWithShops(
  tileset: BiomeId,
  rng: RandomSource,
  kinds: readonly ShopKind[],
  previous?: WorldGeometry,
) {
  return generateMapTerrain(tileset, rng, kinds, previous);
}

export function generateTerrainWithFeatures(
  tileset: BiomeId,
  rng: RandomSource,
  kinds: readonly ShopKind[],
  request: { floorTrap: boolean; boss?: BossId; sanctuaryChance?: number },
  previous?: WorldGeometry,
) {
  const result = generateMapTerrain(tileset, rng, kinds, previous, request);
  if (!result.secretRoom) throw new Error('Missing secret room');
  if (!result.chest) throw new Error('No terminal for the required chest.');
  return { ...result, chest: result.chest, secretRoom: result.secretRoom };
}

function generateMapTerrain(
  tileset: BiomeId,
  rng: RandomSource,
  kinds: readonly ShopKind[],
  previous?: WorldGeometry,
  request?: { floorTrap: boolean; boss?: BossId; sanctuaryChance?: number },
) {
  const width = 20 + Math.floor(rng() * 21);
  const height = 20 + Math.floor(rng() * 21);
  const minimum = Number(kinds.includes('black-market')) + Number(!!request);
  const includeSanctuary = request?.sanctuaryChance && rng() < request.sanctuaryChance;
  function accept(candidate: ReturnType<typeof carveTerrain>, useSidePaths: boolean) {
    const { world, startingRoom, junctions, mainTrail } = candidate;
    if (!hasInteriorThroughTrail(world) || !isValidLayout(world, [])) return null;
    let expanded = useSidePaths ? carveSidePathsWithTerminals(world, rng) : { world, terminals: [] };
    if (expanded.terminals.length < minimum) {
      expanded = carveSidePathsWithTerminals(world, rng, 'required', minimum);
    }
    if (expanded.terminals.length < minimum) return null;
    const shops = placeShops(world.spawn, startingRoom, junctions, expanded.terminals, kinds);
    if (!shops || repeatsLayout(expanded.world, previous)) return null;
    const features = placeFeatures(world.spawn, Object.values(shops), expanded.terminals, mainTrail);
    if (!features) return null;
    const { occupied, chest, floorTrap } = features;
    if (!isReachableLayout(expanded.world, occupied)) return null;
    const rooms = placeRooms(expanded.world, occupied);
    return rooms && { ...rooms, shops, chest, floorTrap };
  }

  function placeRooms(terrain: WorldGeometry, occupied: Position[]) {
    if (!request) return { world: terrain };
    const room = request.boss && carveBossRoom(terrain, request.boss, occupied, rng);
    if (request.boss && !room) return null;
    if (room && repeatsLayout(room.world, previous)) return null;
    const world = room?.world ?? terrain;
    const reserved = room ? [...occupied, room.bossRoom.entrance] : occupied;
    const secretRoom = chooseRoomSite(world, reserved, rng);
    if (!secretRoom) return null;
    const sanctuary = includeSanctuary ? chooseRoomSite(world, reserved, rng, secretRoom) : undefined;
    if (sanctuary === null) return null;
    return { world, secretRoom, sanctuary, bossRoom: room?.bossRoom };
  }
  function placeFeatures(
    spawn: Position,
    shopTiles: Position[],
    terminals: readonly Position[],
    mainTrail: readonly Position[],
  ) {
    const occupied = [spawn, ...shopTiles];
    const free = (tile: Position) => !occupied.some((other) => tile.x === other.x && tile.y === other.y);
    const chest = request ? terminals.find(free) : undefined;
    if (request && !chest) return null;
    if (chest) occupied.push(chest);
    const availableTrail = request?.floorTrap ? mainTrail.filter(free) : [];
    const floorTrap = request?.floorTrap ? availableTrail[Math.floor(rng() * availableTrail.length)] : null;
    if (request?.floorTrap && !floorTrap) return null;
    if (floorTrap) occupied.push(floorTrap);
    return { occupied, chest, floorTrap };
  }

  for (let attempt = 0; attempt < MAX_CANDIDATES; attempt++) {
    const family = TRAIL_FAMILIES[Math.floor(rng() * TRAIL_FAMILIES.length)];
    const result = accept(carveTerrain(tileset, width, height, family, rng), true);
    if (result) return result;
  }
  // Cross and spiral have different masks on every supported rectangle.
  for (const family of ['cross', 'spiral', 'offset-loop'] as const) {
    const result = accept(
      carveTerrain(tileset, width, height, family, () => 0),
      false,
    );
    if (result) return result;
  }
  if (request) {
    // A small map can have no isolated chamber after the other features reserve their tiles.
    // Try roomier layouts with distinct dimensions so one cannot repeat the previous map.
    for (const [fallbackWidth, fallbackHeight] of [
      [30, 30],
      [32, 28],
    ]) {
      const result = accept(
        carveTerrain(tileset, fallbackWidth, fallbackHeight, 'cross', () => 0),
        false,
      );
      if (result) return result;
    }
  }
  throw new Error('No valid trail layout found.');
}

export function generateForest(rng: RandomSource, previous?: WorldGeometry): WorldGeometry {
  return generateTerrain('forest', rng, previous);
}
