import { expect, test } from 'vitest';
import { Battle, createBattle } from '../src/game/battle';
import { Wave } from '../src/game/waves';
import { makeCheckpoint } from './fixtures';
import { parseCheckpoint } from '../src/game/save';
import { restartCheckpoint } from '../src/game/world';

const miss = () => 0;
function fight(stacks = '1') {
  const state = createBattle({
    baseCharacter: { ...makeCheckpoint().character, specialization: 'spellsword' },
    heroHp: 2,
    bankedMomentum: stacks,
    weapon: { offense: 'melee', meleeWeapon: true, tier: 2 },
    enemy: {
      species: 'slime',
      stats: { ...new Wave(1).monsterStats('slime', 'legacy-slime'), maxHp: 20, defense: 1, attack: 0 },
    },
    rng: miss,
  });
  return new Battle(state);
}
function successes(count: number) {
  return () => (count-- > 0 ? 0.75 : 0);
}

test('Strike earns Stamina and only manual Momentum generates stacks', () => {
  const start = fight('0');
  expect(start.canUse('momentum')).toBe(true);
  const opening = start.resolveTurn('momentum', { rng: miss });
  expect(opening.classAction).toMatchObject({ stacks: 1n, currentResources: 0 });
  expect(new Battle(opening).canUse('momentum')).toBe(false);
  expect(new Battle(opening).canUse('flame')).toBe(true);
  const strike = start.resolveTurn('melee', { rng: miss });
  expect(strike.classAction).toMatchObject({ stacks: 0n, currentResources: 1 });
  expect(new Battle(strike).canUse('flame')).toBe(false);
  const charged = new Battle(strike).resolveTurn('momentum', { rng: miss });
  expect(charged.classAction).toMatchObject({ stacks: 1n, currentResources: 1 });
  expect(new Battle(charged).resolveTurn('momentum', { rng: miss }).classAction).toMatchObject({
    stacks: 2n,
    currentResources: 0,
  });
  const next = new Battle(charged).resolveTurn('melee', { rng: successes(1) });
  expect(next.classAction).toMatchObject({ stacks: 1n, currentResources: 2 });
  expect(new Battle(next).canUse('siphon')).toBe(true);
});
test.each(['flame', 'siphon'] as const)(
  'last %s stack requires a free release before Strike',
  (enchantment) => {
    const charged = fight();
    expect(new Battle({ ...charged.state, meleeWeapon: false }).canUse(enchantment)).toBe(false);
    const active = charged.resolveTurn(enchantment);
    const used = new Battle(active).resolveTurn('melee', { rng: miss });
    expect(used.classAction).toMatchObject({ stacks: 0n, currentResources: 1, blade: { enchantment } });
    expect(used.heroHp).toBe(2);
    const empty = new Battle(used);
    expect(empty.canUse('melee')).toBe(false);
    expect(empty.canUse('momentum')).toBe(false);
    expect(empty.resolveTurn('melee', { rng: miss })).toBe(used);
    expect(empty.canUse(enchantment === 'flame' ? 'siphon' : 'flame')).toBe(false);
    const released = empty.resolveTurn(enchantment);
    expect(released).toEqual({
      ...used,
      classAction: expect.objectContaining({ blade: expect.objectContaining({ enchantment: null }) }),
    });
    expect(new Battle(released).canUse('melee')).toBe(true);
  },
);
test('Flame applies weapon-tier Harm even on a Defense tie and never on a complete miss', () => {
  const state = fight('2').resolveTurn('flame');
  const hit = new Battle({ ...state, heroPools: { ...state.heroPools, attack: 1 } }).resolveTurn('melee', {
    rng: () => 0.75,
  });
  expect(hit.enemyHp).toBe(state.enemyHp - 2);
  expect(hit.effects.harm).toMatchObject({ tier: 2, remaining: 1 });
  expect(hit.classAction).toMatchObject({ stacks: 1n, blade: { enchantment: 'flame' } });
  expect(new Battle(state).resolveTurn('melee', { rng: miss }).effects.harm).toBeUndefined();
});
test('Siphon uses actual Health lost and respects tier, missing Health and overkill', () => {
  const state = fight().resolveTurn('siphon');
  const hit = (enemyHp: number, heroHp = 2) =>
    new Battle({ ...state, enemyHp, heroHp }).resolveTurn('melee', { rng: successes(4) });
  expect(hit(10).heroHp).toBe(4);
  expect(hit(1).heroHp).toBe(3);
  expect(hit(10, state.maxHeroHp - 1).heroHp).toBe(state.maxHeroHp);
  expect(
    new Battle({ ...state, monsterEffects: { ...state.monsterEffects, guarded: true } }).resolveTurn(
      'melee',
      { rng: successes(1) },
    ).heroHp,
  ).toBe(2);
});
test('escape preserves unspent starting stacks only while victory banks new stacks', () => {
  const start = fight('3').state;
  const built = new Battle({
    ...start,
    classAction: { ...start.classAction, currentResources: 3 },
  }).resolveTurn('momentum', { rng: miss });
  const enchanted = new Battle(built).resolveTurn('flame');
  const spent = new Battle(enchanted).resolveTurn('melee', { rng: miss });
  expect(spent.classAction).toMatchObject({ stacks: 3n, blade: { unspent: 2n } });
  expect(new Battle(spent).resolveTurn('run', { rng: miss }).classAction).toMatchObject({ stacks: 2n });
  const win = new Battle({ ...built, enemyHp: 1 }).resolveTurn('melee', { rng: successes(4) });
  expect(win.result).toBe('victory');
  expect(win.classAction).toMatchObject({ stacks: 4n });
});
test('Spellsword saves exact stacks without a numeric cap and Restart clears them', () => {
  const cp = makeCheckpoint();
  cp.character.specialization = 'spellsword';
  cp.progression.level = 10;
  const bankedMomentum = '90071992547409931234';
  const saved = parseCheckpoint(JSON.stringify({ ...cp, bankedMomentum }));
  expect(saved?.bankedMomentum).toBe(bankedMomentum);
  expect(fight(bankedMomentum).state.classAction).toMatchObject({
    stacks: BigInt(bankedMomentum),
    blade: { enchantment: null },
  });
  expect(restartCheckpoint(saved!).bankedMomentum).toBeUndefined();
  for (const invalid of [-1, '-1', '1.5', '2e4', true])
    expect(parseCheckpoint(JSON.stringify({ ...cp, bankedMomentum: invalid }))).toBeNull();
});
