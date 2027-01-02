import { expect, test } from 'vitest';
import { Battle, createBattle } from '../src/game/battle';
import { bossStats } from '../src/game/bosses';
import { createStarterCharacter } from '../src/game/character';
import { Consumables } from '../src/game/consumable-effects';
import type { ConsumableId } from '../src/game/consumables';
import { opponents, selectTarget } from '../src/game/opponents';
import { transition } from '../src/game/session';
import type { BattleState } from '../src/game/types';
import { Wave } from '../src/game/waves';
import { baseGearTier } from '../src/game/gear';
import { makeCheckpoint } from './fixtures';

const miss = () => 0;
const potion = 'health-potion:common:1';
function fight(wave = 4, item: ConsumableId = potion) {
  return createBattle({
    wave,
    heroHp: 5,
    baseCharacter: createStarterCharacter(),
    enemy: {
      kind: 'boss',
      bossId: 'bandit-lord',
      tier: baseGearTier(wave),
      stats: bossStats('bandit-lord', wave),
    },
    items: { ...Consumables.empty(), consumables: { [item]: 1 } },
    rng: miss,
  });
}
function turn(s: BattleState) {
  return new Battle(s).resolveTurn(s.offense, { rng: miss });
}
function session(battle: BattleState) {
  const checkpoint = { ...makeCheckpoint(), consumables: { [potion]: 1 } };
  return {
    kind: 'battle' as const,
    checkpoint,
    encounterId: 'boss' as const,
    returnPosition: checkpoint.position,
    battle,
  };
}
function targetLord(s: BattleState) {
  return selectTarget({ ...s, offense: 'ranged', meleeWeapon: false }, 0);
}
test.each([
  [2, 'thug', 'thug'],
  [3, 'thug', 'thug'],
  [4, 'thug', 'enforcer'],
  [6, 'thug', 'enforcer'],
  [7, 'enforcer', 'raider'],
  [23, 'enforcer', 'raider'],
] as const)('wave %i guards screen the Lord and use Common stats', (wave, a, b) => {
  const start = fight(wave);
  expect(selectTarget(start, 0)).toBe(start);
  expect(targetLord(start).enemy).toMatchObject({ bossId: 'bandit-lord', row: 'back' });
  expect(
    opponents(start)
      .slice(1)
      .map((o) => o.enemy),
  ).toMatchObject(
    [a, b].map((species) => ({
      species,
      rarity: 'common',
      row: 'front',
      stats: { ...new Wave(wave).monsterStats(species, 'rarity'), xp: 0 },
    })),
  );
  expect(turn(start).lastTurn?.filter((e) => e.kind === 'attack' && e.attacker === 'enemy')).toHaveLength(2);
});
test('Detection can prevent theft and an empty-handed Lord attacks after Parry', () => {
  const safe = new Battle(fight(5)).resolveTurn('melee', { rng: () => 0.8 });
  expect(safe.lastTurn).toContainEqual(
    expect.objectContaining({
      kind: 'pickpocket',
      tier: 2,
      roll: expect.objectContaining({ original: Array(5).fill(9) }),
      item: undefined,
    }),
  );
  expect(turn(turn(safe)).lastTurn).toContainEqual(
    expect.objectContaining({ kind: 'attack', opponent: 'Bandit Lord' }),
  );
});
test('a ranged kill recovers unspent loot and routs both guards for one boss award', () => {
  const start = fight();
  const robbed = turn(start);
  expect(robbed.items.consumables).toEqual({});
  expect(start.items.consumables).toEqual({ [potion]: 1 });
  const lord = targetLord(robbed);
  let dice = lord.heroPools.attack;
  const hero = { ...lord.initiative.hero, successes: 99 };
  const result = transition(
    session({ ...lord, turnOrder: [hero, lord.initiative.enemy], enemyHp: 1 }),
    { type: 'ranged' },
    () => (dice-- > 0 ? 0.8 : 0),
  );
  expect(result).toMatchObject({
    kind: 'victory',
    award: { encounterId: 'boss' },
    checkpoint: { completedEncounterIds: ['boss'], consumables: { [potion]: 1 } },
  });
  expect(result).toHaveProperty(
    'lastTurn',
    expect.arrayContaining([{ kind: 'guardsFlee' }, { kind: 'banditRecovery', item: potion }]),
  );
});
test('escaping after theft settles the loss without using a potion', () => {
  const start = fight();
  const escaped = transition(session(turn(start)), { type: 'run' }, miss);
  expect(escaped).toMatchObject({
    kind: 'exploring',
    checkpoint: { consumables: {} },
    settlement: { result: 'escaped', stolen: [potion], used: [] },
  });
});
test('the Lord drinks his loot even while a guard is selected', () => {
  const start = targetLord(fight());
  const used = turn(turn(turn(selectTarget({ ...start, enemyHp: 1 }, 1))));
  expect(used.lastTurn).toContainEqual(expect.objectContaining({ kind: 'banditUse', item: potion }));
  expect(targetLord(used).enemyHp).toBeGreaterThan(1);
  expect(used.stolen).toEqual([potion]);
  expect(used.consumed).toEqual([]);
});
test('theft before drinking leaves the player a new choice without repeating the theft', () => {
  const start = targetLord(fight());
  const quick = {
    ...start,
    initiative: { ...start.initiative, enemy: { ...start.initiative.enemy, successes: 99 } },
  };
  const pending = new Battle({ ...quick, heroHp: 2 }).resolveTurn(
    { type: 'useItem', item: potion },
    { rng: miss },
  );
  expect(pending).toMatchObject({ heroPending: true, stolen: [potion], consumed: [] });
  expect(turn(pending).lastTurn?.filter((e) => e.kind === 'pickpocket')).toHaveLength(1);
});
test('Resource Potion grants two attacks without Overextended and is lost on defeat', () => {
  const item = 'resource-potion:common:1';
  const start = fight(4, item);
  const used = turn(turn(turn(start)));
  expect(used.lastTurn?.filter((e) => e.kind === 'attack' && e.opponent === 'Bandit Lord')).toHaveLength(2);
  expect(
    new Consumables(start.items).replay({ result: 'defeat', encounterId: 'boss', used: [], stolen: [item] }),
  ).toMatchObject({ consumables: {}, overextended: 0 });
});

