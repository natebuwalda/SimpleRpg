import { expect, test } from 'vitest';
import {
  createCheckpoint,
  generateWorld,
  World,
  restartCheckpoint,
  startAtTestWave,
} from '../src/game/world';
import { isReachableLayout, isWalkable, STEP_OFFSETS } from '../src/game/terrain';
import { featureRandom, resolveMapFeature } from '../src/game/map-features';
import { parseCheckpoint } from '../src/game/save';
import { transition } from '../src/game/session';
import { baseGearTier, readGear } from '../src/game/gear';
import { LootRoller } from '../src/game/loot';
import { revealedRoom, searchOnApproach } from '../src/game/secret-room';
import { MAX_WAVE } from '../src/game/waves';
import type { Checkpoint, Direction } from '../src/game/types';

test('Adventure generates a hidden chamber off a free trail on every wave including bosses', () => {
  for (const draw of [() => 0, () => 0.999, featureRandom(39)]) {
    const first = createCheckpoint(generateWorld(draw), undefined, draw);
    const shortcut = new World({
      ...first,
      completedEncounterIds: first.world.encounters.map((e) => e.id),
    }).findAndSpawnBoss(draw);
    for (const cp of [
      shortcut,
      ...Array.from({ length: 25 }, (_, i) => startAtTestWave(first, i + 1, draw)),
    ]) {
      const { world } = cp;
      expect(world.secretRoom).toBeDefined();
      const { entrance, approach, center } = world.secretRoom!;
      expect(isWalkable(world, entrance)).toBe(false);
      expect(isWalkable(world, center)).toBe(false);
      expect(isReachableLayout(world, [approach])).toBe(true);
      expect([
        world.spawn,
        ...world.encounters.map((e) => e.position),
        ...cp.shops.map((s) => s.position),
        world.features?.chest.position,
        world.features?.trap?.position,
        world.bossRoom?.entrance,
      ]).not.toContainEqual(approach);
      expect(parseCheckpoint(JSON.stringify(cp))?.world.secretRoom).toEqual(world.secretRoom);
    }
  }
});

function approach(seed: number) {
  const world = generateWorld(() => 0);
  world.secretRoom!.seed = seed;
  const cp = createCheckpoint(world);
  return { ...cp, position: world.secretRoom!.approach };
}

function towardRoom(cp: Checkpoint) {
  const { approach, entrance } = cp.world.secretRoom!;
  return (Object.keys(STEP_OFFSETS) as Direction[]).find(
    (key) =>
      approach.x + STEP_OFFSETS[key].x === entrance.x && approach.y + STEP_OFFSETS[key].y === entrance.y,
  )!;
}

test('first approach uses equipped Cunning plus Navigation, matches the tier and respects the pool cap', () => {
  const cp = approach(2);
  const equipment = { ...cp.equipment, armor: 'armor:cunning:1' as const };
  const improved = {
    ...cp,
    equipment,
    character: { ...cp.character, skills: { ...cp.character.skills, navigation: 2 } },
  };
  expect(searchOnApproach(improved).secretSearch?.dice).toBe(7);
  expect(
    searchOnApproach({
      ...improved,
      character: { ...cp.character, skills: { ...cp.character.skills, navigation: 1200 } },
    }).secretSearch?.dice,
  ).toBe(1024);
  const four = searchOnApproach({ ...cp, wave: 4 });
  expect(four.secretSearch).toEqual({ dice: 3, successes: 1, opened: false });
  expect(revealedRoom(four)).toBe(cp.world.secretRoom);
  expect(revealedRoom(searchOnApproach({ ...cp, wave: 5 }))).toBeUndefined();
  expect(revealedRoom(searchOnApproach({ ...cp, wave: 5, equipment }))).toBe(cp.world.secretRoom);
});

test('a failed search keeps walls solid through reload, stronger gear and a restart', () => {
  const miss = searchOnApproach(approach(1));
  const reload = parseCheckpoint(JSON.stringify(miss))!;
  expect(reload.secretSearch?.successes).toBe(0);
  const stronger = { ...reload, equipment: { ...reload.equipment, armor: 'armor:cunning:2' as const } };
  expect(searchOnApproach(stronger)).toBe(stronger);
  expect(new World(stronger).move(towardRoom(stronger))).toEqual(miss.position);
  expect(restartCheckpoint(stronger).secretSearch).toEqual(miss.secretSearch);
  expect(parseCheckpoint(JSON.stringify({ ...miss, position: miss.world.secretRoom!.center }))).toBeNull();
  const fake = { ...miss.secretSearch, successes: 3 };
  expect(
    parseCheckpoint(JSON.stringify({ ...miss, secretSearch: fake, initialSecretSearch: fake })),
  ).toBeNull();
});

test('a hidden passage opens into a walkable room and its chest pays exactly once', () => {
  let cp = searchOnApproach(approach(2));
  const direction = towardRoom(cp);
  const open = { type: 'openChest' } as const;
  expect(resolveMapFeature(cp, open)).toBeNull();
  for (let step = 0; step < 2; step++) {
    const next = transition({ kind: 'exploring', checkpoint: cp }, { type: 'move', direction });
    if (next.kind !== 'exploring') throw Error('Expected passage');
    cp = parseCheckpoint(JSON.stringify(next.checkpoint))!;
  }
  const outcome = resolveMapFeature(cp, open)!;
  const reward = outcome.reward;
  if (reward?.kind !== 'secret') throw Error('Expected treasure');
  expect(reward.items).toHaveLength(3);
  const saved = parseCheckpoint(JSON.stringify(outcome.checkpoint))!;
  expect(saved.gold).toBe(String(reward.gold));
  expect(saved.inventory[reward.gear]).toBe(1);
  for (const item of reward.items)
    expect(saved.consumables[item]).toBe(
      (cp.consumables[item] ?? 0) + reward.items.filter((i) => i === item).length,
    );
  expect(saved.mapFeatures).toEqual(cp.mapFeatures);
  expect(resolveMapFeature(saved, open)).toBeNull();
  const next = startAtTestWave(saved, 5, featureRandom(38));
  expect(next.secretSearch).toBeUndefined();
  const restarted = restartCheckpoint(parseCheckpoint(JSON.stringify(next))!);
  expect(restarted.secretSearch?.opened).toBe(true);
  expect(resolveMapFeature({ ...restarted, position: cp.position }, open)).toBeNull();
});

test.each([1, 4, 5, 23, MAX_WAVE])(
  'secret rewards at wave %i use the 25 percent upgrade boundary',
  (wave) => {
    for (const [draw, bonus] of [
      [0.249, 2],
      [0.25, 1],
    ] as const) {
      const reward = new LootRoller(wave, () => draw).secretChest();
      expect(readGear(reward.gear)?.tier).toBe(baseGearTier(wave) + bonus);
      expect(reward.gold).toBeGreaterThanOrEqual(wave);
      expect(reward.gold).toBeLessThanOrEqual(wave * 5);
      expect(reward.items).toHaveLength(3);
    }
  },
);
