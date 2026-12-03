import type { MonsterId } from '../src/game/monsters';
import { deriveStats } from '../src/game/character';
import { createBattle } from '../src/game/battle';
import type { Checkpoint, WorldDefinition } from '../src/game/types';
import { monsterStats } from '../src/game/waves';
import { createCheckpoint } from '../src/game/world';

export function fixtureGeometry(width = 20, height = 20) {
  const tiles = Array.from({ length: height }, (_, y) => Array.from({ length: width }, (_, x) =>
    x < 3 || y < 3 || x >= width - 3 || y >= height - 3 || (x === 6 && y === 5) ? '4' : '0',
  ).join(''));
  return { version: 5 as const, tileset: 'forest' as const, width, height, spawn: { x: 3, y: 3 }, tiles };
}

export function makeWorld(width = 20, height = 20): WorldDefinition {
  return { ...fixtureGeometry(width,height), encounters: [
    { id: 'slime-1', rarity: 'common' as const, affixes: [], species: 'slime', position: { x: width - 5, y: height - 5 } },
    { id: 'slime-2', rarity: 'common' as const, affixes: [], species: 'slime', position: { x: 8, y: 8 } },
    { id: 'slime-3', rarity: 'common' as const, affixes: [], species: 'slime', position: { x: 10, y: 10 } },
  ] };
}

export function worldWithSpecies(world: WorldDefinition, species: readonly [MonsterId, MonsterId, MonsterId]): WorldDefinition {
  return { ...world, encounters: world.encounters.map((encounter, i) => ({ ...encounter, species: species[i] })) };
}

export function makeCheckpoint(world = makeWorld()): Checkpoint {
  const checkpoint = createCheckpoint(world, undefined, () => 0);
  return { ...checkpoint, waveRules: 'bestiary', equipment: { weapon: null, armor: null }, hp: deriveStats(checkpoint.character).maxHp };
}

export function createSlimeBattle(heroHp: number, character: Checkpoint['character'], wave = 1,
  rng?: Parameters<typeof createBattle>[3], currentResources?: number) {
  return createBattle(heroHp, character, { species: 'slime', stats: monsterStats('slime', wave, 'legacy-slime') }, rng, currentResources);
}
