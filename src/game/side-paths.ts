import type { RandomSource } from './dice';
import { isWalkable, MAP_BORDER, STEP_OFFSETS } from './terrain';
import type { Position, WorldGeometry } from './types';

const directions = Object.values(STEP_OFFSETS);
const MIN_STEPS = 3;
const MAX_STEPS = 9;
const ATTEMPTS_PER_BRANCH = 16;

const add = (a: Position, b: Position): Position => ({ x: a.x + b.x, y: a.y + b.y });
const same = (a: Position, b: Position) => a.x === b.x && a.y === b.y;
const neighbors = (tile: Position) => directions.map((step) => add(tile, step));

export function carveSidePaths(world: WorldGeometry, rng: RandomSource): WorldGeometry {
  return carveSidePathsWithTerminals(world, rng).world;
}

export function carveSidePathsWithTerminals(
  world: WorldGeometry,
  rng: RandomSource,
  mode: 'normal' | 'required' = 'normal',
  minimum = 1,
) {
  const { width, height } = world;
  const tiles = world.tiles.map((row) => [...row]);
  const index = ({ x, y }: Position) => y * width + x;
  const inside = ({ x, y }: Position) =>
    x >= MAP_BORDER && y >= MAP_BORDER && x < width - MAP_BORDER && y < height - MAP_BORDER;
  const open = new Set<number>();
  const roots: Position[] = [];
  for (let y = MAP_BORDER; y < height - MAP_BORDER; y++)
    for (let x = MAP_BORDER; x < width - MAP_BORDER; x++) {
      const tile = { x, y };
      if (isWalkable(world, tile)) open.add(index(tile));
      if (tiles[y][x] === '2' || tiles[y][x] === '3') roots.push(tile);
    }
  const available = (tile: Position, tip: Position, occupied: ReadonlySet<number>) =>
    inside(tile) &&
    !occupied.has(index(tile)) &&
    neighbors(tile).every((neighbor) => same(neighbor, tip) || !occupied.has(index(neighbor)));
  const candidates = roots.flatMap((root) =>
    directions.map((step) => ({ root, step })).filter(({ step }) => available(add(root, step), root, open)),
  );
  const pick = (length: number) => Math.floor(rng() * length);
  const target = 1 + pick(3);
  const terminals: Position[] = [];
  if (mode === 'required') carveRequiredPaths();
  else carveRandomPaths();
  return {
    world: terminals.length ? { ...world, tiles: tiles.map((row) => row.join('')) } : world,
    terminals,
  };
  function carveRequiredPaths() {
    function extend(corridor: Position[], occupied: Set<number>): Position[] | null {
      if (corridor.length === MIN_STEPS) return corridor;
      const tip = corridor.at(-1)!;
      for (const tile of neighbors(tip)) {
        if (!available(tile, tip, occupied)) continue;
        const result = extend([...corridor, tile], new Set([...occupied, index(tile)]));
        if (result) return result;
      }
      return null;
    }
    for (const { root, step } of candidates) {
      const first = add(root, step);
      if (!available(first, root, open)) continue;
      const corridor = extend([first], new Set([...open, index(first)]));
      if (!corridor) continue;

      carve(corridor, () => '2');
      terminals.push(corridor.at(-1)!);
      if (terminals.length >= minimum) break;
    }
  }

  function carve(path: readonly Position[], surface: () => string) {
    for (const tile of path) {
      tiles[tile.y][tile.x] = surface();
      open.add(index(tile));
    }
  }

  function planRoom(tip: Position, direction: Position, planned: ReadonlySet<number>) {
    const center = add(add(tip, direction), direction);
    const room = Array.from({ length: 9 }, (_, i) => ({
      x: center.x + (i % 3) - 1,
      y: center.y + Math.floor(i / 3) - 1,
    }));
    if (!room.every((tile) => inside(tile) && !planned.has(index(tile)))) return null;
    const contacts = room.flatMap(neighbors).filter((tile) => planned.has(index(tile)));
    const [entrance] = contacts;
    return entrance && contacts.length === 1 && same(entrance, tip) ? { center, tiles: room } : null;
  }

  function planBranch(root: Position, step: Position) {
    const first = add(root, step);
    if (!available(first, root, open)) return null;
    const planned = new Set(open);
    const corridor = [first];
    planned.add(index(first));
    let tip = first,
      direction = step;
    const length = MIN_STEPS + pick(MAX_STEPS - MIN_STEPS + 1);
    while (corridor.length < length) {
      const choices = directions.filter((next) => available(add(tip, next), tip, planned));
      if (!choices.length) break;
      const next = choices[pick(choices.length)];
      if (!next) break;
      direction = next;
      tip = add(tip, direction);
      corridor.push(tip);
      planned.add(index(tip));
    }
    if (corridor.length < MIN_STEPS) return null;
    const room = rng() < 0.5 ? planRoom(tip, direction, planned) : null;
    return { corridor, room, terminal: room?.center ?? tip };
  }

  function carveRandomPaths() {
    for (
      let attempt = 0;
      attempt < target * ATTEMPTS_PER_BRANCH && terminals.length < target && candidates.length;
      attempt++
    ) {
      const [candidate] = candidates.splice(pick(candidates.length), 1);
      if (!candidate) break;
      const branch = planBranch(candidate.root, candidate.step);
      if (!branch) continue;
      // Room surfaces consume their random draws before the connecting path.
      if (branch.room) carve(branch.room.tiles, () => (rng() < 0.25 ? '1' : '0'));
      carve(branch.corridor, () => (rng() < 0.25 ? '3' : '2'));
      terminals.push(branch.terminal);
    }
  }
}
