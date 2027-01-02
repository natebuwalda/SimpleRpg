import { Character } from '../src/game/character';
import { emptyVault, possessions } from '../src/game/vault';
import {
  createSharedCharacter,
  projectAdventure,
  withAdventure,
  type AdventureStatus,
  type CharacterId,
  type RosterSave,
} from '../src/game/roster';
import type { MonsterId } from '../src/game/monsters';
import type { RandomSource } from '../src/game/dice';
import { createBattle } from '../src/game/battle';
import type { Checkpoint, WorldDefinition } from '../src/game/types';
import { Wave } from '../src/game/waves';
import { createCheckpoint } from '../src/game/world';

export function fixtureGeometry(width = 20, height = 20) {
  const tiles = Array.from({ length: height }, (_, y) =>
    Array.from({ length: width }, (_, x) =>
      x < 3 || y < 3 || x >= width - 3 || y >= height - 3 || (x === 6 && y === 5) ? '4' : '0',
    ).join(''),
  );
  return { version: 6 as const, tileset: 'forest' as const, width, height, spawn: { x: 3, y: 3 }, tiles };
}

export function makeWorld(width = 20, height = 20): WorldDefinition {
  return {
    ...fixtureGeometry(width, height),
    encounters: [
      {
        id: 'slime-1',
        rarity: 'common' as const,
        affixes: [],
        species: 'slime',
        position: { x: width - 5, y: height - 5 },
      },
      { id: 'slime-2', rarity: 'common' as const, affixes: [], species: 'slime', position: { x: 8, y: 8 } },
      { id: 'slime-3', rarity: 'common' as const, affixes: [], species: 'slime', position: { x: 10, y: 10 } },
    ],
  };
}

export function worldWithSpecies(
  world: WorldDefinition,
  species: readonly [MonsterId, MonsterId, MonsterId],
): WorldDefinition {
  return {
    ...world,
    encounters: world.encounters.map((encounter, i) => ({ ...encounter, species: species[i] })),
  };
}

export function makeCheckpoint(world = makeWorld()): Checkpoint {
  const checkpoint = createCheckpoint(world, undefined, () => 0);
  return {
    ...checkpoint,
    waveRules: 'bestiary',
    equipment: { weapon: null, armor: null },
    hp: new Character(checkpoint.character).stats.maxHp,
  };
}

export function createSlimeBattle(
  heroHp: number,
  character: Checkpoint['character'],
  wave = 1,
  rng?: RandomSource,
  currentResources?: number,
) {
  return createBattle({
    heroHp,
    baseCharacter: character,
    enemy: { species: 'slime', stats: new Wave(wave).monsterStats('slime', 'legacy-slime') },
    rng,
    currentResources,
  });
}

export function characterId(index: number): CharacterId {
  return `00000000-0000-4000-8000-${String(index).padStart(12, '0')}`;
}

export function currentRosterFixture(input: {
  version?: number;
  slots: Array<{
    id: CharacterId;
    revision: number;
    status: AdventureStatus;
    checkpoint: Checkpoint;
    needsSkillRespec?: true;
  }>;
}): RosterSave {
  return {
    version: 30,
    vault: input.slots.length
      ? possessions({
          ...createSharedCharacter(input.slots[0]!.checkpoint.character),
          ...input.slots[0]!.checkpoint,
        })
      : emptyVault(),
    slots: input.slots.map(({ id, revision, status, checkpoint, needsSkillRespec }) =>
      withAdventure(
        {
          id,
          revision,
          adventure: null,
          expedition: null,
          expeditionOffers: {},
          shared: createSharedCharacter(checkpoint.character),
          ...(needsSkillRespec ? { needsSkillRespec } : {}),
        },
        checkpoint,
        status,
      ),
    ),
  };
}

export function adventureSnapshot(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(adventureSnapshot);
  if (!value || typeof value !== 'object') return value;
  if ('shared' in value && 'adventure' in value) {
    const slot = value as unknown as import('../src/game/roster').RosterSlot;
    return { ...slot, status: slot.adventure?.status, checkpoint: projectAdventure(slot) };
  }
  return Object.fromEntries(Object.entries(value).map(([key, entry]) => [key, adventureSnapshot(entry)]));
}
