export const EXPEDITION_ROUTES = {
  easy: {
    label: 'Easy',
    name: 'Fernwood Trail',
    biome: 'forest',
    biomeLabel: 'Forest',
    kitTier: 2,
    materialTier: 1,
    nodes: [
      { id: 'moss-hollow', name: 'Moss Hollow' },
      { id: 'briar-crossing', name: 'Briar Crossing' },
    ],
  },
  medium: {
    label: 'Medium',
    name: 'Reedwater Reach',
    biome: 'swamp',
    biomeLabel: 'Swamp',
    kitTier: 3,
    materialTier: 2,
    nodes: [
      { id: 'sedge-bank', name: 'Sedge Bank' },
      { id: 'reed-maze', name: 'Reed Maze' },
      { id: 'drowned-causeway', name: 'Drowned Causeway' },
    ],
  },
  hard: {
    label: 'Hard',
    name: 'Redstone Pass',
    biome: 'badlands',
    biomeLabel: 'Badlands',
    kitTier: 4,
    materialTier: 3,
    nodes: [
      { id: 'dust-gate', name: 'Dust Gate' },
      { id: 'shale-gully', name: 'Shale Gully' },
      { id: 'sunscar-ridge', name: 'Sunscar Ridge' },
      { id: 'redstone-summit', name: 'Redstone Summit' },
    ],
  },
} as const;

export type ExpeditionDifficulty = keyof typeof EXPEDITION_ROUTES;
export type ExpeditionSite = (typeof EXPEDITION_ROUTES)[ExpeditionDifficulty]['nodes'][number];
export const EXPEDITION_DIFFICULTIES = ['easy', 'medium', 'hard'] as const;

export function isExpeditionDifficulty(value: unknown): value is ExpeditionDifficulty {
  return typeof value === 'string' && Object.hasOwn(EXPEDITION_ROUTES, value);
}

export function expeditionSites(difficulty: ExpeditionDifficulty, count: number): readonly ExpeditionSite[] {
  const { nodes } = EXPEDITION_ROUTES[difficulty];
  return [...nodes.slice(0, count - 1), nodes[nodes.length - 1]];
}
