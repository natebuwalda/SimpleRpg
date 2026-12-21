import type { Shop, ShopKind } from './shops';
import type { Position } from './types';

export function canReachShop(position: Position, shop: Pick<Shop, 'position'>): boolean {
  return Math.abs(position.x - shop.position.x) + Math.abs(position.y - shop.position.y) <= 1;
}

export function placeShops(
  spawn: Position,
  startingRoom: readonly Position[],
  junctions: readonly Position[],
  terminals: readonly Position[],
  kinds: readonly ShopKind[],
): Partial<Record<ShopKind, Position>> | null {
  const placements: Partial<Record<ShopKind, Position>> = {};
  const taken = [spawn];
  const locations = { general: startingRoom, traveling: junctions, 'black-market': terminals };
  for (const kind of kinds) {
    const position = locations[kind].find(
      (tile) => !taken.some((other) => other.x === tile.x && other.y === tile.y),
    );
    if (!position) return null;
    placements[kind] = position;
    taken.push(position);
  }
  return placements;
}
