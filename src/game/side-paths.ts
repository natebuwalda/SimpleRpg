import type { RandomSource } from './dice';
import { isWalkable, MAP_BORDER, STEP_OFFSETS } from './terrain';
import type { Position, WorldGeometry } from './types';

const directions = Object.values(STEP_OFFSETS);
const MIN_STEPS = 3;
const MAX_STEPS = 9;
const ATTEMPTS_PER_BRANCH = 16;

const add = (a: Position, b: Position): Position => ({ x: a.x + b.x, y: a.y + b.y });
const same = (a: Position, b: Position) => a.x === b.x && a.y === b.y;
const neighbors = (tile: Position) => directions.map(step => add(tile, step));

export function carveSidePaths(world: WorldGeometry, rng: RandomSource): WorldGeometry {
  const { width, height } = world;
  const tiles = world.tiles.map(row => [...row]);
  const index = ({ x, y }: Position) => y * width + x;
  const inside = ({ x, y }: Position) => x >= MAP_BORDER && y >= MAP_BORDER && x < width - MAP_BORDER && y < height - MAP_BORDER;
  const open = new Set<number>();
  const roots: Position[] = [];
  for (let y = MAP_BORDER; y < height - MAP_BORDER; y++) for (let x = MAP_BORDER; x < width - MAP_BORDER; x++) {
    const tile = { x, y };
    if (isWalkable(world, tile)) open.add(index(tile));
    if (tiles[y][x] === '2' || tiles[y][x] === '3') roots.push(tile);
  }
  const available = (tile: Position, tip: Position, occupied: ReadonlySet<number>) =>
    inside(tile) && !occupied.has(index(tile))
    && neighbors(tile).every(neighbor => same(neighbor, tip) || !occupied.has(index(neighbor)));
  const candidates = roots.flatMap(root => directions.map(step => ({ root, step }))
    .filter(({ step }) => available(add(root, step), root, open)));
  const pick = (length: number) => Math.floor(rng() * length);
  const target = 1 + pick(3);
  let carved = 0;

  for (let attempt = 0; attempt < target * ATTEMPTS_PER_BRANCH && carved < target && candidates.length; attempt++) {
    const [{ root, step }] = candidates.splice(pick(candidates.length), 1);
    const first = add(root, step);
    if (!available(first, root, open)) continue;
    const planned = new Set(open);
    const corridor = [first];
    planned.add(index(first));
    let tip = first, direction = step;
    const length = MIN_STEPS + pick(MAX_STEPS - MIN_STEPS + 1);
    while (corridor.length < length) {
      const choices = directions.filter(next => available(add(tip, next), tip, planned));
      if (!choices.length) break;
      direction = choices[pick(choices.length)];
      tip = add(tip, direction);
      corridor.push(tip);
      planned.add(index(tip));
    }
    if (corridor.length < MIN_STEPS) continue;

    if (rng() < .5) {
      const center = add(add(tip, direction), direction);
      const room = Array.from({ length: 9 }, (_, index) => ({
        x: center.x + index % 3 - 1, y: center.y + Math.floor(index / 3) - 1,
      }));
      if (room.every(tile => inside(tile) && !planned.has(index(tile)))) {
        const contacts = room.flatMap(neighbors).filter(tile => planned.has(index(tile)));
        if (contacts.length === 1 && same(contacts[0], tip)) {
          for (const tile of room) {
            tiles[tile.y][tile.x] = rng() < .25 ? '1' : '0';
            open.add(index(tile));
          }
        }
      }
    }
    for (const tile of corridor) {
      tiles[tile.y][tile.x] = rng() < .25 ? '3' : '2';
      open.add(index(tile));
    }
    carved++;
  }
  return carved ? { ...world, tiles: tiles.map(row => row.join('')) } : world;
}
