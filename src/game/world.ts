import { ENCOUNTER_IDS, type Checkpoint, type Direction, type Position, type WorldDefinition, type WorldGeometry, type EncounterPlacement } from './types';

import { createStarterCharacter, deriveStats, type Character } from './character';
import { startingResources } from './combat-actions';
import { createEquipment, tierForWave } from './equipment';
import { generateTerrain } from './forest';
import { nextBiome, restartBiomeRotation } from './biome-rotation';
import type { BiomeId } from './biomes';
import { isWalkable, isReachableLayout, STEP_OFFSETS } from './terrain';
export { isWalkable } from './terrain';
import { createProgression, effectiveCharacter } from './progression';
import { FIRST_WAVE, MAX_WAVE, selectWaveMonsters } from './waves';
import type { MonsterId } from './monsters';
export function generateWorld(random: () => number = Math.random): WorldDefinition {
  return worldForWave(FIRST_WAVE, 'forest', random);
}

function worldForWave(wave: number, tileset: BiomeId, rng: () => number, previous?: WorldGeometry): WorldDefinition {
  const geometry = generateTerrain(tileset, rng, previous);
  const encounters = placeMonsters(geometry, selectWaveMonsters(wave, rng), [], [], rng);
  if (!isReachableLayout(geometry, encounters.map(encounter => encounter.position))) throw new Error('Invalid generated terrain');
  return { ...geometry, version: 4, encounters };
}
export function move(world: WorldGeometry, position: Position, direction: Direction): Position {
  const offset = STEP_OFFSETS[direction];
  const next = { x: position.x + offset.x, y: position.y + offset.y };
  return isWalkable(world, next) ? next : position;
}
export function createCheckpoint(world: WorldDefinition, chosen: Character = createStarterCharacter()): Checkpoint {
  const character = {name:chosen.name,classId:chosen.classId,attributes:{...chosen.attributes},skills:{...chosen.skills}};
  const stats = deriveStats(character);
  return {
    version: 16, biomeRotation: null, equipment: createEquipment(), character, world, position: { ...world.spawn }, wave: FIRST_WAVE, waveRules: 'bestiary',
    hp: stats.maxHp, completedEncounterIds: [],
    ...(character.classId === 'cleric' ? { currentResources: startingResources(stats.resourceCapacity) } : {}),
    ...(character.classId === 'rogue' ? { currentResources: 0 } : {}),
    progression: createProgression(), initialWorld: structuredClone(world),
  };
}

export function restartCheckpoint(checkpoint: Checkpoint): Checkpoint {
  const stats = deriveStats(effectiveCharacter(checkpoint.character, checkpoint.progression));
  return {
    ...checkpoint, world: structuredClone(checkpoint.initialWorld), biomeRotation: restartBiomeRotation(checkpoint.biomeRotation),
    position: { ...checkpoint.initialWorld.spawn }, completedEncounterIds: [], wave: FIRST_WAVE, waveRules: 'bestiary',
    hp: stats.maxHp,
    ...(checkpoint.character.classId === 'cleric' ? { currentResources: startingResources(stats.resourceCapacity) } : {}),
    ...(checkpoint.character.classId === 'rogue' ? { currentResources: 0 } : {}),
  };
}

export function canFindMoreMonsters(checkpoint: Checkpoint): boolean {
  return checkpoint.wave < MAX_WAVE && getRemainingMonsterCount(checkpoint) === 0;
}

export function findMoreMonsters(checkpoint: Checkpoint, random = Math.random, early = false): Checkpoint {
  if (!canFindMoreMonsters(checkpoint)) return checkpoint;
  const wave = checkpoint.wave + 1;
  const { tileset, rotation: biomeRotation } = nextBiome(checkpoint.wave, checkpoint.biomeRotation, random, early);
  const world = worldForWave(wave, tileset, random, checkpoint.world);
  const unlockedTier = tierForWave(wave);
  const equipment = unlockedTier > checkpoint.equipment.unlockedTier ? { ...checkpoint.equipment, unlockedTier } : checkpoint.equipment;
  return { ...checkpoint, world, biomeRotation, position: { ...world.spawn }, completedEncounterIds: [], wave, waveRules: 'bestiary', equipment };
}

export function placeMonsters(world: WorldGeometry, species: readonly [MonsterId, MonsterId, MonsterId], preserved: EncounterPlacement[] = [], excluded: Position[] = [], random: () => number = Math.random): EncounterPlacement[] {
  const key = (p: Position) => `${p.x},${p.y}`;
  const occupied = new Set([world.spawn, ...excluded, ...preserved.map(s => s.position)].map(key));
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
