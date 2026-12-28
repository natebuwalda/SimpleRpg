import { fitsRoom, separated } from './room-sites';
import { MAX_COMBAT_POOL } from './dice';
import { rollSearch } from './secret-room';
import { baseGearTier } from './gear';
import { Consumables, type EncounterSettlement, type ConsumableState } from './consumable-effects';
import {
  discoverMapTrap,
  type MapFeatureLayout,
  type MapFeatureProgress,
  type TrapTier,
} from './map-features';
import type { Shop } from './shops';
import { isReachableLayout } from './terrain';
import type { Checkpoint, Position, WorldDefinition } from './types';
import { Wave } from './waves';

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
export function withSecretRoom(
  world: WorldDefinition,
  raw: unknown,
  key: 'secretRoom' | 'sanctuary' = 'secretRoom',
): WorldDefinition | null {
  if (raw === undefined) return world;
  const room = record(raw);
  const approach = point(room?.approach),
    entrance = point(room?.entrance),
    center = point(room?.center);
  if (!approach || !entrance || !center || !seedValue(room?.seed)) return null;
  const site = { approach, entrance, center, seed: room.seed };
  if (
    ![approach, entrance, center].every(({ x, y }) => Number.isInteger(x) && Number.isInteger(y)) ||
    !fitsRoom(world, site)
  )
    return null;
  if (key === 'sanctuary' && (!world.secretRoom || !separated(site, world.secretRoom))) return null;
  const reserved = [world.spawn, ...world.encounters.map((e) => e.position)];
  if (world.bossRoom) reserved.push(world.bossRoom.entrance, ...world.bossRoom.footprint);
  return reserved.some((tile) => pairKey(tile) === pairKey(approach)) ? null : { ...world, [key]: site };
}

export function readSecretSearch(
  raw: unknown,
  world: WorldDefinition,
  wave: number,
  key: 'secretRoom' | 'sanctuary' = 'secretRoom',
) {
  if (raw === undefined) return undefined;
  const search = record(raw);
  if (
    !world[key] ||
    !search ||
    typeof search.opened !== 'boolean' ||
    typeof search.dice !== 'number' ||
    !Number.isInteger(search.dice) ||
    search.dice < 1 ||
    search.dice > MAX_COMBAT_POOL
  )
    return null;
  const roll = rollSearch(world[key], search.dice);
  if (
    search.successes !== roll.successes ||
    (search.opened && roll.successes < baseGearTier(wave) + (key === 'sanctuary' ? 1 : 0))
  )
    return null;
  return { ...roll, opened: search.opened };
}
function readTrap(
  trap: Record<string, unknown> | null,
  tier: TrapTier,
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
  const approaches = [world.secretRoom, world.sanctuary].flatMap((room) => (room ? [room.approach] : []));
  if (approaches.some((entry) => shops.some(({ position }) => pairKey(entry) === pairKey(position))))
    return null;
  const raw = record(rawWorld)?.features;
  if (raw === undefined) return undefined;
  const layout = record(raw);
  if (!layout) return null;
  const reserved = new Set(
    [
      world.spawn,
      ...approaches,
      ...world.encounters.map((enemy) => enemy.position),
      ...shops.map((shop) => shop.position),
    ].map(pairKey),
  );
  const chest = record(layout.chest);
  const position = point(chest?.position);
  if (!position || !seedValue(chest?.seed) || reserved.has(pairKey(position))) return null;
  const result: MapFeatureLayout = { chest: { position, seed: chest.seed }, trap: null };
  const tier = new Wave(wave).trapTier;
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
  let items: ConsumableState = previous;
  let inspected = previous;
  for (const settlement of settlements) {
    items = new Consumables(items).replay(settlement, (afterUse) => {
      inspected = discoverMapTrap({ ...inspected, ...afterUse });
    })!;
    inspected = discoverMapTrap({ ...inspected, ...items });
  }
  return discoverMapTrap({ ...next, mapFeatures: inspected.mapFeatures });
}
