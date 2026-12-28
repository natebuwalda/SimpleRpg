import type { RandomSource } from './dice';
import { isWalkable, MAP_BORDER, STEP_OFFSETS } from './terrain';
import type { Position, WorldGeometry } from './types';

export type RoomSite = { approach: Position; entrance: Position; center: Position };
export const roomTiles = ({ x, y }: Position) =>
  Array.from({ length: 9 }, (_, i) => ({ x: x + (i % 3) - 1, y: y + Math.floor(i / 3) - 1 }));

const offsets = Object.values(STEP_OFFSETS);
const contacts = (world: WorldGeometry, tile: Position) =>
  offsets.filter((step) => isWalkable(world, { x: tile.x + step.x, y: tile.y + step.y })).length;

// The entrance touches exactly one trail tile. No other wall can lead into the room.
export function fitsRoom(world: WorldGeometry, { approach, entrance, center }: RoomSite) {
  const dx = entrance.x - approach.x,
    dy = entrance.y - approach.y;
  if (
    Math.abs(dx) + Math.abs(dy) !== 1 ||
    center.x !== approach.x + 3 * dx ||
    center.y !== approach.y + 3 * dy
  )
    return false;
  if (!/^[23]$/.test(world.tiles[approach.y]?.[approach.x] ?? '')) return false;
  const free = ({ x, y }: Position) =>
    x >= MAP_BORDER &&
    x < world.width - MAP_BORDER &&
    y >= MAP_BORDER &&
    y < world.height - MAP_BORDER &&
    !isWalkable(world, { x, y });
  return (
    free(entrance) &&
    contacts(world, entrance) === 1 &&
    roomTiles(center).every((tile) => free(tile) && contacts(world, tile) === 0)
  );
}

export function separated(a: RoomSite, b: RoomSite) {
  const touches = (p: Position, q: Position) => Math.abs(p.x - q.x) + Math.abs(p.y - q.y) <= 1;
  const tiles = [a.entrance, ...roomTiles(a.center)];
  return (
    !(a.approach.x === b.approach.x && a.approach.y === b.approach.y) &&
    [b.entrance, ...roomTiles(b.center)].every((p) => tiles.every((q) => !touches(p, q)))
  );
}

export function chooseRoomSite(
  world: WorldGeometry,
  reserved: readonly Position[],
  rng: RandomSource,
  other?: RoomSite,
) {
  const sites: RoomSite[] = [];
  for (let y = MAP_BORDER; y < world.height - MAP_BORDER; y++)
    for (let x = MAP_BORDER; x < world.width - MAP_BORDER; x++) {
      if (!/^[23]$/.test(world.tiles[y]?.[x] ?? '') || reserved.some((tile) => tile.x === x && tile.y === y))
        continue;
      for (const step of offsets) {
        const site = {
          approach: { x, y },
          entrance: { x: x + step.x, y: y + step.y },
          center: { x: x + 3 * step.x, y: y + 3 * step.y },
        };
        if (fitsRoom(world, site) && (!other || separated(other, site))) sites.push(site);
      }
    }
  return sites.length ? sites[Math.floor(rng() * sites.length)] : null;
}
