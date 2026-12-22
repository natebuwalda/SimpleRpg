import type { WorldDefinition } from '../src/game/types';

export function sidePathWorld(withRoom = false): WorldDefinition {
  return {
    version: 6,
    tileset: 'forest',
    width: 20,
    height: 20,
    spawn: { x: 4, y: 7 },
    tiles: Array.from({ length: 20 }, (_, y) =>
      Array.from({ length: 20 }, (_, x) => {
        if (withRoom && y >= 14 && y <= 16 && x >= 9 && x <= 11) return '0';
        if (x === 10 && y >= 8 && y <= 13) return '2';
        if (y === 7 && x >= 3 && x <= 16) return '2';
        if (y >= 6 && y <= 8 && ((x >= 3 && x <= 6) || (x >= 14 && x <= 16))) return '0';
        return '4';
      }).join(''),
    ),
    encounters: [
      { id: 'slime-1', rarity: 'common' as const, affixes: [], species: 'slime', position: { x: 4, y: 6 } },
      { id: 'slime-2', rarity: 'common' as const, affixes: [], species: 'slime', position: { x: 5, y: 6 } },
      {
        id: 'slime-3',
        rarity: 'common' as const,
        affixes: [],
        species: 'slime',
        position: withRoom ? { x: 10, y: 15 } : { x: 15, y: 7 },
      },
    ],
  };
}
