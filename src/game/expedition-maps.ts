import type { RandomSource } from './dice';
import { EXPEDITION_ROUTES } from './expedition-routes';
import type { ExpeditionNode } from './expedition';
import { isReachableLayout } from './terrain';
import { RARITY_ENCOUNTER_IDS, type Position, type WorldDefinition } from './types';
import { selectWaveMonsters } from './waves';

const WIDTH = 20;
const BORDER = '44444444444444444444';
const FERNWOOD = {
  'moss-hollow': {
    spawn: { x: 3, y: 3 },
    positions: [
      { x: 4, y: 3 },
      { x: 7, y: 5 },
      { x: 12, y: 5 },
      { x: 6, y: 9 },
      { x: 11, y: 12 },
      { x: 15, y: 14 },
    ],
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
    positions: [
      { x: 4, y: 10 },
      { x: 7, y: 7 },
      { x: 12, y: 6 },
      { x: 7, y: 12 },
      { x: 12, y: 12 },
      { x: 15, y: 15 },
    ],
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
} satisfies Record<'moss-hollow' | 'briar-crossing', Layout>;

type Layout = { spawn: Position; positions: Position[]; interior: string[] };

const sedgeBank: Layout = {
  spawn: { x: 3, y: 6 },
  positions: [
    { x: 4, y: 6 },
    { x: 7, y: 6 },
    { x: 8, y: 10 },
    { x: 12, y: 11 },
    { x: 14, y: 13 },
    { x: 15, y: 15 },
  ],
  interior: [
    '00050000100000',
    '00055000000000',
    '00050000005000',
    '22222222005000',
    '00000002005000',
    '00500002000000',
    '00500002000100',
    '00522222222200',
    '00020000000200',
    '00020000500200',
    '00020000500200',
    '00022222222200',
    '00000000000000',
    '00000010000000',
  ],
};
const drownedCauseway: Layout = {
  spawn: { x: 6, y: 3 },
  positions: [
    { x: 6, y: 4 },
    { x: 6, y: 7 },
    { x: 10, y: 8 },
    { x: 12, y: 10 },
    { x: 13, y: 13 },
    { x: 15, y: 15 },
  ],
  interior: [
    '00020000500000',
    '00020000500000',
    '00525000500000',
    '00525000000000',
    '00022222000000',
    '05000002005000',
    '05000002005000',
    '00000002222200',
    '00055000000200',
    '00005000000200',
    '00005002222200',
    '00000002000000',
    '00000002220000',
    '00000100000000',
  ],
};
const dustGate: Layout = {
  spawn: { x: 3, y: 11 },
  positions: [
    { x: 4, y: 11 },
    { x: 7, y: 11 },
    { x: 9, y: 8 },
    { x: 11, y: 6 },
    { x: 14, y: 7 },
    { x: 15, y: 14 },
  ],
  interior: [
    '00000050000000',
    '00050050005000',
    '00050000005000',
    '00050000222200',
    '00000000200200',
    '00022222200200',
    '00020050000200',
    '00020050000200',
    '22222250000200',
    '00000000000200',
    '00000500000200',
    '00000500000220',
    '00000500000000',
    '00000000000000',
  ],
};
const redstoneSummit: Layout = {
  spawn: { x: 10, y: 16 },
  positions: [
    { x: 10, y: 15 },
    { x: 10, y: 13 },
    { x: 6, y: 11 },
    { x: 6, y: 8 },
    { x: 9, y: 7 },
    { x: 14, y: 5 },
  ],
  interior: [
    '00000000000000',
    '00005000000000',
    '00222222222200',
    '00200050000000',
    '00222220000000',
    '00020000000500',
    '00020000500500',
    '00020000500000',
    '00022222000000',
    '00000002000000',
    '00005002005000',
    '00005002005000',
    '00000002000000',
    '00000002000000',
  ],
};

function mirror(layout: Layout, across: 'x' | 'y'): Layout {
  const reflect = (position: Position): Position => ({ ...position, [across]: WIDTH - 1 - position[across] });
  const interior =
    across === 'x'
      ? layout.interior.map((row) => [...row].reverse().join(''))
      : [...layout.interior].reverse();
  return { spawn: reflect(layout.spawn), positions: layout.positions.map(reflect), interior };
}

const layouts = {
  ...FERNWOOD,
  'sedge-bank': sedgeBank,
  'reed-maze': mirror(drownedCauseway, 'x'),
  'drowned-causeway': drownedCauseway,
  'dust-gate': dustGate,
  'shale-gully': mirror(dustGate, 'y'),
  'sunscar-ridge': mirror(redstoneSummit, 'x'),
  'redstone-summit': redstoneSummit,
} satisfies Record<ExpeditionNode['id'], Layout>;

const siteBiomes = new Map(
  Object.values(EXPEDITION_ROUTES).flatMap((route) =>
    route.nodes.map((site) => [site.id, route.biome] as const),
  ),
);

export function createEncounterMap(node: ExpeditionNode, rng: RandomSource = Math.random): WorldDefinition {
  const { spawn, positions, interior } = layouts[node.id];
  const world: WorldDefinition = {
    version: 6,
    tileset: siteBiomes.get(node.id)!,
    width: WIDTH,
    height: WIDTH,
    spawn: { ...spawn },
    tiles: [BORDER, BORDER, BORDER, ...interior.map((row) => '444' + row + '444'), BORDER, BORDER, BORDER],
    encounters: selectWaveMonsters(node.effectiveWave, rng).map((monster, index) => ({
      ...monster,
      id: RARITY_ENCOUNTER_IDS[index],
      position: { ...positions[index] },
    })),
  };
  if (!isReachableLayout(world, positions)) throw new Error('Invalid expedition encounter map');
  return world;
}
