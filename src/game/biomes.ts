export const BIOME_IDS = [
  'forest',
  'swamp',
  'grass',
  'desert',
  'badlands',
  'cave',
  'dungeon',
  'crypt',
] as const;
export type BiomeId = (typeof BIOME_IDS)[number];

export function isBiomeId(value: unknown): value is BiomeId {
  return typeof value === 'string' && BIOME_IDS.some((id) => id === value);
}
