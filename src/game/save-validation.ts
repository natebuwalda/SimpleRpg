import {
  ENCOUNTER_IDS,
  RARITY_ENCOUNTER_IDS,
  type Checkpoint,
  type EncounterPlacement,
  type Position,
  type WorldDefinition,
} from './types';
import { BossRoomAccess, readBossRoom } from './boss-room';
import { TUTORIAL_BOSS_ID } from './bosses';
import { isBiomeId } from './biomes';
import { readMonsterTraits } from './monster-rarity';
import { isValidRarityRoster } from './waves';
import { isMonsterId } from './monsters';
import { isReachableLayout, isWalkable } from './terrain';
import { getLivingEncounterAt } from './world';

export function decodeRecord(raw: string | null): Record<string, unknown> | null {
  try {
    const value: unknown = JSON.parse(raw ?? 'null');
    return value && typeof value === 'object' && !Array.isArray(value)
      ? (value as Record<string, unknown>)
      : null;
  } catch {
    return null;
  }
}
function validProgress(
  value: Record<string, unknown>,
  allowedIds: readonly string[],
  maxHp: number,
): boolean {
  return (
    typeof value.hp === 'number' &&
    Number.isInteger(value.hp) &&
    value.hp >= 1 &&
    value.hp <= maxHp &&
    Array.isArray(value.completedEncounterIds) &&
    value.completedEncounterIds.every((id) => allowedIds.includes(id)) &&
    new Set(value.completedEncounterIds).size === value.completedEncounterIds.length
  );
}
function parseEncounters(
  entries: WorldDefinition['encounters'],
  spawn: Position,
  allowed: readonly string[],
  sourceWorldVersion: 4 | 5 | 6,
  varied: boolean,
) {
  const ids = new Set<string>(),
    tiles = new Set<string>();
  const encounters: EncounterPlacement[] = [];
  for (const entry of entries) {
    if (
      !entry ||
      !allowed.includes(entry.id) ||
      ids.has(entry.id) ||
      !isMonsterId(entry.species) ||
      !entry.position ||
      typeof entry.position !== 'object'
    )
      return null;
    const { x, y } = entry.position;
    const tile = `${x},${y}`;
    if (tiles.has(tile) || (x === spawn.x && y === spawn.y)) return null;
    tiles.add(tile);
    ids.add(entry.id);
    const traits =
      sourceWorldVersion === 4
        ? { rarity: 'common' as const, affixes: [] }
        : readMonsterTraits(entry.rarity, entry.affixes);
    if (!traits || (!varied && traits.rarity !== 'common')) return null;
    encounters.push({ id: entry.id, species: entry.species, ...traits, position: { x, y } });
  }
  return encounters;
}

function validEncounterCount(count: number, limit: number, varied: boolean, bossOnly: boolean) {
  return bossOnly ? count === 0 : varied ? count >= 2 && count <= limit : count === limit;
}
function validBossBiome(
  bossRoom: NonNullable<WorldDefinition['bossRoom']>,
  tileset: WorldDefinition['tileset'],
  varied: boolean,
) {
  return bossRoom.bossId === TUTORIAL_BOSS_ID ? !varied && tileset === 'forest' : varied;
}
function parseWorld(
  value: unknown,
  sourceWorldVersion: 4 | 5 | 6,
  varied: boolean,
  bossOnly = false,
): WorldDefinition | null {
  if (!value || typeof value !== 'object') return null;
  const world = value as Omit<WorldDefinition, 'version'> & { version: number };
  const allowed: readonly string[] = varied ? RARITY_ENCOUNTER_IDS : ENCOUNTER_IDS;
  if (
    world.version !== sourceWorldVersion ||
    !isBiomeId(world.tileset) ||
    !Array.isArray(world.tiles) ||
    !world.spawn ||
    typeof world.spawn !== 'object' ||
    !Array.isArray(world.encounters)
  )
    return null;
  if (!validEncounterCount(world.encounters.length, allowed.length, varied, bossOnly)) return null;
  const spawn = { x: world.spawn.x, y: world.spawn.y };
  const encounters = parseEncounters(world.encounters, spawn, allowed, sourceWorldVersion, varied);
  if (!encounters) return null;
  let bossRoom: WorldDefinition['bossRoom'];
  if (world.bossRoom !== undefined) {
    if (sourceWorldVersion !== 6) return null;
    bossRoom = readBossRoom(world.bossRoom) ?? undefined;
    if (!bossRoom || !validBossBiome(bossRoom, world.tileset, varied)) return null;
  }
  const normalized: WorldDefinition = {
    version: 6,
    tileset: world.tileset,
    width: world.width,
    height: world.height,
    spawn,
    tiles: [...world.tiles],
    encounters,
    ...(bossRoom ? { bossRoom } : {}),
  };
  return isReachableLayout(
    normalized,
    encounters.map((entry) => entry.position),
  )
    ? normalized
    : null;
}

export function parseInitialWorld(value: unknown, sourceWorldVersion: 4 | 5 | 6): WorldDefinition | null {
  const world = parseWorld(value, sourceWorldVersion, false);
  return world?.tileset === 'forest' && isValidRarityRoster(world.encounters, 1) ? world : null;
}

type PlacedProgress = Pick<Checkpoint, 'world' | 'position' | 'hp' | 'completedEncounterIds'>;

export function parsePlacedProgress(
  v: Record<string, unknown>,
  maxHp: number,
  sourceWorldVersion: 4 | 5 | 6,
  varied: boolean,
  bossOnly = false,
): PlacedProgress | null {
  const world = parseWorld(v.world, sourceWorldVersion, varied, bossOnly);
  if (!world) return null;
  const ids = world.encounters.map((entry) => entry.id);
  if (world.bossRoom) ids.push('boss');
  if (!validProgress(v, ids, maxHp) || !v.position || typeof v.position !== 'object') return null;
  const { x, y } = v.position as Position;
  const position = { x, y };
  if (!isWalkable(world, position)) return null;
  const progress: PlacedProgress = {
    world,
    position,
    hp: v.hp as number,
    completedEncounterIds: [...(v.completedEncounterIds as Checkpoint['completedEncounterIds'])],
  };
  const defeat = progress.completedEncounterIds.indexOf('boss');
  if (
    defeat !== -1 &&
    (defeat !== world.encounters.length || defeat !== progress.completedEncounterIds.length - 1)
  )
    return null;
  const roomAccess = new BossRoomAccess(progress);
  return !roomAccess.canEnter(position) ||
    getLivingEncounterAt(progress, position) ||
    roomAccess.livingBossAt(position)
    ? null
    : progress;
}
