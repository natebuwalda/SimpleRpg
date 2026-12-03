import { ENCOUNTER_IDS, RARITY_ENCOUNTER_IDS, type Checkpoint, type EncounterPlacement, type Position, type WorldDefinition } from './types';
import { isBiomeId } from './biomes';
import { readMonsterTraits } from './monster-rarity';
import { isValidRarityRoster } from './waves';
import { isMonsterId } from './monsters';
import { isReachableLayout, isWalkable } from './terrain';
import { getLivingEncounterAt } from './world';

export function decodeRecord(raw: string | null): Record<string, unknown> | null {
  try {
    const value: unknown = JSON.parse(raw ?? 'null');
    return value && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : null;
  } catch { return null; }
}
export function validProgress(value: Record<string, unknown>, allowedIds: readonly string[], maxHp: number): boolean {
  return typeof value.hp === 'number' && Number.isInteger(value.hp) && value.hp >= 1 && value.hp <= maxHp
    && Array.isArray(value.completedEncounterIds) && value.completedEncounterIds.every(id => allowedIds.includes(id))
    && new Set(value.completedEncounterIds).size === value.completedEncounterIds.length;
}
function parseWorld(value: unknown, historical: boolean, varied: boolean): WorldDefinition | null {
  if (!value || typeof value !== 'object') return null;
  const world = value as Omit<WorldDefinition, 'version'> & { version: number };
  const allowed: readonly string[] = varied ? RARITY_ENCOUNTER_IDS : ENCOUNTER_IDS;
  if (world.version !== (historical ? 4 : 5) || !isBiomeId(world.tileset) || !Array.isArray(world.tiles)
    || !world.spawn || typeof world.spawn !== 'object'
    || !Array.isArray(world.encounters) || (varied ? world.encounters.length < 2 || world.encounters.length > allowed.length : world.encounters.length !== allowed.length)) return null;
  const spawn = { x: world.spawn.x, y: world.spawn.y };
  const ids = new Set<string>(), tiles = new Set<string>();
  const encounters: EncounterPlacement[] = [];
  for (const entry of world.encounters) {
    if (!entry || !allowed.includes(entry.id) || ids.has(entry.id) || !isMonsterId(entry.species)
      || !entry.position || typeof entry.position !== 'object') return null;
    const { x, y } = entry.position;
    const tile = `${x},${y}`;
    if (tiles.has(tile) || (x === spawn.x && y === spawn.y)) return null;
    tiles.add(tile);
    ids.add(entry.id);
    const traits = historical ? { rarity: 'common' as const, affixes: [] } : readMonsterTraits(entry.rarity, entry.affixes);
    if (!traits || (!varied && traits.rarity !== 'common')) return null;
    encounters.push({ id: entry.id, species: entry.species, ...traits, position: { x, y } });
  }
  const normalized: WorldDefinition = { version: 5, tileset: world.tileset, width: world.width, height: world.height,
    spawn, tiles: [...world.tiles], encounters };
  return isReachableLayout(normalized, encounters.map(entry => entry.position)) ? normalized : null;
}

export function parseInitialWorld(value: unknown, historical: boolean): WorldDefinition | null {
  const world = parseWorld(value, historical, false);
  return world?.tileset === 'forest' && isValidRarityRoster(world.encounters, 1) ? world : null;
}

type PlacedProgress = Pick<Checkpoint, 'world' | 'position' | 'hp' | 'completedEncounterIds'>;

export function parsePlacedProgress(v: Record<string, unknown>, maxHp: number, historical: boolean, varied: boolean): PlacedProgress | null {
  const world = parseWorld(v.world, historical, varied);
  if (!world || !validProgress(v, world.encounters.map(entry => entry.id), maxHp) || !v.position || typeof v.position !== 'object') return null;
  const { x, y } = v.position as Position;
  const position = { x, y };
  if (!isWalkable(world, position)) return null;
  const progress: PlacedProgress = { world, position, hp: v.hp as number, completedEncounterIds: [...v.completedEncounterIds as Checkpoint['completedEncounterIds']] };
  return getLivingEncounterAt(progress, position) ? null : progress;
}
