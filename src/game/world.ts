import type { RandomSource } from './dice';
import {
  ENCOUNTER_IDS,
  RARITY_ENCOUNTER_IDS,
  type EncounterId,
  type Checkpoint,
  type Direction,
  type Position,
  type WorldDefinition,
  type WorldGeometry,
  type EncounterPlacement,
} from './types';
import { Consumables } from './consumable-effects';
import { starterConsumables } from './consumables';
import { Character, createStarterCharacter, type CharacterData } from './character';
import { startingResources } from './combat-actions';
import { Equipment, equippedCharacter, starterGear } from './gear';
import { BossRoomAccess, type BossRoom } from './boss-room';
import { BOSS_IDS_BY_BIOME, TUTORIAL_BOSS_ID, type BossId } from './bosses';
import { generateTerrainWithFeatures } from './forest';
import { initializeMapFeatures } from './map-features';
import { chooseEarlyBlackMarketWave, shopsForWave, stockShop, type Shop, type ShopKind } from './shops';
import {
  canAdvanceBiomeEarly,
  isBiomeCapstone,
  nextBiome,
  previewBiomeStep,
  restartBiomeRotation,
} from './biome-rotation';
import type { BiomeId } from './biomes';
import { revealedSanctuary, revealedRoom, roomFrame } from './secret-room';
import { isWalkable, isReachableLayout, STEP_OFFSETS } from './terrain';
export { isWalkable } from './terrain';
import { createProgression } from './progression';
import { Wave, FIRST_WAVE, MAX_WAVE } from './waves';
import { commonMonster, type MonsterVariant } from './monster-rarity';
import type { MonsterId } from './monsters';
export function generateWorld(random: () => number = Math.random): WorldDefinition {
  return worldForWave(FIRST_WAVE, 'forest', random, undefined, [], TUTORIAL_BOSS_ID).world;
}

function worldForWave(
  wave: number,
  tileset: BiomeId,
  rng: () => number,
  previous?: WorldGeometry,
  kinds: ShopKind[] = [],
  boss?: BossId,
): { world: WorldDefinition; shops: Shop[] } {
  const currentWave = new Wave(wave);
  const tier = currentWave.trapTier;
  const floor = tier !== null && rng() >= 0.25;
  const {
    world: geometry,
    shops: placements,
    chest,
    floorTrap,
    bossRoom,
    sanctuary,
    secretRoom,
  } = generateTerrainWithFeatures(
    tileset,
    rng,
    kinds,
    { floorTrap: floor, boss, sanctuaryChance: 0.15 },
    previous,
  );
  const shops = kinds.map((kind) => stockShop(kind, placements[kind]!, wave, rng));
  const reserved = [
    ...shops.map((shop) => shop.position),
    chest,
    ...(floorTrap ? [floorTrap] : []),
    ...bossRoomTiles(bossRoom),
    secretRoom.approach,
    ...(sanctuary ? [sanctuary.approach] : []),
  ];
  const encounters = placeMonsters(
    geometry,
    currentWave.selectMonsters(rng),
    [],
    reserved,
    rng,
    wave === FIRST_WAVE ? ENCOUNTER_IDS : RARITY_ENCOUNTER_IDS,
  );
  if (!isReachableLayout(geometry, [...reserved, ...encounters.map((encounter) => encounter.position)]))
    throw new Error('Invalid generated terrain');
  const seed = () => Math.floor(rng() * 0x100000000);
  return {
    world: {
      ...geometry,
      version: 6,
      encounters,
      ...(bossRoom ? { bossRoom } : {}),
      secretRoom: { ...secretRoom, seed: seed() },
      ...(sanctuary && { sanctuary: { ...sanctuary, seed: seed() } }),
      features: {
        chest: { position: chest, seed: seed() },
        trap:
          tier === null
            ? null
            : { kind: floorTrap ? 'floor' : 'chest', position: floorTrap ?? chest, tier, seed: seed() },
      },
    },
    shops,
  };
}
function bossRoomTiles(room?: BossRoom): Position[] {
  return room ? [room.entrance, ...room.footprint] : [];
}

