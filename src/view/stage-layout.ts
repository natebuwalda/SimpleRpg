import type { Position } from '../game/types';
import { TILE_SIZE, VIEWPORT_TILES } from '../game/viewport';

// The renderer keeps twice the logical pixel density without changing tile coordinates.
export const RENDER_SCALE = 2;
const worldSize = TILE_SIZE * VIEWPORT_TILES;
export const WORLD_STAGE = { width: worldSize, height: worldSize } as const;
export const BATTLE_STAGE = { width: 192, height: 112 } as const;
export const BATTLE_GROUND = { hero: { x: 52, y: 94 }, enemy: { x: 132, y: 93 } } as const;

export function battleSpriteOrigin(side: 'hero' | 'enemy', width: number, visibleBottom: number): Position {
  const ground = BATTLE_GROUND[side];
  return { x: ground.x - width / 2, y: ground.y - visibleBottom };
}
