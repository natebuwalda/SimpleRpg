import {ENCOUNTER_IDS,type Checkpoint,type WorldGeometry,type EncounterPlacement,type Position} from './types';
import {isMonsterId} from './monsters';
import {getLandmarks,getLivingEncounterAt,isWalkable} from './world';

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
export function validGeometry(value: unknown): value is WorldGeometry {
  if (!value || typeof value !== 'object') return false;
  const v = value as WorldGeometry;
  return ['woodland', 'legacy-expanded'].includes(v.layout)
    && Number.isInteger(v.width) && Number.isInteger(v.height) && v.width >= 20 && v.width <= 40 && v.height >= 20 && v.height <= 40
    && (v.layout !== 'legacy-expanded' || (v.width === 20 && v.height === 20));
}
export type PlacedProgress=Pick<Checkpoint,'world'|'position'|'hp'|'completedEncounterIds'>;
export function parsePlacements(world: WorldGeometry, value: unknown, legacy: boolean): EncounterPlacement[] | null {
  if (!Array.isArray(value) || value.length !== ENCOUNTER_IDS.length) return null;
  const spawn = getLandmarks(world).spawn;
  const ids = new Set<string>(), tiles = new Set<string>();
  const encounters: EncounterPlacement[] = [];
  for (const placement of value) {
    if (!placement || !ENCOUNTER_IDS.includes(placement.id) || ids.has(placement.id) || !placement.position || typeof placement.position !== 'object' || !isWalkable(world, placement.position)) return null;
    const species = legacy ? 'slime' : placement.species;
    if (!isMonsterId(species)) return null;
    const p = placement.position, key = `${p.x},${p.y}`;
    if (tiles.has(key) || (p.x === spawn.x && p.y === spawn.y)) return null;
    ids.add(placement.id); tiles.add(key); encounters.push({ id: placement.id, species, position: { x: p.x, y: p.y } });
  }
  return encounters;
}
export function parsePlacedProgress(v: Record<string, unknown>, maxHp: number, legacy: boolean): PlacedProgress | null {
  if (!validProgress(v, ENCOUNTER_IDS, maxHp) || !validGeometry(v.world) || !v.position || typeof v.position !== 'object') return null;
  const world = v.world as WorldGeometry & { version?: unknown; slimes?: unknown; encounters?: unknown };
  const encounters = world.version === (legacy ? 2 : 3)
    ? parsePlacements(world, legacy ? world.slimes : world.encounters, legacy) : null;
  if (!encounters) return null;
  const position = v.position as Position;
  if (!isWalkable(world, position)) return null;
  const progress: PlacedProgress = { world: { version: 3, layout: world.layout, width: world.width, height: world.height, encounters }, position: { x: position.x, y: position.y }, hp: v.hp as number, completedEncounterIds: [...v.completedEncounterIds as Checkpoint['completedEncounterIds']] };
  return getLivingEncounterAt(progress, position) ? null : progress;
}
