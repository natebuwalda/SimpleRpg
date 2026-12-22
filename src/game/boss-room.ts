import { isBossId, type BossId } from './bosses';
import type { RandomSource } from './dice';
import { isReachableLayout, isWalkable, MAP_BORDER, STEP_OFFSETS } from './terrain';
import type { Checkpoint, Position, WorldGeometry } from './types';

export type BossRoom = { entrance: Position; footprint: Position[]; bossId: BossId; bossPosition: Position };
type RoomProgress = Pick<Checkpoint, 'world' | 'completedEncounterIds'>;
const offsets = Object.values(STEP_OFFSETS);
const key = ({ x, y }: Position) => `${x},${y}`;
const add = (a: Position, b: Position) => ({ x: a.x + b.x, y: a.y + b.y });
const adjacent = (tile: Position) => offsets.map((offset) => add(tile, offset));
const roomTiles = ({ x, y }: Position) =>
  Array.from({ length: 9 }, (_, i) => ({ x: x + (i % 3) - 1, y: y + Math.floor(i / 3) - 1 }));

export class BossRoomAccess {
  constructor(private readonly progress: RoomProgress) {}
  get status(): 'none' | 'sealed' | 'open' | 'defeated' {
    const { world, completedEncounterIds } = this.progress;
    if (!world.bossRoom) return 'none';
    if (world.encounters.some(({ id }) => !completedEncounterIds.includes(id))) return 'sealed';
    return completedEncounterIds.includes('boss') ? 'defeated' : 'open';
  }
  contains(tile: Position): boolean {
    const room = this.progress.world.bossRoom;
    return !!room && isBossRoomTile(room, tile);
  }
  canEnter(tile: Position): boolean {
    return !this.contains(tile) || this.status !== 'sealed';
  }
  livingBossAt(tile: Position): BossRoom | undefined {
    const { bossRoom } = this.progress.world;
    return bossRoom && this.status === 'open' && key(bossRoom.bossPosition) === key(tile)
      ? bossRoom
      : undefined;
  }
}

function isBossRoomTile(room: BossRoom, tile: Position): boolean {
  return key(room.entrance) === key(tile) || room.footprint.some((position) => key(position) === key(tile));
}

function withTiles(
  world: WorldGeometry,
  locations: readonly Position[],
  value: (tile: Position) => string,
): WorldGeometry {
  const tiles = world.tiles.map((row) => [...row]);
  for (const tile of locations) tiles[tile.y][tile.x] = value(tile);
  return { ...world, tiles: tiles.map((row) => row.join('')) };
}

export function carveBossRoom(
  world: WorldGeometry,
  bossId: BossId,
  reserved: readonly Position[],
  rng: RandomSource,
) {
  const inside = ({ x, y }: Position) =>
    x >= MAP_BORDER && x < world.width - MAP_BORDER && y >= MAP_BORDER && y < world.height - MAP_BORDER;
  const candidates: BossRoom[] = [];
  const occupied = new Set(reserved.map(key));
  for (let y = MAP_BORDER; y < world.height - MAP_BORDER; y++)
    for (let x = MAP_BORDER; x < world.width - MAP_BORDER; x++) {
      // Permit branches from trail tiles. Leave the existing open terrain and features in place.
      if (!/^[23]$/.test(world.tiles[y][x]) || occupied.has(key({ x, y }))) continue;
      for (const offset of offsets) {
        const entrance = add({ x, y }, offset);
        const bossPosition = { x: x + offset.x * 3, y: y + offset.y * 3 };
        const footprint = roomTiles(bossPosition);
        if (
          ![entrance, ...footprint].every((tile) => inside(tile) && !isWalkable(world, tile)) ||
          adjacent(entrance).filter((tile) => isWalkable(world, tile)).length !== 1 ||
          footprint.some((tile) => adjacent(tile).some((neighbor) => isWalkable(world, neighbor)))
        )
          continue;
        candidates.push({ entrance, footprint, bossPosition, bossId });
      }
    }
  if (!candidates.length) return null;
  const bossRoom = candidates[Math.floor(rng() * candidates.length)];
  return {
    bossRoom,
    world: withTiles(world, [bossRoom.entrance, ...bossRoom.footprint], (tile) =>
      key(tile) === key(bossRoom.entrance) ? '2' : '0',
    ),
  };
}

export function validateBossRoom(
  world: WorldGeometry,
  room: BossRoom,
  reserved: readonly Position[],
): boolean {
  const inside = new Set(room.footprint.map(key));
  const entrance = key(room.entrance);
  if (
    room.footprint.length !== 9 ||
    inside.size !== 9 ||
    !roomTiles(room.bossPosition).every((tile) => inside.has(key(tile))) ||
    inside.has(entrance) ||
    [world.spawn, ...reserved].some((tile) => isBossRoomTile(room, tile))
  )
    return false;
  const footprint = [room.entrance, ...room.footprint];
  if (footprint.some((tile) => !isWalkable(world, tile))) return false;
  const contacts = adjacent(room.entrance).filter((tile) => isWalkable(world, tile));
  if (contacts.length !== 2 || contacts.filter((tile) => inside.has(key(tile))).length !== 1) return false;
  if (
    room.footprint.some((tile) =>
      adjacent(tile).some(
        (neighbor) => isWalkable(world, neighbor) && key(neighbor) !== entrance && !inside.has(key(neighbor)),
      ),
    )
  )
    return false;
  return (
    isReachableLayout(world, [...reserved, room.bossPosition]) &&
    isReachableLayout(
      withTiles(world, footprint, () => '4'),
      reserved,
    )
  );
}

export function readBossRoom(raw: unknown): BossRoom | null {
  if (!raw || typeof raw !== 'object') return null;
  const room = raw as Partial<BossRoom>;
  const position = (tile: unknown): tile is Position =>
    !!tile &&
    typeof tile === 'object' &&
    Number.isInteger((tile as Position).x) &&
    Number.isInteger((tile as Position).y);
  if (
    !position(room.entrance) ||
    !position(room.bossPosition) ||
    !isBossId(room.bossId) ||
    !Array.isArray(room.footprint) ||
    room.footprint.length !== 9 ||
    !room.footprint.every(position)
  )
    return null;
  return {
    entrance: { x: room.entrance.x, y: room.entrance.y },
    footprint: room.footprint.map(({ x, y }) => ({ x, y })),
    bossId: room.bossId,
    bossPosition: { x: room.bossPosition.x, y: room.bossPosition.y },
  };
}
