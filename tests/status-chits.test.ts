import { expect, test } from 'vitest';
import { Battle, createBattle } from '../src/game/battle';
import { bossStats } from '../src/game/bosses';
import { combatStatusChits, mapStatusChits } from '../src/view/status-chits';
import { makeCheckpoint } from './fixtures';

test('chits show current stacks, ticks and boss effects on their affected side', () => {
  const { character } = makeCheckpoint();
  const battle = createBattle({
    heroHp: 5,
    baseCharacter: character,
    enemy: { kind: 'boss', bossId: 'toxic-scorpion', stats: bossStats('toxic-scorpion', 4) },
    rng: () => 0,
  });
  if (battle.classAction.kind !== 'momentum') throw Error('Expected Warrior');
  const effects = combatStatusChits({
    ...battle,
    heroPending: true,
    activeBind: 1,
    classAction: { ...battle.classAction, stacks: 3n },
    effects: { aid: { tier: 2, remaining: 1 }, harm: { tier: 3, remaining: 2 } },
    bossEffects: { ...battle.bossEffects, venom: { stacks: 1, remaining: 1 } },
  });
  expect(effects.hero.map((chit) => chit.label)).toEqual([
    'Momentum ×3',
    'Aid · 1 tick',
    'Venom ×1 · 1 tick',
  ]);
  expect(effects.enemy.map((chit) => chit.label)).toEqual(['Harm · 2 ticks', 'Bind · this round']);
  const rogue = createBattle({
    heroHp: 5,
    baseCharacter: { ...character, classId: 'rogue' },
    enemy: battle.enemy,
    rng: () => 0,
  });
  if (rogue.classAction.kind !== 'exploit') throw Error('Expected Rogue');
  expect(
    combatStatusChits({ ...rogue, classAction: { ...rogue.classAction, stacks: 4n } }).enemy[0].label,
  ).toBe('Exploit ×4');
  expect(combatStatusChits(battle)).toEqual({ hero: [], enemy: [] });
});

test('map chits use the saved victory timers for elixirs and Overextended', () => {
  expect(mapStatusChits({ ...makeCheckpoint(), overextended: 1 }).map((chit) => chit.label)).toEqual([
    'Overextended · 1 victory',
  ]);
});
test('Arcane Bomb shows accumulated stacks on the hero until released or discharged', () => {
  const miss = () => 0;
  const start = createBattle({
    heroHp: 5,
    baseCharacter: { ...makeCheckpoint().character, classId: 'wizard', specialization: 'abjurer' },
    enemy: { species: 'slime', stats: { attack: 1, defense: 1, maxHp: 20, initiative: 0, xp: 1 } },
    rng: miss,
  });
  const slot = 'retribution';
  const held = new Battle(start).resolveTurn('study', { slot, amount: 2, rng: miss });
  expect(combatStatusChits(held).hero).toEqual([]);
  const takeHit = () => {
    let first = true;
    return () => {
      if (!first) return 0;
      first = false;
      return 0.75;
    };
  };
  const once = new Battle(held).resolveTurn('study', { slot: 'rest', amount: 1, rng: takeHit() });
  expect(combatStatusChits(once).hero[0]).toMatchObject({ label: 'Arcane Bomb ×2', tone: 'positive' });
  const twice = new Battle(once).resolveTurn('study', { slot: 'rest', rng: takeHit() });
  expect(combatStatusChits(twice).hero[0]).toMatchObject({
    label: 'Arcane Bomb ×4',
    detail: expect.stringContaining('4 damage before Defense'),
  });
  expect(combatStatusChits(twice).enemy).toEqual([]);
  for (const command of ['study', 'discharge', 'run'] as const) {
    const cleared = new Battle(twice).resolveTurn(command, { slot, rng: miss });
    expect(combatStatusChits(cleared).hero).toEqual([]);
  }
});
