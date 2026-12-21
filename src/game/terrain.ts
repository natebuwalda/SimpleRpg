import type { Direction, Position, WorldGeometry } from './types';
import { isBiomeId } from './biomes';
import { SIGHT_BUFFER } from './viewport';

export const MAP_BORDER = SIGHT_BUFFER;
export const MAX_EMPTY_BRANCH_STEPS = 4;
export const STEP_OFFSETS: Record<Direction, Position> = {
  up: { x: 0, y: -1 },
  down: { x: 0, y: 1 },
  left: { x: -1, y: 0 },
  right: { x: 1, y: 0 },
};
export function isDirection(value: unknown): value is Direction {
  return typeof value === 'string' && Object.hasOwn(STEP_OFFSETS, value);
}

const cardinal = Object.values(STEP_OFFSETS);

export function isWalkable(world: WorldGeometry, { x, y }: Position): boolean {
  if (!Number.isInteger(x) || !Number.isInteger(y)) return false;
  const tile = world.tiles[y]?.[x];
  return tile === '0' || tile === '1' || tile === '2' || tile === '3';
}

function validGeometry(world: WorldGeometry) {
  const { width, height, spawn, tiles } = world;
  return !(
    !isBiomeId(world.tileset) ||
    !Number.isInteger(width) ||
    width < 20 ||
    width > 40 ||
    !Number.isInteger(height) ||
    height < 20 ||
    height > 40 ||
    !Array.isArray(tiles) ||
    tiles.length !== height ||
    !spawn ||
    tiles.some((row) => typeof row !== 'string' || row.length !== width || /[^0-7]/.test(row)) ||
    !isWalkable(world, spawn)
  );
}
function reachableGraph(
  world: WorldGeometry,
  encounterTiles: readonly Position[],
): Map<number, number[]> | null {
  if (!validGeometry(world)) return null;
  const { width, height, spawn } = world;

  const graph = new Map<number, number[]>();
  const index = ({ x, y }: Position) => y * width + x;
  for (let y = 0; y < height; y++)
    for (let x = 0; x < width; x++) {
      if (!isWalkable(world, { x, y })) continue;
      if (x < MAP_BORDER || y < MAP_BORDER || x >= width - MAP_BORDER || y >= height - MAP_BORDER)
        return null;
      const neighbors = cardinal
        .map((offset) => ({ x: x + offset.x, y: y + offset.y }))
        .filter((tile) => isWalkable(world, tile));
      graph.set(index({ x, y }), neighbors.map(index));
    }

  const start = index(spawn);
  const reachable = new Set([start]);
  const queue = [start];
  for (let cursor = 0; cursor < queue.length; cursor++) {
    for (const neighbor of graph.get(queue[cursor])!) {
      if (reachable.has(neighbor)) continue;
      reachable.add(neighbor);
      queue.push(neighbor);
    }
  }
  return reachable.size === graph.size && encounterTiles.every((tile) => isWalkable(world, tile))
    ? graph
    : null;
}

export function isReachableLayout(world: WorldGeometry, encounterTiles: readonly Position[]): boolean {
  return reachableGraph(world, encounterTiles) !== null;
}

export function isValidLayout(world: WorldGeometry, encounterTiles: readonly Position[]): boolean {
  const graph = reachableGraph(world, encounterTiles);
  if (!graph) return false;
  const inhabited = new Set(encounterTiles.map(({ x, y }) => y * world.width + x));
  for (const [tip, exits] of graph) {
    if (exits.length !== 1) continue;
    let previous = tip;
    let current = exits[0];
    let length = 1;
    let hasMonster = inhabited.has(tip);
    while (graph.get(current)!.length === 2) {
      hasMonster ||= inhabited.has(current);
      const next = graph.get(current)!.find((neighbor) => neighbor !== previous)!;
      previous = current;
      current = next;
      length++;
    }
    if (graph.get(current)!.length === 1) hasMonster ||= inhabited.has(current);
    if (length > MAX_EMPTY_BRANCH_STEPS && !hasMonster) return false;
  }
  return true;
}
