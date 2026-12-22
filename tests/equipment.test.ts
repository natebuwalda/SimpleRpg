import { expect, test } from 'vitest';
import { createBattle } from '../src/game/battle';
import { Character, createStarterCharacter } from '../src/game/character';
import { Equipment, GEAR_SLOTS, GEAR_VARIANTS, MAX_GEAR_TIER, readGear, starterGear } from '../src/game/gear';
import { createCheckpoint, restartCheckpoint } from '../src/game/world';
import { equippedCharacter } from '../src/game/gear';
import { makeWorld } from './fixtures';

const base = createStarterCharacter();
test('both starter slots match each class', () => {
  for (const [classId, variant] of [
    ['warrior', 'prowess-resistance'],
    ['wizard', 'prowess-resistance'],
    ['rogue', 'prowess-cunning'],
    ['cleric', 'cunning-resistance'],
  ] as const) {
    expect(starterGear(classId)).toEqual({
      weapon: `weapon:${classId === 'wizard' ? 'magic' : 'melee'}:${variant}:1`,
      armor: `armor:${variant}:1`,
    });
  }
});

test('equipped stats reach class actions and the correct starting balances', () => {
  const enemy = {
    species: 'slime' as const,
    stats: { maxHp: 4, attack: 3, defense: 4, initiative: 3, xp: 1 },
  };
  for (const [classId, hp, initiative, action] of [
    ['warrior', 9, 8, { kind: 'momentum', currentResources: 0, maxResources: 7 }],
    ['wizard', 9, 8, { kind: 'nuke', damage: 4, currentResources: 7, maxResources: 7 }],
    ['rogue', 7, 10, { kind: 'exploit', stealthPool: 5, currentResources: 1, maxResources: 7 }],
    ['cleric', 7, 8, { kind: 'cleric', pool: 5, maxHp: 7, currentResources: 5, maxResources: 9 }],
  ] as const) {
    const checkpoint = createCheckpoint(makeWorld(), { ...base, classId });
    const equipped = equippedCharacter(checkpoint);
    expect(checkpoint.hp).toBe(hp);
    expect(new Character(equipped).stats.initiative).toBe(initiative);
    const battle = createBattle({
      heroHp: checkpoint.hp,
      baseCharacter: equipped,
      enemy,
      rng: () => 0,
      currentResources: checkpoint.currentResources,
    });
    expect(battle.classAction).toMatchObject(action);
    expect(restartCheckpoint({ ...checkpoint, hp: 1 })).toMatchObject({
      hp,
      equipment: checkpoint.equipment,
    });
  }
  const wizard = new Equipment({ weapon: 'weapon:melee:cunning:3', armor: null }).applyTo({
    ...base,
    classId: 'wizard',
  });
  expect(createBattle({ heroHp: 5, baseCharacter: wizard, enemy, rng: () => 0 }).classAction).toMatchObject({
    damage: 10,
    maxResources: 11,
  });
});

test('every variant applies the same additive rules in both slots', () => {
  for (const slot of GEAR_SLOTS)
    for (const variant of GEAR_VARIANTS)
      for (const tier of [1, 3]) {
        const id = readGear(`${slot === 'weapon' ? 'weapon:melee' : slot}:${variant}:${tier}`)!.id;
        const attributes = new Equipment({ weapon: null, armor: null, [slot]: id }).applyTo(base).attributes;
        const keys = variant.split('-');
        for (const key of ['prowess', 'cunning', 'resistance'] as const) {
          expect(attributes[key]).toBe(
            base.attributes[key] + (keys.includes(key) ? (2 * tier) / keys.length : 0),
          );
        }
      }
  expect(new Equipment(starterGear('warrior')).applyTo(base).attributes).toEqual({
    prowess: 5,
    cunning: 3,
    resistance: 4,
  });
  expect(base.attributes).toEqual({ prowess: 3, cunning: 3, resistance: 2 });
});

test('validates IDs and preserves quantities when replacing or removing gear', () => {
  expect(readGear('armor:resistance:4')?.tier).toBe(4);
  for (const id of [
    'armor:resistance:01',
    'armor:resistance:0',
    'armor:bad:1',
    `armor:resistance:${MAX_GEAR_TIER + 1}`,
  ]) {
    expect(readGear(id)).toBeNull();
  }
  const current = starterGear('warrior');
  const bag = { 'weapon:melee:cunning:2': 2, 'armor:resistance:4': 1 };
  expect(
    new Equipment(current).swap(bag, { weapon: 'weapon:melee:cunning:2', armor: 'armor:resistance:4' }),
  ).toEqual({
    equipment: { weapon: 'weapon:melee:cunning:2', armor: 'armor:resistance:4' },
    inventory: {
      'weapon:melee:cunning:2': 1,
      'weapon:melee:prowess-resistance:1': 1,
      'armor:prowess-resistance:1': 1,
    },
  });
  expect(
    new Equipment(current).swap(bag, { ...current, armor: null })?.inventory['armor:prowess-resistance:1'],
  ).toBe(1);
  expect(new Equipment(current).swap(bag, { ...current, armor: 'weapon:melee:cunning:2' })).toBeNull();
  expect(new Equipment(current).swap(bag, { ...current, weapon: 'weapon:melee:cunning:3' })).toBeNull();
  expect(new Equipment(current).swap(bag, current)).toBeNull();
  expect(bag).toEqual({ 'weapon:melee:cunning:2': 2, 'armor:resistance:4': 1 });
});
test('affixes distinguish item identities and share a single action at the higher equipped tier', () => {
  expect(readGear('weapon:melee:cunning:1')).toMatchObject({ rarity: 'common', affixes: [] });
  const weapon = 'weapon:melee:cunning:5:epic:aid,growth';
  const armor = 'armor:resistance:2:epic:aid,bind';
  expect(readGear(weapon)).toMatchObject({ tier: 5, rarity: 'epic', affixes: ['aid', 'growth'] });
  expect(new Equipment({ weapon, armor }).actionTiers).toEqual({ aid: 5, growth: 5, bind: 2 });
  for (const id of [
    'weapon:melee:cunning:5:rare:aid,growth',
    'weapon:melee:cunning:5:epic:aid,aid',
    'weapon:melee:cunning:5:epic:growth,aid',
    'weapon:melee:cunning:5:rare:zap',
    'weapon:melee:cunning:5:common:aid',
  ]) {
    expect(readGear(id)).toBeNull();
  }
  const bag = { [weapon]: 2, 'weapon:melee:cunning:5:epic:aid,bind': 1 };
  expect(new Equipment({ weapon: null, armor: null }).swap(bag, { weapon, armor: null })?.inventory).toEqual({
    [weapon]: 1,
    'weapon:melee:cunning:5:epic:aid,bind': 1,
  });
});
