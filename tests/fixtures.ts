import { createBattle } from '../src/game/battle';
import type { Checkpoint, WorldDefinition } from '../src/game/types';
import { monsterStats } from '../src/game/waves';
import { createCheckpoint } from '../src/game/world';

export function makeWorld(width = 20, height = 20): WorldDefinition {
  return { version: 3, layout: 'woodland', width, height, encounters: [
    { id: 'slime-1', species: 'slime', position: { x: width - 5, y: height - 5 } },
    { id: 'slime-2', species: 'slime', position: { x: 8, y: 8 } },
    { id: 'slime-3', species: 'slime', position: { x: 10, y: 10 } },
  ] };
}

export function makeCheckpoint(world = makeWorld()): Checkpoint {
  return createCheckpoint(world);
}

export function createSlimeBattle(heroHp: number, character: Checkpoint['character'], wave = 1,
  rng?: Parameters<typeof createBattle>[3], currentResources?: number, loadout?: Parameters<typeof createBattle>[5]) {
  return createBattle(heroHp, character, { species: 'slime', stats: monsterStats('slime', wave, 'legacy-slime') }, rng, currentResources, loadout);
}

export function toLegacyCheckpoint(checkpoint: Checkpoint, version: number) {
  const { wave, waveRules: _rules, initialEncounters, world, ...fields } = checkpoint;
  const { encounters, version: _version, ...geometry } = world;
  const placements = (entries: typeof encounters) => entries.map(({ id, position }) => ({ id, position }));
  return {
    ...fields, version, slimeLevel: wave, initialSlimes: placements(initialEncounters),
    world: { ...geometry, version: 2, slimes: placements(encounters) },
  };
}
