import { readConsumable } from './consumables';
import {
  consumeItem,
  consumableState,
  finishConsumableEncounter,
  type EncounterSettlement,
} from './consumable-effects';
import { discoverMapTrap, type MapFeatureLayout, type MapFeatureProgress } from './map-features';
import type { Shop } from './shops';
import { isReachableLayout } from './terrain';
import type { Checkpoint, Position, WorldDefinition } from './types';
import { trapTierForWave } from './waves';

const record = (value: unknown): Record<string, unknown> | null =>
  value && typeof value === 'object' && !Array.isArray(value) ? (value as Record<string, unknown>) : null;
const pairKey = (point: Position) => `${point.x},${point.y}`;
const seedValue = (value: unknown): value is number =>
  typeof value === 'number' && Number.isInteger(value) && value >= 0 && value <= 0xffffffff;

const point = (value: unknown): Position | null => {
  const tile = record(value);
  if (!tile || typeof tile.x !== 'number' || typeof tile.y !== 'number') return null;
  return { x: tile.x, y: tile.y };
};
function readTrap(
  trap: Record<string, unknown> | null,
  tier: NonNullable<ReturnType<typeof trapTierForWave>>,
  position: Position,
  reserved: Set<string>,
  world: WorldDefinition,
): MapFeatureLayout['trap'] {
  const tile = point(trap?.position);
  if (
    !trap ||
    !tile ||
    trap.tier !== tier ||
    !seedValue(trap.seed) ||
    (trap.kind !== 'chest' && trap.kind !== 'floor')
  )
    return null;
  const coincides = pairKey(tile) === pairKey(position);
  if (trap.kind === 'chest' ? !coincides : coincides || reserved.has(pairKey(tile))) return null;
  if (trap.kind === 'floor' && !/^[23]$/.test(world.tiles[tile.y]?.[tile.x] ?? '')) return null;
  return { kind: trap.kind, position: tile, tier, seed: trap.seed };
}

export function readFeatureLayout(
  rawWorld: unknown,
  world: WorldDefinition,
  wave: number,
  shops: Shop[],
): MapFeatureLayout | undefined | null {
  const raw = record(rawWorld)?.features;
  if (raw === undefined) return undefined;
  const layout = record(raw);
  if (!layout) return null;
  const reserved = new Set(
    [
      world.spawn,
      ...world.encounters.map((enemy) => enemy.position),
      ...shops.map((shop) => shop.position),
    ].map(pairKey),
  );
  const chest = record(layout.chest);
  const position = point(chest?.position);
  if (!position || !seedValue(chest?.seed) || reserved.has(pairKey(position))) return null;
  const result: MapFeatureLayout = { chest: { position, seed: chest.seed }, trap: null };
  const tier = trapTierForWave(wave);
  const trap = record(layout.trap);
  if (tier !== null) {
    result.trap = readTrap(trap, tier, position, reserved, world);
    if (!result.trap) return null;
  } else if (layout.trap !== null) return null;
  return isReachableLayout(world, [position, ...(result.trap ? [result.trap.position] : [])]) ? result : null;
}

function readCheckedPairs(values: unknown[], legacy: boolean): MapFeatureProgress['checkedPairs'] | null {
  const seen = new Set<string>();
  const pairs: MapFeatureProgress['checkedPairs'] = [];
  for (const rawPair of values) {
    const pair = record(rawPair);
    const detection = pair?.[legacy ? 'subterfuge' : 'detection'];
    if (
      !pair ||
      !Number.isSafeInteger(pair.cunning) ||
      Number(pair.cunning) < 1 ||
      !Number.isSafeInteger(detection) ||
      Number(detection) < 0
    )
      return null;
    const key = `${pair.cunning},${detection}`;
    if (seen.has(key)) return null;
    seen.add(key);
    pairs.push({ cunning: Number(pair.cunning), detection: Number(detection) });
  }
  return pairs;
}

export function readFeatureProgress(
  raw: unknown,
  layout: MapFeatureLayout,
  legacy = false,
): MapFeatureProgress | null {
  const p = record(raw);
  if (
    !p ||
    typeof p.chestOpened !== 'boolean' ||
    typeof p.trapSpent !== 'boolean' ||
    typeof p.trapDetected !== 'boolean' ||
    !Array.isArray(p.checkedPairs)
  )
    return null;
  if (!layout.trap && (p.trapSpent || p.trapDetected || p.checkedPairs.length)) return null;
  if (layout.trap?.kind === 'chest' && p.chestOpened && !p.trapSpent) return null;
  if (p.trapDetected && !p.checkedPairs.length) return null;
  const pairs = readCheckedPairs(p.checkedPairs, legacy);
  if (!pairs) return null;
  return {
    chestOpened: p.chestOpened,
    trapSpent: p.trapSpent,
    trapDetected: p.trapDetected,
    checkedPairs: pairs,
  };
}

export function discoverAfterCombat(
  previous: Checkpoint,
  next: Checkpoint,
  settlements: readonly EncounterSettlement[] = [],
): Checkpoint {
  if (
    !next.world.features?.trap ||
    !next.mapFeatures ||
    next.mapFeatures.trapSpent ||
    next.mapFeatures.trapDetected
  )
    return next;
  let items = consumableState(previous);
  let inspected = previous;
  for (const settlement of settlements) {
    for (const id of settlement.used) {
      const item = readConsumable(id)!;
      items = consumeItem(items, item)!;
      inspected = discoverMapTrap({ ...inspected, ...items });
    }
    items = finishConsumableEncounter(items, settlement);
    inspected = discoverMapTrap({ ...inspected, ...items });
  }
  return discoverMapTrap({ ...next, mapFeatures: inspected.mapFeatures });
}
