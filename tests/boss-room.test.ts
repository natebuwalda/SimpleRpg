import { World } from '../src/game/world';
import { expect, test } from 'vitest';
import { BIOME_IDS } from '../src/game/biomes';
import { BOSS_IDS_BY_BIOME, bossStats } from '../src/game/bosses';
import { BossRoomAccess, validateBossRoom } from '../src/game/boss-room';
import { generateTerrainWithFeatures } from '../src/game/forest';
import type { BiomeRotation } from '../src/game/biome-rotation';
import { MAX_WAVE, rarityWaveBudget } from '../src/game/waves';
import { Progression, createProgression } from '../src/game/progression';
import { makeCheckpoint } from './fixtures';
import type { Checkpoint } from '../src/game/types';

test('normal Find predicts the actual biome through tutorials, legacy maps and shortcut waves', () => {
  const base = makeCheckpoint();
  const cleared = { ...base, completedEncounterIds: base.world.encounters.map((entry) => entry.id) };
  const order = [...BIOME_IDS.filter((biome) => biome !== 'forest'), 'forest'] as BiomeRotation['order'];
  const shortcut = new World(cleared).findAndSpawnBoss(() => 0);
  const states: [Checkpoint, boolean][] = [
    [cleared, true],
    [{ ...cleared, biomeRotation: { order, index: 0, blockStartWave: 2 } }, true],
    [{ ...cleared, wave: 2 }, false],
    [{ ...cleared, wave: 4 }, true],
    [{ ...cleared, wave: 9, biomeRotation: { order, index: 7, blockStartWave: 8 } }, false],
    [{ ...cleared, wave: 10, biomeRotation: { order, index: 7, blockStartWave: 8 } }, true],
    [{ ...shortcut, completedEncounterIds: ['boss' as const] }, true],
  ];
  for (const [current, changes] of states) {
    expect(new World(current).willFindChangeBiome).toBe(changes);
    expect(
      new World(current).findMoreMonsters({ random: () => 0 }).world.tileset !== current.world.tileset,
    ).toBe(changes);
  }
});

test('Dire Boar gains three base stats by Wave 13 and six by Wave 16', () => {
  expect(bossStats('dire-boar', 4)).toEqual({ maxHp: 16, attack: 7, defense: 5, initiative: 5, xp: 7 });
  expect(bossStats('dire-boar', 13)).toEqual({ maxHp: 19, attack: 10, defense: 8, initiative: 8, xp: 20 });
  expect(bossStats('dire-boar', 16)).toEqual({ maxHp: 22, attack: 13, defense: 11, initiative: 11, xp: 20 });
});

test('a normal full clear enters Wave 15 at Level 9 with 222 or 223 total XP', () => {
  let progress = createProgression();
  for (let wave = 1; wave < 15; wave++) {
    progress = new Progression(progress).awardXp(rarityWaveBudget(wave));
    if ([4, 7, 10, 13].includes(wave))
      progress = new Progression(progress).awardXp(bossStats('dire-boar', wave).xp);
  }
  expect(new Progression(progress).summary).toContain('Level 9 · 222 / 225 total XP');
  expect(new Progression(new Progression(progress).awardXp(bossStats('slymok', 1).xp)).summary).toContain(
    'Level 9 · 223 / 225 total XP',
  );
  expect(new Progression(new Progression(progress).awardXp(3)).summary).toContain(
    'Level 10 · 225 / 275 total XP',
  );
});

test('all biome terrain can reserve a singly gated 3x3 room without blocking existing features', () => {
  for (const biome of BIOME_IDS)
    for (const draw of [0, 0.2, 0.52, 0.83, 0.999]) {
      const result = generateTerrainWithFeatures(biome, () => draw, ['general', 'black-market'], {
        floorTrap: true,
        boss: BOSS_IDS_BY_BIOME[biome],
      });
      expect(result.bossRoom?.footprint).toHaveLength(9);
      const reserved = [result.chest, result.floorTrap!, ...Object.values(result.shops)];
      expect(validateBossRoom(result.world, result.bossRoom!, reserved)).toBe(true);
      expect(
        validateBossRoom(result.world, result.bossRoom!, [...reserved, result.bossRoom!.bossPosition]),
      ).toBe(false);
    }
});

