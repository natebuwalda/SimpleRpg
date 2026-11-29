import { BIOME_IDS, type BiomeId } from './biomes';
import type { RandomSource } from './dice';

export type BiomeRotation = { order: BiomeId[]; index: number; blockStartWave: number };
const FIRST_BIOME_WAVE = 2;
const WAVES_PER_BIOME = 3;

function shuffledOrder(rng: RandomSource): BiomeId[] {
  const order: BiomeId[] = [...BIOME_IDS];
  for (let index = order.length - 1; index > 0; index--) {
    const pick = Math.floor(rng() * (index + 1));
    [order[index], order[pick]] = [order[pick], order[index]];
  }
  if (order[0] === 'forest') {
    const pick = 1 + Math.floor(rng() * (order.length - 1));
    [order[0], order[pick]] = [order[pick], order[0]];
  }
  return order;
}

export function nextBiome(
  wave: number, rotation: BiomeRotation | null, rng: RandomSource, early = false,
): { tileset: BiomeId; rotation: BiomeRotation | null } {
  const nextWave = wave + 1;
  if (!rotation) {
    if (!early && (nextWave - FIRST_BIOME_WAVE) % WAVES_PER_BIOME !== 0) {
      return { tileset: 'forest', rotation: null };
    }
    const initial = { order: shuffledOrder(rng), index: 0, blockStartWave: nextWave };
    return { tileset: initial.order[0], rotation: initial };
  }
  const next = early || nextWave >= rotation.blockStartWave + WAVES_PER_BIOME
    ? { ...rotation, index: (rotation.index + 1) % rotation.order.length, blockStartWave: nextWave }
    : rotation;
  return { tileset: next.order[next.index], rotation: next };
}

export function restartBiomeRotation(rotation: BiomeRotation | null): BiomeRotation | null {
  return rotation && { ...rotation, index: 0, blockStartWave: FIRST_BIOME_WAVE };
}
