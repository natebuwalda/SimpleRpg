import { expect, test } from 'vitest';
import { BIOME_IDS } from '../src/game/biomes';
import { BOSS_IDS_BY_BIOME, bossStats } from '../src/game/bosses';
import { canEnterBossRoom, getBossRoomState, validateBossRoom } from '../src/game/boss-room';
import { generateTerrainWithFeatures } from '../src/game/forest';
import { canFindInNextBiome, canFindMoreMonsters, findMoreMonsters } from '../src/game/world';
import type { BiomeRotation } from '../src/game/biome-rotation';
import { makeCheckpoint } from './fixtures';

test('Dire Boar gains three base stats by Wave 13 and six by Wave 16', () => {
  expect(bossStats('dire-boar', 4)).toEqual({ maxHp: 16, attack: 7, defense: 5, initiative: 5, xp: 7 });
  expect(bossStats('dire-boar', 13)).toEqual({ maxHp: 19, attack: 10, defense: 8, initiative: 8, xp: 20 });
  expect(bossStats('dire-boar', 16)).toEqual({ maxHp: 22, attack: 13, defense: 11, initiative: 11, xp: 20 });
});

test('all biome terrain can reserve a singly gated 3x3 room without blocking existing features', () => {
  for (const biome of BIOME_IDS) for (const draw of [0, .2, .52, .83, .999]) {
    const result = generateTerrainWithFeatures(biome, () => draw, ['general', 'black-market'], {
      floorTrap: true, boss: BOSS_IDS_BY_BIOME[biome],
    });
    expect(result.bossRoom?.footprint).toHaveLength(9);
    const reserved = [result.chest, result.floorTrap!, ...Object.values(result.shops)];
    expect(validateBossRoom(result.world, result.bossRoom!, reserved)).toBe(true);
    expect(validateBossRoom(result.world, result.bossRoom!, [...reserved, result.bossRoom!.bossPosition])).toBe(false);
  }
});

test('the pilot room appears on the third Forest map and gates Find after the ordinary clear', () => {
  const order = [...BIOME_IDS.filter(biome => biome !== 'forest'), 'forest'] as BiomeRotation['order'];
  const base = makeCheckpoint();
  const second = { ...base, wave: 9, biomeRotation: { order, index: 7, blockStartWave: 8 },
    completedEncounterIds: base.world.encounters.map(entry => entry.id),
  };
  expect(canFindInNextBiome(second)).toBe(false);
  expect(findMoreMonsters(second, () => 0, true)).toBe(second);
  const third = findMoreMonsters(second, () => 0);
  expect(third.wave).toBe(10);
  expect(third.world.bossRoom?.bossId).toBe('dire-boar');
  expect(third.world.encounters.length).toBeGreaterThanOrEqual(2);
  const { entrance, bossPosition } = third.world.bossRoom!;
  expect(getBossRoomState(third)).toBe('sealed');
  expect(canEnterBossRoom(third, entrance)).toBe(false);
  expect(canEnterBossRoom(third, bossPosition)).toBe(false);
  const open = { ...third, completedEncounterIds: third.world.encounters.map(entry => entry.id) };
  expect(getBossRoomState(open)).toBe('open');
  expect(canEnterBossRoom(open, entrance)).toBe(true);
  expect(canFindMoreMonsters(open)).toBe(false);
  const defeated = { ...open, completedEncounterIds: [...open.completedEncounterIds, 'boss' as const] };
  expect(getBossRoomState(defeated)).toBe('defeated');
  expect(canFindMoreMonsters(defeated)).toBe(true);
  expect(findMoreMonsters(defeated, () => 0).world.bossRoom).toBeUndefined();
});



test('a crowded Forest capstone falls back to room-capable terrain instead of blocking Find', () => {
  function draws(seed: number) {
    return () => {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      return seed / 2 ** 32;
    };
  }
  const previous = generateTerrainWithFeatures('forest', draws(95028), [], { floorTrap: true }).world;
  const result = generateTerrainWithFeatures('forest', draws(95043), [], { floorTrap: false, boss: 'dire-boar' }, previous);
  expect(result.bossRoom?.bossId).toBe('dire-boar');
  expect(validateBossRoom(result.world, result.bossRoom!, [result.chest])).toBe(true);
  expect(result.world).not.toEqual(previous);
});