export function move(
  world: WorldGeometry,
  position: Position,
  direction: Direction,
  room?: WorldDefinition['secretRoom'],
  sanctuary?: WorldDefinition['sanctuary'],
): Position {
  const offset = STEP_OFFSETS[direction];
  const next = { x: position.x + offset.x, y: position.y + offset.y };
  return isWalkable(world, next) ||
    roomFrame(room, next) !== undefined ||
    roomFrame(sanctuary, next) !== undefined
    ? next
    : position;
}
export function createCheckpoint(
  world: WorldDefinition,
  chosen: CharacterData = createStarterCharacter(),
  rng = Math.random,
): Checkpoint {
  const character = {
    name: chosen.name,
    classId: chosen.classId,
    attributes: { ...chosen.attributes },
    skills: { ...chosen.skills },
  };
  const equipment = starterGear(character.classId);
  const stats = new Character(new Equipment(equipment).applyTo(character)).stats;
  return initializeMapFeatures({
    ...Consumables.empty(),
    consumables: starterConsumables(),
    version: 24,
    shops: [],
    earlyBlackMarketWave: chooseEarlyBlackMarketWave(FIRST_WAVE, rng),
    biomeRotation: null,
    equipment,
    inventory: {},
    gold: '0',
    character,
    world,
    position: { ...world.spawn },
    wave: FIRST_WAVE,
    waveRules: 'rarity',
    hp: stats.maxHp,
    completedEncounterIds: [],
    ...(character.classId === 'cleric'
      ? { currentResources: startingResources(stats.resourceCapacity) }
      : {}),
    ...(character.classId === 'rogue' ? { currentResources: 0 } : {}),
    progression: createProgression(),
    initialWorld: structuredClone(world),
    ...(world.features ? { initialChestOpened: false } : {}),
  });
}

export function restartCheckpoint(
  {
    bossShortcutFromWave: _shortcut,
    blessing: _blessing,
    army: _army,
    preparations: _preparations,
    bankedMomentum: _momentum,
    ...checkpoint
  }: Checkpoint,
  rng = Math.random,
): Checkpoint {
  const stats = new Character(equippedCharacter(checkpoint)).stats;
  return initializeMapFeatures({
    ...checkpoint,
    ...Consumables.empty(),
    consumables: checkpoint.consumables,
    shops: [],
    earlyBlackMarketWave: chooseEarlyBlackMarketWave(FIRST_WAVE, rng),
    world: structuredClone(checkpoint.initialWorld),
    biomeRotation: restartBiomeRotation(checkpoint.biomeRotation),
    position: { ...checkpoint.initialWorld.spawn },
    completedEncounterIds: [],
    wave: FIRST_WAVE,
    waveRules: 'rarity',
    hp: stats.maxHp,
    ...(checkpoint.character.classId === 'cleric'
      ? { currentResources: startingResources(stats.resourceCapacity) }
      : {}),
    ...(checkpoint.character.classId === 'rogue' ? { currentResources: 0 } : {}),
  });
}

export function placeMonsters(
  world: WorldGeometry,
  monsters: readonly (MonsterId | MonsterVariant)[],
  preserved: EncounterPlacement[] = [],
  excluded: Position[] = [],
  random: () => number = Math.random,
  ids: readonly EncounterId[] = ENCOUNTER_IDS,
): EncounterPlacement[] {
  const key = (p: Position) => `${p.x},${p.y}`;
  const occupied = new Set([world.spawn, ...excluded, ...preserved.map((s) => s.position)].map(key));
  const candidates: Position[] = [];
  for (let y = 0; y < world.height; y++)
    for (let x = 0; x < world.width; x++) {
      const position = { x, y };
      if (isWalkable(world, position) && !occupied.has(key(position))) candidates.push(position);
    }
  const missing = ids
    .slice(0, monsters.length)
    .filter((id) => !preserved.some((encounter) => encounter.id === id));
  if (candidates.length < missing.length)
    throw new RangeError('Not enough traversable tiles for the monster roster.');
  const added = missing.map((id) => {
    const monster = monsters[ids.indexOf(id)];
    const variant = typeof monster === 'string' ? commonMonster(monster) : monster;
    return { id, ...variant, position: candidates.splice(Math.floor(random() * candidates.length), 1)[0] };
  });
  return [...preserved.map((s) => ({ ...s, position: { ...s.position } })), ...added];
}

export function getLivingEncounterAt(
  checkpoint: Pick<Checkpoint, 'world' | 'completedEncounterIds'>,
  position: Position,
): EncounterPlacement | null {
  return (
    checkpoint.world.encounters.find(
      (encounter) =>
        encounter.position.x === position.x &&
        encounter.position.y === position.y &&
        !checkpoint.completedEncounterIds.includes(encounter.id),
    ) ?? null
  );
}

// Advance the biome schedule without generating or rewarding skipped encounters.
export function startAtTestWave(
  initial: Checkpoint,
  wave: number,
  random: RandomSource = Math.random,
): Checkpoint {
  if (wave === FIRST_WAVE) return initial;
  let step = nextBiome(FIRST_WAVE, initial.biomeRotation, random);
  for (let from = FIRST_WAVE + 1; from < wave; from++) {
    step = nextBiome(from, step.rotation, random);
  }
  return populateWave(initial, wave, step.tileset, step.rotation, initial.earlyBlackMarketWave, random);
}

