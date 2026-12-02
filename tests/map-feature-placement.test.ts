import { expect, test } from 'vitest';
import { BIOME_IDS } from '../src/game/biomes';
import { generateTerrainWithFeatures } from '../src/game/forest';
import { isReachableLayout } from '../src/game/terrain';
import { createCheckpoint, findMoreMonsters, generateWorld } from '../src/game/world';

test('minimum terrain reserves separate reachable side-path destinations for chest and Black Market', () => {
  for (const biome of BIOME_IDS) {
    const { world, chest, shops, floorTrap } = generateTerrainWithFeatures(biome, () => 0, ['general', 'black-market'], { floorTrap: true });
    expect(world.width).toBe(20);
    expect(chest).not.toEqual(shops['black-market']);
    expect(floorTrap).not.toEqual(chest);
    expect(isReachableLayout(world, [chest, floorTrap!, ...Object.values(shops)])).toBe(true);
  }
});

test('tutorial, chest-trap, and floor-trap maps retain three monsters and distinct destinations', () => {
  const start = createCheckpoint(generateWorld(() => 0), undefined, () => 0);
  expect(start.world.features).toMatchObject({ chest: { position: expect.any(Object) }, trap: null });
  expect(start.world.encounters.map(enemy => enemy.species)).toEqual(['slime', 'slime', 'slime']);
  for (const [draw, kind] of [[0, 'chest'], [.25, 'floor']] as const) {
    let cp = start;
    for (let wave = 2; wave <= 13; wave++) {
      cp = findMoreMonsters({ ...cp, completedEncounterIds: cp.world.encounters.map(enemy => enemy.id) }, () => draw);
      const feature = cp.world.features!;
      expect(feature.trap).toMatchObject({ kind, tier: wave < 4 ? 1 : wave < 7 ? 2 : 3 });
      const reserved = [cp.world.spawn, feature.chest.position, ...cp.shops.map(shop => shop.position), ...cp.world.encounters.map(enemy => enemy.position)];
      if (kind === 'floor') reserved.push(feature.trap!.position);
      else expect(feature.trap!.position).toEqual(feature.chest.position);
      expect(cp.world.encounters).toHaveLength(3);
      expect(new Set(reserved.map(tile => `${tile.x},${tile.y}`)).size).toBe(reserved.length);
      expect(isReachableLayout(cp.world, reserved)).toBe(true);
    }
  }
});