test.each(BIOME_IDS)('%s hosts its own boss on the third regular map', (biome) => {
  const order = ['swamp' as const, ...BIOME_IDS.filter((value) => value !== 'swamp')];
  const base = makeCheckpoint();
  const second = {
    ...base,
    wave: 3,
    biomeRotation: { order, index: order.indexOf(biome), blockStartWave: 2 },
    completedEncounterIds: base.world.encounters.map((entry) => entry.id),
  };
  const capstone = new World(second).findMoreMonsters({ random: () => 0.3 });
  expect(capstone.world.tileset).toBe(biome);
  expect(capstone.world.bossRoom?.bossId).toBe(BOSS_IDS_BY_BIOME[biome]);
  expect(new BossRoomAccess(capstone).status).toBe('sealed');
  const cleared = {
    ...capstone,
    completedEncounterIds: [...capstone.world.encounters.map((entry) => entry.id), 'boss' as const],
  };
  expect(new World(cleared).findAndSpawnBoss(() => 0.3).world.bossRoom?.bossId).toBe(
    BOSS_IDS_BY_BIOME[biome],
  );
});

test('the pilot room appears on the third Forest map and gates Find after the ordinary clear', () => {
  const order = [...BIOME_IDS.filter((biome) => biome !== 'forest'), 'forest'] as BiomeRotation['order'];
  const base = makeCheckpoint();
  const second = {
    ...base,
    wave: 9,
    biomeRotation: { order, index: 7, blockStartWave: 8 },
    completedEncounterIds: base.world.encounters.map((entry) => entry.id),
  };
  expect(new World(second).canFindInNextBiome).toBe(false);
  expect(new World(second).findMoreMonsters({ random: () => 0, early: true })).toBe(second);
  const third = new World(second).findMoreMonsters({ random: () => 0 });
  expect(third.wave).toBe(10);
  expect(third.world.bossRoom?.bossId).toBe('dire-boar');
  expect(third.world.encounters.length).toBeGreaterThanOrEqual(2);
  const { entrance, bossPosition } = third.world.bossRoom!;
  expect(new BossRoomAccess(third).status).toBe('sealed');
  expect(new BossRoomAccess(third).canEnter(entrance)).toBe(false);
  expect(new BossRoomAccess(third).canEnter(bossPosition)).toBe(false);
  const open = { ...third, completedEncounterIds: third.world.encounters.map((entry) => entry.id) };
  expect(new BossRoomAccess(open).status).toBe('open');
  expect(new BossRoomAccess(open).canEnter(entrance)).toBe(true);
  expect(new World(open).canFindMoreMonsters).toBe(false);
  const defeated = { ...open, completedEncounterIds: [...open.completedEncounterIds, 'boss' as const] };
  expect(new BossRoomAccess(defeated).status).toBe('defeated');
  expect(new World(defeated).canFindMoreMonsters).toBe(true);
  expect(new World(defeated).findMoreMonsters({ random: () => 0 }).world.bossRoom).toBeUndefined();
});

test('a crowded Forest capstone falls back to room-capable terrain instead of blocking Find', () => {
  function draws(seed: number) {
    return () => {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      return seed / 2 ** 32;
    };
  }
  const previous = generateTerrainWithFeatures('forest', draws(95028), [], { floorTrap: true }).world;
  const result = generateTerrainWithFeatures(
    'forest',
    draws(95043),
    [],
    { floorTrap: false, boss: 'dire-boar' },
    previous,
  );
  expect(result.bossRoom?.bossId).toBe('dire-boar');
  expect(validateBossRoom(result.world, result.bossRoom!, [result.chest])).toBe(true);
  expect(result.world).not.toEqual(previous);
});

test.each([8, 9])('the shortcut preserves the Forest block slot after regular Wave %i', (wave) => {
  const order = [...BIOME_IDS.filter((biome) => biome !== 'forest'), 'forest'] as BiomeRotation['order'];
  const base = makeCheckpoint();
  const regular = {
    ...base,
    wave,
    biomeRotation: { order, index: 7, blockStartWave: 8 },
    completedEncounterIds: base.world.encounters.map((entry) => entry.id),
  };
  const shortcut = new World(regular).findAndSpawnBoss(() => 0);
  expect(new BossRoomAccess(shortcut).status).toBe('open');
  expect(new World(shortcut).findAndSpawnBoss(() => 0)).toBe(shortcut);
  const defeated = { ...shortcut, completedEncounterIds: ['boss' as const] };
  expect(new World(defeated).canFindInNextBiome).toBe(false);
  const resumed = new World(defeated).findMoreMonsters({ random: () => 0 });
  expect(resumed.wave).toBe(wave + 2);
  expect(resumed.world.tileset).toBe('forest');
  expect(resumed.biomeRotation?.blockStartWave).toBe(9);
  expect(resumed.world.bossRoom?.bossId).toBe(wave === 9 ? 'dire-boar' : undefined);
  const capped = { ...regular, wave: MAX_WAVE };
  expect(new World(capped).findAndSpawnBoss(() => 0)).toBe(capped);
});
