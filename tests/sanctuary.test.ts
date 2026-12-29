import { pathsFor } from '../src/game/specialization';
import { expect, test } from 'vitest';
import { createStarterCharacter } from '../src/game/character';
import { createCheckpoint, generateWorld, restartCheckpoint, startAtTestWave } from '../src/game/world';
import { resolveMapFeature } from '../src/game/map-features';
import { parseCheckpoint } from '../src/game/save';
import { revealedSanctuary, searchOnApproach } from '../src/game/secret-room';
import { sanctuaryOffers, type SanctuaryAction } from '../src/game/sanctuary';
import { clampConsumableCaps } from '../src/game/consumable-effects';
import { readGear } from '../src/game/gear';
import { Battle } from '../src/game/battle';
import { createSlimeBattle } from './fixtures';
import type { Checkpoint } from '../src/game/types';
import type { ClassId } from '../src/game/combat-actions';

function visit(classId: ClassId, wave = 1) {
  const draw = () => 0;
  const first = createCheckpoint(generateWorld(draw), { ...createStarterCharacter(), classId }, draw);
  const cp = startAtTestWave(first, wave, draw);
  const room = cp.world.sanctuary!;
  for (let seed = 0; seed < 10000; seed++) {
    room.seed = seed;
    if (wave === 1) cp.initialWorld.sanctuary!.seed = seed;
    const found = searchOnApproach({ ...cp, position: room.approach });
    if (revealedSanctuary(found)) return { ...found, position: room.center };
  }
  throw Error('Missing entrance');
}
const use = (cp: Checkpoint, service: SanctuaryAction['service']) =>
  resolveMapFeature(cp, { type: 'useSanctuary', service })?.checkpoint;
const reload = (cp: Checkpoint) => parseCheckpoint(JSON.stringify(cp))!;

test('the sanctuary roll is independent, needs one more success and cannot be repeated', () => {
  expect(generateWorld(() => 0.15).sanctuary).toBeUndefined();
  const world = generateWorld(() => 0);
  const room = world.sanctuary!;
  expect(room.approach).not.toEqual(world.secretRoom!.approach);
  room.seed = 2;
  const cp = createCheckpoint(world);
  const miss = searchOnApproach({ ...cp, position: room.approach });
  expect(miss.sanctuarySearch).toEqual({ dice: 3, successes: 1, opened: false });
  expect(miss.secretSearch).toBeUndefined();
  expect(revealedSanctuary(miss)).toBeUndefined();
  const loaded = reload(miss);
  expect(searchOnApproach(loaded)).toBe(loaded);
  expect(reload({ ...miss, position: room.center })).toBeNull();
  expect(reload({ ...miss, world: { ...world, sanctuary: world.secretRoom } })).toBeNull();
  expect(searchOnApproach({ ...miss, position: world.secretRoom!.approach }).secretSearch).toBeDefined();
});
test('Hone upgrades the equipped weapon in place once, preserving affixes and the ordinary chest', () => {
  const cp = visit('warrior');
  cp.equipment.weapon = 'weapon:ranged:prowess-cunning:2:rare:harm';
  expect(use(cp, 'knowledge')).toBeUndefined();
  expect(use({ ...cp, position: cp.world.spawn }, 'hone')).toBeUndefined();
  const saved = reload(use(cp, 'hone')!);
  expect(saved.equipment.weapon).toBe('weapon:ranged:prowess-cunning:3:rare:harm');
  expect(saved.inventory).toEqual(cp.inventory);
  expect(saved.mapFeatures?.chestOpened).toBe(false);
  expect(use(saved, 'hone')).toBeUndefined();
  expect(restartCheckpoint(saved).sanctuarySearch?.opened).toBe(true);
});
test('Forbidden Knowledge awards exactly one Epic item at the wave tier', () => {
  const cp = visit('wizard', 5);
  const saved = reload(use(cp, 'knowledge')!);
  const ids = Object.keys(saved.inventory);
  expect(ids).toHaveLength(1);
  expect(readGear(ids[0])).toMatchObject({ rarity: 'epic', tier: 2 });
  expect(saved.inventory).toEqual(use(cp, 'knowledge')!.inventory);
});
test('Blessing grants half max Health above the normal cap and ordinary healing never removes or restores excess', () => {
  const cp = visit('cleric');
  const amount = Math.ceil(cp.hp / 2);
  expect(use({ ...cp, hp: 1 }, 'blessing')!.hp).toBe(1 + amount);
  const full = reload(use(cp, 'blessing')!);
  expect(full.hp).toBe(cp.hp + amount);
  const hurt = reload(clampConsumableCaps({ ...full, hp: full.hp - 1 }));
  expect(hurt.blessing).toBe(amount - 1);
  expect(clampConsumableCaps({ ...hurt, hp: cp.hp }).blessing).toBeUndefined();
  expect(restartCheckpoint(full).blessing).toBeUndefined();
  const battle = createSlimeBattle(full.hp, cp.character, 1, () => 0, 3);
  expect(new Battle(battle).resolveTurn('heal', { rng: () => 0 }).heroHp).toBe(full.hp);
});
test('the Alchemist sells one higher-tier potion, without consuming an unaffordable visit', () => {
  const cp = visit('rogue');
  expect(sanctuaryOffers(cp).every((o) => o.disabled)).toBe(true);
  expect(use(cp, 'health-potion')).toBeUndefined();
  const bought = reload(use({ ...cp, gold: '20' }, 'resource-potion')!);
  expect(bought.gold).toBe('8');
  expect(bought.consumables['resource-potion:rare:2']).toBe(1);
  expect(sanctuaryOffers(bought)).toEqual([]);
});

test('all advanced paths retain their family service and only a new map grants a fresh visit', () => {
  for (const id of ['warrior', 'wizard', 'cleric', 'rogue'] as const) {
    const cp = { ...visit(id), gold: '50' };
    const [offer] = sanctuaryOffers(cp);
    if (!offer) throw Error('Missing service for ' + id);
    for (const specialization of pathsFor(id)) {
      const hero = reload({
        ...cp,
        character: { ...cp.character, specialization },
        progression: { ...cp.progression, level: 10 },
      });
      expect(sanctuaryOffers(hero)).toEqual(sanctuaryOffers(cp));
      const used = reload(use(hero, offer.service)!);
      expect(sanctuaryOffers(used)).toEqual([]);
      const next = reload(startAtTestWave(used, 2, () => 0));
      expect(next.sanctuarySearch).toBeUndefined();
      expect(next.hp).toBe(used.hp);
      expect(restartCheckpoint(next).sanctuarySearch?.opened).toBe(true);
    }
  }
});
