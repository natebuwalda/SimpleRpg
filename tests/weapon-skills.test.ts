import { expect, test } from 'vitest';
import { getBattlePools } from '../src/game/battle';
import { getClericPool, getNukeDamage, getStealthPool } from '../src/game/combat-actions';
import type { GearLoadout } from '../src/game/gear';
import { transition } from '../src/game/session';
import { makeCheckpoint } from './fixtures';

const miss = () => 0;

function encounter(classId: 'warrior' | 'wizard' | 'rogue', weapon: GearLoadout['weapon']) {
  const checkpoint = makeCheckpoint();
  checkpoint.character = {
    ...checkpoint.character,
    classId,
    skills: {
      ...checkpoint.character.skills,
      melee: 2,
      magic: 3,
      ranged: 4,
      defense: 1,
      detection: 5,
      stealth: 2,
      speed: 3,
      medicine: 4,
      arcana: 5,
    },
  };
  checkpoint.position = { x: 14, y: 15 };
  checkpoint.equipment = { weapon, armor: null };
  const encounter = transition({ kind: 'exploring', checkpoint }, { type: 'move', direction: 'right' }, miss);
  if (encounter.kind !== 'battle') throw Error('Fixture must start an encounter');
  return encounter;
}

test('weapon types set the attack pool independently of class, while Speed determines initiative', () => {
  for (const [classId, weapon, offense, attack] of [
    ['warrior', 'weapon:magic:resistance:1', 'magic', 6],
    ['wizard', 'weapon:melee:resistance:1', 'melee', 5],
    ['rogue', 'weapon:ranged:resistance:1', 'ranged', 7],
  ] as const) {
    const { battle } = encounter(classId, weapon);
    expect(battle.offense).toBe(offense);
    expect(battle.initiative.hero.rawInitiative).toBe(9);
    expect(getBattlePools(battle)).toEqual({ attack, defense: 5 });
  }
});

test('unarmed Melee earns a Warrior Resource and Magic only earns it from damage taken', () => {
  const unarmed = encounter('warrior', null);
  expect(transition(unarmed, { type: 'momentum' }, miss)).toBe(unarmed);
  expect(transition(unarmed, { type: 'melee' }, miss)).toMatchObject({
    battle: { classAction: { currentResources: 1 } },
  });

  const magic = encounter('warrior', 'weapon:magic:cunning:1');
  expect(transition(magic, { type: 'momentum' }, miss)).toBe(magic);
  expect(transition(magic, { type: 'magic' }, miss)).toMatchObject({
    battle: { classAction: { currentResources: 0 } },
  });
  let die = 0;
  const traded = transition(magic, { type: 'magic' }, () => (die++ === 10 ? 0.8 : 0));
  expect(traded).toMatchObject({ battle: { classAction: { currentResources: 1 }, heroHp: 4 } });
  if (traded.kind !== 'battle') throw Error('Fixture must remain in combat');
  expect(
    transition(
      {
        ...traded,
        battle: {
          ...traded.battle,
          enemyHp: 1,
          classAction: { kind: 'momentum', currentResources: 2, maxResources: 7, stacks: 0n },
        },
      },
      { type: 'execute' },
      miss,
      miss,
    ),
  ).toMatchObject({ kind: 'victory' });
});

test('Ranged breaks Stealth and adds an Exploit stack even at zero damage', () => {
  const ranged = encounter('rogue', 'weapon:ranged:resistance:1');
  const prepared = transition(ranged, { type: 'openingPrepare' }, miss);
  expect(prepared).toMatchObject({ battle: { classAction: { stealthed: true, stealthPool: 5 } } });
  expect(transition(prepared, { type: 'ranged' }, miss)).toMatchObject({
    battle: { enemyHp: 4, classAction: { stacks: 1n, stealthed: false } },
  });
});

test('Heal, Smite, Nuke, and Stealth each use their own approved Skill', () => {
  const { checkpoint } = encounter('wizard', null);
  expect(getClericPool(checkpoint.character, 'heal')).toBe(6);
  expect(getClericPool(checkpoint.character, 'smite')).toBe(7);
  expect(getNukeDamage(checkpoint.character)).toBe(8);
  expect(getStealthPool(checkpoint.character)).toBe(5);
});

test('an in-combat Cunning elixir preserves a Wizard’s Ranged pool and initiative successes', () => {
  const wizard = encounter('wizard', 'weapon:ranged:resistance:1');
  const item = 'cunning-elixir:common:1';
  const { battle } = wizard;
  const result = transition(
    { ...wizard, battle: { ...battle, items: { ...battle.items, consumables: { [item]: 1 } } } },
    { type: 'useItem', item },
    miss,
  );
  expect(result).toMatchObject({
    battle: {
      offense: 'ranged',
      heroPools: battle.heroPools,
      initiative: { hero: { rawInitiative: 10, successes: battle.initiative.hero.successes } },
      classAction: { kind: 'nuke', damage: 9 },
    },
  });
});
