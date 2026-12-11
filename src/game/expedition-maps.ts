import type { RandomSource } from './dice';
import type { ExpeditionNode } from './expedition';
import { isReachableLayout } from './terrain';
import { RARITY_ENCOUNTER_IDS, type Position, type WorldDefinition } from './types';
import { selectWaveMonsters } from './waves';

const WIDTH = 20;
const BORDER = '44444444444444444444';
const FERNWOOD = {
  'moss-hollow': {
    spawn: { x: 3, y: 3 },
    positions: [{ x: 4, y: 3 }, { x: 7, y: 5 }, { x: 12, y: 5 }, { x: 6, y: 9 }, { x: 11, y: 12 }, { x: 15, y: 14 }],
    interior: [
      '22220000001100',
      '00020044000000',
      '01022222220000',
      '00020000020000',
      '00020050020000',
      '00420000020010',
      '01022222220000',
      '00020000000000',
      '00022222222000',
      '00000000202000',
      '00044000202000',
      '00000000222220',
      '00500000000100',
      '00000000000000',
    ],
  },
  'briar-crossing': {
    spawn: { x: 3, y: 10 },
    positions: [{ x: 4, y: 10 }, { x: 7, y: 7 }, { x: 12, y: 6 }, { x: 7, y: 12 }, { x: 12, y: 12 }, { x: 15, y: 15 }],
    interior: [
      '00000000000000',
      '00100440010000',
      '00000000022000',
      '00000000020000',
      '00002222222000',
      '00002000020000',
      '00402050520000',
      '22222222222220',
      '00002000020000',
      '00002222222000',
      '00000000002000',
      '00500001002000',
      '00000440002220',
      '00000000000000',
    ],
  },
} satisfies Record<ExpeditionNode['id'], { spawn: Position; positions: Position[]; interior: string[] }>;

export function createEncounterMap(node: ExpeditionNode, rng: RandomSource = Math.random): WorldDefinition {
  const { spawn, positions, interior } = FERNWOOD[node.id];
  const world: WorldDefinition = {
    version: 6, tileset: 'forest', width: WIDTH, height: WIDTH, spawn: { ...spawn },
    tiles: [BORDER, BORDER, BORDER, ...interior.map(row => '444' + row + '444'), BORDER, BORDER, BORDER],
    encounters: selectWaveMonsters(node.effectiveWave, rng).map((monster, index) => ({
      ...monster, id: RARITY_ENCOUNTER_IDS[index], position: { ...positions[index] },
    })),
  };
  if (!isReachableLayout(world, positions)) throw new Error('Invalid Fernwood encounter map');
  return world;
}