function populateWave(
  progress: Checkpoint,
  wave: number,
  tileset: BiomeId,
  biomeRotation: Checkpoint['biomeRotation'],
  earlyBlackMarketWave: Checkpoint['earlyBlackMarketWave'],
  random: RandomSource,
): Checkpoint {
  const kinds = shopsForWave(wave, biomeRotation?.blockStartWave === wave, earlyBlackMarketWave, random);
  const { world, shops } = worldForWave(
    wave,
    tileset,
    random,
    progress.world,
    kinds,
    isBiomeCapstone(wave, biomeRotation) ? BOSS_IDS_BY_BIOME[tileset] : undefined,
  );
  return initializeMapFeatures({
    ...progress,
    world,
    shops,
    earlyBlackMarketWave,
    biomeRotation,
    position: { ...world.spawn },
    completedEncounterIds: [],
    wave,
    waveRules: 'rarity',
  });
}

export class World {
  readonly bossRoom: BossRoomAccess;
  constructor(private readonly checkpoint: Readonly<Checkpoint>) {
    this.bossRoom = new BossRoomAccess(checkpoint);
  }

  encounterAt(position: Position) {
    return getLivingEncounterAt(this.checkpoint, position);
  }
  move(direction: Direction): Position {
    const checkpoint = this.checkpoint;
    const next = move(
      checkpoint.world,
      checkpoint.position,
      direction,
      revealedRoom(checkpoint),
      revealedSanctuary(checkpoint),
    );
    return this.bossRoom.canEnter(next) ? next : checkpoint.position;
  }

  get canFindMoreMonsters(): boolean {
    const checkpoint = this.checkpoint;
    const room = this.bossRoom.status;
    return (
      checkpoint.wave < MAX_WAVE &&
      this.remainingMonsterCount === 0 &&
      (room === 'none' ||
        room === 'defeated' ||
        (room === 'open' && checkpoint.world.bossRoom?.bossId === TUTORIAL_BOSS_ID))
    );
  }

  get canFindInNextBiome(): boolean {
    const checkpoint = this.checkpoint;
    return (
      checkpoint.bossShortcutFromWave === undefined &&
      this.canFindMoreMonsters &&
      canAdvanceBiomeEarly(checkpoint.wave, checkpoint.biomeRotation)
    );
  }

  get willFindChangeBiome(): boolean {
    const checkpoint = this.checkpoint;
    const currentWave = checkpoint.bossShortcutFromWave ?? checkpoint.wave;
    const next = previewBiomeStep(currentWave, checkpoint.biomeRotation);
    return next === null || next.tileset !== checkpoint.world.tileset;
  }

  findAndSpawnBoss(random: RandomSource = Math.random): Checkpoint {
    const checkpoint = this.checkpoint;
    if (!this.canFindMoreMonsters) return checkpoint;
    const boss = BOSS_IDS_BY_BIOME[checkpoint.world.tileset];
    const {
      world: geometry,
      bossRoom,
      sanctuary,
      secretRoom,
    } = generateTerrainWithFeatures(
      checkpoint.world.tileset,
      random,
      [],
      { floorTrap: false, boss, sanctuaryChance: 0.15 },
      checkpoint.world,
    );
    if (!bossRoom) throw new Error('Missing generated boss room');
    const {
      mapFeatures: _features,
      secretSearch: _search,
      sanctuarySearch: _sanctuary,
      ...progress
    } = checkpoint;
    const world: WorldDefinition = {
      ...geometry,
      version: 6,
      encounters: [],
      bossRoom,
      ...(sanctuary && { sanctuary: { ...sanctuary, seed: Math.floor(random() * 0x100000000) } }),
      secretRoom: { ...secretRoom, seed: Math.floor(random() * 0x100000000) },
    };
    return {
      ...progress,
      world,
      shops: [],
      position: { ...world.spawn },
      completedEncounterIds: [],
      wave: checkpoint.wave + 1,
      waveRules: 'rarity',
      bossShortcutFromWave: checkpoint.bossShortcutFromWave ?? checkpoint.wave,
    };
  }

  findMoreMonsters({
    random = Math.random,
    early = false,
  }: { random?: RandomSource; early?: boolean } = {}): Checkpoint {
    const checkpoint = this.checkpoint;
    if (early ? !this.canFindInNextBiome : !this.canFindMoreMonsters) return checkpoint;
    const { bossShortcutFromWave, ...progress } = checkpoint;
    const previousRegularWave = bossShortcutFromWave ?? checkpoint.wave;
    const wave = checkpoint.wave + 1;
    const { tileset, rotation } = nextBiome(previousRegularWave, checkpoint.biomeRotation, random, early);
    const biomeRotation = rotation && {
      ...rotation,
      blockStartWave: rotation.blockStartWave + checkpoint.wave - previousRegularWave,
    };
    const earlyBlackMarketWave =
      checkpoint.earlyBlackMarketWave ?? chooseEarlyBlackMarketWave(checkpoint.wave, random);
    return populateWave(progress, wave, tileset, biomeRotation, earlyBlackMarketWave, random);
  }

  get remainingMonsterCount(): number {
    const checkpoint = this.checkpoint;
    return checkpoint.world.encounters.filter(
      (encounter) => !checkpoint.completedEncounterIds.includes(encounter.id),
    ).length;
  }
}