test('defeat forfeits even an unused item', () => {
  const robbed = turn(fight());
  const defeat = transition(session({ ...robbed, heroHp: 1 }), { type: 'melee' }, () => 0.8);
  expect(defeat).toMatchObject({
    kind: 'defeat',
    checkpoint: { consumables: {} },
    settlement: { result: 'defeat', used: [], stolen: [potion] },
  });
});
test.each(['prowess', 'resistance', 'cunning'] as const)(
  'stolen %s elixir only boosts the Lord',
  (attribute) => {
    const start = fight(4, `${attribute}-elixir:rare:2`);
    const used = turn(turn(turn(start)));
    expect(used.items.activeElixir).toBeNull();
    const lord = targetLord(used);
    expect(lord.bossEffects.banditAttack).toBe(attribute === 'prowess' ? 2 : 0);
    expect(lord.bossEffects.banditDefense).toBe(attribute === 'resistance' ? 2 : 0);
    expect(lord.initiative.enemy.successes).toBe(attribute === 'cunning' ? 2 : 0);
    expect(used.bossEffects.banditAttack).toBe(0);
  },
);
test('a later recovery cannot refund a previously used copy of the same item', () => {
  const start = fight();
  start.items.consumables[potion] = 2;
  let state = start;
  for (let i = 0; i < 5; i++) state = turn(state);
  expect(state.stolen).toEqual([potion, potion]);
  const lord = targetLord(state);
  const result = turn({ ...lord, enemyHp: 1, effects: { harm: { remaining: 1, tier: 1 } } });
  expect(result.result).toBe('victory');
  expect(result.stolen).toEqual([potion]);
  expect(result.items.consumables).toEqual({ [potion]: 1 });
});

test('Scout reconnaissance grants only the opening guard an Exploit stack', () => {
  const baseCharacter = {
    ...createStarterCharacter(),
    classId: 'rogue' as const,
    specialization: 'scout' as const,
  };
  const start = createBattle({
    wave: 4,
    heroHp: 5,
    baseCharacter: { ...baseCharacter, skills: { ...baseCharacter.skills, detection: 40 } },
    enemy: { kind: 'boss', bossId: 'bandit-lord', stats: bossStats('bandit-lord', 4) },
    rng: () => 0.8,
  });
  expect(opponents(start).map((o) => o.stacks)).toEqual([0n, 1n, 0n]);
});
