import { ENCOUNTER_IDS, type Checkpoint, type Direction, type Position, type WorldDefinition, type WorldGeometry, type EncounterPlacement } from './types';

import { createStarterCharacter, deriveStats, type Character } from './character';
import { startingResources } from './combat-actions';
import { createEquipment, tierForWave } from './equipment';
import { SIGHT_BUFFER } from './viewport';
import { createProgression, effectiveCharacter } from './progression';
import { FIRST_WAVE, MAX_WAVE, selectWaveMonsters } from './waves';
import type { MonsterId } from './monsters';
export const FOREST_BORDER = SIGHT_BUFFER;
export function generateWorld(random: () => number = Math.random): WorldDefinition {
  const geometry: WorldGeometry = { layout: 'woodland', width: 20 + Math.floor(random() * 21), height: 20 + Math.floor(random() * 21) };
  return { ...geometry, version: 3, encounters: placeMonsters(geometry, selectWaveMonsters(FIRST_WAVE), [], [], random) };
}
export function getLandmarks(world: WorldGeometry): { spawn: Position; obstacle: Position; encounter: Position } {
  return world.layout === 'legacy-expanded'
    ? { spawn: { x: 4, y: 4 }, obstacle: { x: 6, y: 5 }, encounter: { x: 8, y: 6 } }
    : { spawn: { x: 3, y: 3 }, obstacle: { x: 6, y: 5 }, encounter: { x: world.width - 5, y: world.height - 5 } };
}
export function isWalkable(world: WorldGeometry, { x, y }: Position): boolean {
  const { obstacle } = getLandmarks(world);
  return Number.isInteger(x) && Number.isInteger(y) && x >= FOREST_BORDER && y >= FOREST_BORDER && x < world.width - FOREST_BORDER && y < world.height - FOREST_BORDER && !(x === obstacle.x && y === obstacle.y);
}
export function move(world: WorldGeometry, position: Position, direction: Direction): Position {
  const offsets: Record<Direction, Position> = { up: { x: 0, y: -1 }, down: { x: 0, y: 1 }, left: { x: -1, y: 0 }, right: { x: 1, y: 0 } };
  const offset = offsets[direction];
  const next = { x: position.x + offset.x, y: position.y + offset.y };
  return isWalkable(world, next) ? next : position;
}
export function createCheckpoint(world: WorldDefinition, chosen: Character = createStarterCharacter()): Checkpoint {
  const character = {name:chosen.name,classId:chosen.classId,attributes:{...chosen.attributes},skills:{...chosen.skills}};
  const stats = deriveStats(character);
  return {
    version: 14, equipment: createEquipment(), character, world, position: getLandmarks(world).spawn, wave: FIRST_WAVE, waveRules: 'bestiary',
    hp: stats.maxHp, completedEncounterIds: [],
    ...(character.classId === 'cleric' ? { currentResources: startingResources(stats.resourceCapacity) } : {}),
    ...(character.classId === 'rogue' ? { currentResources: 0 } : {}),
    progression: createProgression(), initialEncounters: structuredClone(world.encounters),
  };
}

export function restartCheckpoint(checkpoint: Checkpoint): Checkpoint {
  const stats = deriveStats(effectiveCharacter(checkpoint.character, checkpoint.progression));
  return {
    ...checkpoint, world: { ...checkpoint.world, encounters: structuredClone(checkpoint.initialEncounters) },
    position: getLandmarks(checkpoint.world).spawn, completedEncounterIds: [], wave: FIRST_WAVE, waveRules: 'bestiary',
    hp: stats.maxHp,
    ...(checkpoint.character.classId === 'cleric' ? { currentResources: startingResources(stats.resourceCapacity) } : {}),
    ...(checkpoint.character.classId === 'rogue' ? { currentResources: 0 } : {}),
  };
}

export function canFindMoreMonsters(checkpoint: Checkpoint): boolean {
  return checkpoint.wave < MAX_WAVE && getRemainingMonsterCount(checkpoint) === 0;
}

export function findMoreMonsters(checkpoint: Checkpoint, random = Math.random): Checkpoint {
  if (!canFindMoreMonsters(checkpoint)) return checkpoint;
  const wave = checkpoint.wave + 1;
  const encounters = placeMonsters(checkpoint.world, selectWaveMonsters(wave, random), [], [checkpoint.position], random);
  const unlockedTier = tierForWave(wave);
  const equipment = unlockedTier > checkpoint.equipment.unlockedTier ? { ...checkpoint.equipment, unlockedTier } : checkpoint.equipment;
  return { ...checkpoint, world: { ...checkpoint.world, encounters }, completedEncounterIds: [], wave, waveRules: 'bestiary', equipment };
}

export function placeMonsters(world: WorldGeometry, species: readonly [MonsterId, MonsterId, MonsterId], preserved: EncounterPlacement[] = [], excluded: Position[] = [], random: () => number = Math.random): EncounterPlacement[] {
  const key = (p: Position) => `${p.x},${p.y}`;
  const occupied = new Set([getLandmarks(world).spawn, ...excluded, ...preserved.map(s => s.position)].map(key));
  const candidates: Position[] = [];
  for (let y = 0; y < world.height; y++) for (let x = 0; x < world.width; x++) {
    const position = { x, y };
    if (isWalkable(world, position) && !occupied.has(key(position))) candidates.push(position);
  }
  const missing = ENCOUNTER_IDS.filter(id => !preserved.some(encounter => encounter.id === id));
  if (candidates.length < missing.length) throw new RangeError('Not enough traversable tiles for three monsters.');
  const added = missing.map(id => ({ id, species: species[ENCOUNTER_IDS.indexOf(id)], position: candidates.splice(Math.floor(random() * candidates.length), 1)[0] }));
  return [...preserved.map(s => ({ ...s, position: { ...s.position } })), ...added];
}

export function getLivingEncounterAt(checkpoint: Pick<Checkpoint, 'world' | 'completedEncounterIds'>, position: Position): EncounterPlacement | null {
  return checkpoint.world.encounters.find(encounter => encounter.position.x === position.x && encounter.position.y === position.y && !checkpoint.completedEncounterIds.includes(encounter.id)) ?? null;
}
export function getRemainingMonsterCount(checkpoint: Checkpoint): number {
  return checkpoint.world.encounters.filter(encounter => !checkpoint.completedEncounterIds.includes(encounter.id)).length;
}
