import type { Position, WorldGeometry } from '../src/game/types';

export function interiorTrail(world: WorldGeometry): Position[] | null {
  const inset = (size: number) => 3 + Math.floor((size - 6) / 3);
  const left = inset(world.width),
    top = inset(world.height);
  const inside = ({ x, y }: Position) =>
    x >= left && x < world.width - left && y >= top && y < world.height - top;
  const neighbors = ({ x, y }: Position) =>
    [
      { x: x + 1, y },
      { x: x - 1, y },
      { x, y: y + 1 },
      { x, y: y - 1 },
    ].filter((tile) => /^[23]$/.test(world.tiles[tile.y]?.[tile.x] ?? ''));
  const key = ({ x, y }: Position) => `${x},${y}`;
  for (let y = top; y < world.height - top; y++)
    for (let x = left; x < world.width - left; x++) {
      if (!/^[23]$/.test(world.tiles[y][x])) continue;
      const start = { x, y };
      for (const entrance of neighbors(start).filter((tile) => !inside(tile))) {
        const queue = [[entrance, start]];
        const seen = new Set(queue[0].map(key));
        for (const path of queue) {
          for (const tile of neighbors(path.at(-1)!)) {
            const id = key(tile);
            if (seen.has(id)) continue;
            if (!inside(tile)) {
              if (path.length > 2) return [...path, tile];
            } else {
              seen.add(id);
              queue.push([...path, tile]);
            }
          }
        }
      }
    }
  return null;
}
