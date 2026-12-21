import { BIOME_IDS, isBiomeId, type BiomeId } from './biomes';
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

type BiomeStep = { tileset: BiomeId; rotation: BiomeRotation | null };

export function previewBiomeStep(
  wave: number,
  rotation: BiomeRotation | null,
  early = false,
): BiomeStep | null {
  const nextWave = wave + 1;
  if (!rotation) {
    if (!early && (nextWave - FIRST_BIOME_WAVE) % WAVES_PER_BIOME !== 0) {
      return { tileset: 'forest', rotation: null };
    }
    return null;
  }
  const next =
    early || nextWave >= rotation.blockStartWave + WAVES_PER_BIOME
      ? { ...rotation, index: (rotation.index + 1) % rotation.order.length, blockStartWave: nextWave }
      : rotation;
  return { tileset: next.order[next.index], rotation: next };
}

export function nextBiome(
  wave: number,
  rotation: BiomeRotation | null,
  rng: RandomSource,
  early = false,
): BiomeStep {
  const step = previewBiomeStep(wave, rotation, early);
  if (step) return step;
  const initial = { order: shuffledOrder(rng), index: 0, blockStartWave: wave + 1 };
  return { tileset: initial.order[0], rotation: initial };
}

export function isBiomeCapstone(wave: number, rotation: BiomeRotation | null): boolean {
  return rotation !== null && wave === rotation.blockStartWave + WAVES_PER_BIOME - 1;
}

export function canAdvanceBiomeEarly(wave: number, rotation: BiomeRotation | null): boolean {
  return wave >= FIRST_BIOME_WAVE && (!rotation || wave === rotation.blockStartWave);
}

export function restartBiomeRotation(rotation: BiomeRotation | null): BiomeRotation | null {
  return rotation && { ...rotation, index: 0, blockStartWave: FIRST_BIOME_WAVE };
}

function isBiomeOrder(order: unknown): order is BiomeId[] {
  return (
    Array.isArray(order) &&
    order.length === BIOME_IDS.length &&
    order.every(isBiomeId) &&
    new Set(order).size === BIOME_IDS.length &&
    order[0] !== 'forest'
  );
}

export function parseBiomeRotation(
  value: unknown,
  wave: number,
  tileset: BiomeId,
): BiomeRotation | null | undefined {
  if (value === null) return tileset === 'forest' ? null : undefined;
  if (!value || typeof value !== 'object') return undefined;
  const { order, index, blockStartWave } = value as Partial<BiomeRotation>;
  if (
    !isBiomeOrder(order) ||
    typeof index !== 'number' ||
    !Number.isInteger(index) ||
    index < 0 ||
    index >= order.length ||
    typeof blockStartWave !== 'number' ||
    !Number.isInteger(blockStartWave) ||
    blockStartWave < FIRST_BIOME_WAVE
  )
    return undefined;
  if (wave === 1) {
    if (tileset !== 'forest' || index !== 0 || blockStartWave !== FIRST_BIOME_WAVE) return undefined;
  } else if (order[index] !== tileset || wave < blockStartWave || wave >= blockStartWave + WAVES_PER_BIOME)
    return undefined;
  return { order: [...order], index, blockStartWave };
}
