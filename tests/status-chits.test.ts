import { expect, test } from 'vitest';
import { createBattle } from '../src/game/battle';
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
    bossEffects: { ...battle.bossEffects, venomTicks: 1, gazeQueued: true },
  });
  expect(effects.hero.map((chit) => chit.label)).toEqual(['Momentum ×3', 'Aid · 1 tick', 'Venom · 1 tick']);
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
