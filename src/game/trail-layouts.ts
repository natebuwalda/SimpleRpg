import type { RandomSource } from './dice';
import { MAP_BORDER, STEP_OFFSETS } from './terrain';
import type { Position, WorldGeometry } from './types';

export const TRAIL_FAMILIES = ['cross', 'offset-loop', 'spiral'] as const;
export type TrailFamily = (typeof TRAIL_FAMILIES)[number];
type Clearing = { center: Position; radiusX: number; radiusY: number };
export type TrailLayout = { spawn: Position; clearings: Clearing[]; trails: Position[][] };

export function planTrails(
  family: TrailFamily,
  width: number,
  height: number,
  rng: RandomSource,
): TrailLayout {
  const west = 5 + Number(rng() < 0.5);
  const east = width - 6 - Number(rng() < 0.5);
  const north = 5 + Number(rng() < 0.5);
  const south = height - 6 - Number(rng() < 0.5);
  const midX = Math.floor(width / 2) - Number(rng() < 0.5);
  const midY = Math.floor(height / 2) - Number(rng() < 0.5);
  // All families consume the same six initial draws, including spiral.
  return trailPlans[family]({ west, east, north, south, midX, midY, width, height, rng });
}
interface TrailContext {
  west: number;
  east: number;
  north: number;
  south: number;
  midX: number;
  midY: number;
  width: number;
  height: number;
  rng: RandomSource;
}
type TrailPlan = (context: TrailContext) => TrailLayout;
const point = (x: number, y: number): Position => ({ x, y });
const clearing = (center: Position, radius = 1): Clearing => ({ center, radiusX: radius, radiusY: radius });

const trailPlans: Record<TrailFamily, TrailPlan> = {
  cross({ west, east, north, south, midX, midY, rng }) {
    const start = point(west, midY);
    const end = point(east, midY);
    const top = point(midX, north);
    const bottom = point(midX, south);
    // Pair the arms so their outer clearings have another exit.
    const linkNorth = rng() < 0.5 ? start : end;
    const linkSouth = linkNorth === start ? end : start;
    return {
      spawn: start,
      clearings: [
        clearing(start, 2),
        clearing(point(midX, midY)),
        clearing(end, 2),
        clearing(top),
        clearing(bottom),
      ],
      trails: [
        [start, end],
        [top, bottom],
        [linkNorth, point(linkNorth.x, north), top],
        [linkSouth, point(linkSouth.x, south), bottom],
      ],
    };
  },
  'offset-loop'({ west, east, north, south, midY }) {
    const start = point(west, north);
    const knee = south - 2;
    const southeast = point(east, south);
    const innerCorner = point(west + 2, south);
    return {
      spawn: start,
      clearings: [
        clearing(start, 2),
        clearing(point(east, north)),
        clearing(southeast),
        clearing(innerCorner),
      ],
      trails: [
        [
          start,
          point(east, north),
          southeast,
          innerCorner,
          point(innerCorner.x, knee),
          point(west, knee),
          start,
        ],
        [point(west, midY), point(east, midY)],
      ],
    };
  },
  spiral({ width, height, rng }) {
    // Leave room for a blocking lane between each turn on the smallest map.
    const left = 5,
      right = width - 6,
      top = 5,
      bottom = height - 6;
    const innerLeft = Math.floor(width / 2) - 2;
    const innerRight = innerLeft + 3 + Math.floor(((width - 20) * rng()) / 8);
    const innerTop = Math.floor(height / 2) - 2;
    const innerBottom = innerTop + 3 + Math.floor(((height - 20) * rng()) / 8);
    const mirrorX = rng() < 0.5,
      mirrorY = rng() < 0.5;
    const orient = (x: number, y: number) => point(mirrorX ? width - 1 - x : x, mirrorY ? height - 1 - y : y);
    const start = orient(left, top);
    const inner = orient(innerLeft, innerBottom);
    return {
      spawn: start,
      clearings: [clearing(start), clearing(orient(right, bottom)), clearing(inner)],
      trails: [
        [
          start,
          orient(right, top),
          orient(right, bottom),
          orient(left, bottom),
          orient(left, innerTop),
          orient(innerRight, innerTop),
          orient(innerRight, innerBottom),
          inner,
        ],
        [inner, orient(innerLeft, bottom)],
      ],
    };
  },
};

export function trailTiles(waypoints: readonly Position[]): Position[] {
  if (!waypoints.length) return [];
  const tiles = [waypoints[0]];
  for (let index = 1; index < waypoints.length; index++) {
    const start = waypoints[index - 1];
    const end = waypoints[index];
    const dx = end.x - start.x,
      dy = end.y - start.y;
    if (dx && dy) throw new RangeError('Trail waypoints must be joined by cardinal steps.');
    const distance = Math.abs(dx) + Math.abs(dy);
    for (let step = 1; step <= distance; step++) {
      tiles.push({ x: start.x + step * Math.sign(dx), y: start.y + step * Math.sign(dy) });
    }
  }
  return tiles;
}

export function hasInteriorThroughTrail({ tiles, width, height }: WorldGeometry): boolean {
  const minX = MAP_BORDER + Math.floor((width - 2 * MAP_BORDER) / 3);
  const minY = MAP_BORDER + Math.floor((height - 2 * MAP_BORDER) / 3);
  const maxX = width - minX,
    maxY = height - minY;
  const inside = (x: number, y: number) => x >= minX && x < maxX && y >= minY && y < maxY;
  const isTrail = (x: number, y: number) => tiles[y]?.[x] === '2' || tiles[y]?.[x] === '3';
  const offsets = Object.values(STEP_OFFSETS);
  const visited = new Set<number>();
  for (let y = minY; y < maxY; y++)
    for (let x = minX; x < maxX; x++) {
      const key = y * width + x;
      if (!isTrail(x, y) || visited.has(key)) continue;
      const entrances = new Set<number>();
      const queue = [{ x, y }];
      visited.add(key);
      for (const tile of queue)
        for (const step of offsets) {
          const nx = tile.x + step.x,
            ny = tile.y + step.y;
          if (!isTrail(nx, ny)) continue;
          const neighbor = ny * width + nx;
          if (!inside(nx, ny)) entrances.add(tile.y * width + tile.x);
          else if (!visited.has(neighbor)) {
            visited.add(neighbor);
            queue.push({ x: nx, y: ny });
          }
        }
      if (entrances.size > 1) return true;
    }
  return false;
}
