import { expect, test } from 'vitest';
import { Battle, createBattle } from '../src/game/battle';
import { createStarterCharacter } from '../src/game/character';
import { transition } from '../src/game/session';
import { makeCheckpoint } from './fixtures';
import type { MonsterAffix } from '../src/game/monster-rarity';

const hero = createStarterCharacter();
const miss = () => 0;
const enemy = { species: 'slime' as const, stats: { maxHp: 6, attack: 3, defense: 3, initiative: 3, xp: 4 } };
const start = (affixes: MonsterAffix[], initiative = 3, classId = hero.classId, rng = miss) =>
  createBattle({
    heroHp: 5,
    baseCharacter: { ...hero, classId },
    enemy: {
      ...enemy,
      rarity: affixes.length === 2 ? 'epic' : 'rare',
      affixes,
      affixTier: 1,
      stats: { ...enemy.stats, initiative },
    },
    rng,
  });

function melee(state: ReturnType<typeof start>, successes: number) {
  let draw = 0;
  return new Battle(state).resolveTurn('melee', { rng: () => (draw++ < successes ? 0.8 : 0) });
}

test.each([
  [6, 12],
  [600, 1024],
])('Swift rolls %i Initiative with %i dice and preserves the raw tiebreaker', (initiative, dice) => {
  let draws = 0;
  const battle = createBattle({
    heroHp: 5,
    baseCharacter: hero,
    enemy: {
      ...enemy,
      rarity: 'rare',
      affixes: ['swift'],
      affixTier: 1,
      stats: { ...enemy.stats, initiative },
    },
    rng: () => {
      draws++;
      return 0;
    },
  });
  expect(draws - battle.initiative.hero.rawInitiative).toBe(dice);
  expect(battle.initiative.enemy.rawInitiative).toBe(initiative);
  expect(battle.turnOrder[0].combatant).toBe(initiative === 6 ? 'hero' : 'enemy');
});

test('Swift uses normal Initiative to detect a prepared Rogue', () => {
  const battle = start(['swift'], 14, 'rogue', () => 0.8);
  const prepared = new Battle(battle).resolveTurn('openingPrepare');
  const turn = new Battle(prepared).resolveTurn('melee', { rng: miss });
  expect(turn.lastTurn?.[0]).toMatchObject({ kind: 'stealth', detection: { original: Array(14).fill(1) } });
});

test('Guarded absorbs a real hit before a surviving injury arms Regenerating', () => {
  const battle = start(['guarded', 'regenerating']);
  const missed = melee(battle, 0);
  expect(missed.lastTurn?.some((entry) => entry.kind === 'monsterGuarded')).toBe(false);
  const blocked = melee(missed, 2);
  expect(blocked.enemyHp).toBe(6);
  expect(blocked.lastTurn).toContainEqual({ kind: 'monsterGuarded', absorbed: 2 });
  expect(blocked.lastTurn?.some((entry) => entry.kind === 'monsterRegenerating')).toBe(false);
  const hurt = melee(blocked, 3);
  expect(hurt.enemyHp).toBe(4);
  expect(hurt.lastTurn).toContainEqual({ kind: 'monsterRegenerating', healed: 1, remaining: 1 });
});

test('Frenzy remains active after healing above half and does not stack when crossed again', () => {
  const first = melee(start(['regenerating', 'frenzied']), 3);
  expect(first.enemyHp).toBe(4);
  expect(first.lastTurn).toContainEqual({ kind: 'monsterFrenzied', bonus: 2 });
  expect(
    first.lastTurn?.find((entry) => entry.kind === 'attack' && entry.attacker === 'enemy'),
  ).toMatchObject({
    roll: { attack: { original: Array(5).fill(1) } },
  });
  const second = melee(first, 2);
  expect(second.enemyHp).toBe(3);
  expect(second.lastTurn?.some((entry) => entry.kind === 'monsterFrenzied')).toBe(false);
  expect(second.lastTurn).toContainEqual({ kind: 'monsterRegenerating', healed: 1, remaining: 0 });
  expect(
    second.lastTurn?.find((entry) => entry.kind === 'attack' && entry.attacker === 'enemy'),
  ).toMatchObject({
    roll: { attack: { original: Array(5).fill(1) } },
  });
});

test('Guarded reduces direct damage and the Execute shortcut bypasses it', () => {
  const wizard = start(['guarded'], 3, 'wizard');
  const prepared = new Battle(wizard).resolveTurn('study', { slot: 'nuke', amount: 1, rng: miss });
  const round = new Battle(new Battle(prepared).resolveTurn('nuke', { rng: miss })).resolveTurn('magic', {
    rng: miss,
  });
  expect(round.enemyHp).toBe(4);
  expect(round.lastTurn).toContainEqual({ kind: 'monsterGuarded', absorbed: 2 });
  const warrior = start(['guarded']);
  if (warrior.classAction.kind !== 'momentum') throw Error('Expected Warrior');
  expect(
    new Battle({
      ...warrior,
      enemyHp: 1,
      classAction: { ...warrior.classAction, currentResources: 2 },
    }).resolveTurn('execute', { rng: miss }).result,
  ).toBe('victory');
});

test('Harm resolves after regeneration and uses full damage against Guarded before clamping to Health', () => {
  const guarded = start(['guarded', 'regenerating']);
  const lethal = { ...guarded, enemyHp: 1, effects: { harm: { tier: 4, remaining: 2 } } };
  expect(new Battle(lethal).resolveTurn('melee', { rng: miss })).toMatchObject({
    result: 'victory',
    enemyHp: 0,
    lastTurn: expect.arrayContaining([
      { kind: 'monsterGuarded', absorbed: 2 },
      { kind: 'affixTick', affix: 'harm', amount: 1, remaining: 1 },
    ]),
  });
  const regenerating = start(['regenerating', 'frenzied']);
  const ticking = new Battle({ ...regenerating, effects: { harm: { tier: 2, remaining: 2 } } }).resolveTurn(
    'melee',
    { rng: miss },
  );
  expect(ticking.enemyHp).toBe(4);
  expect(ticking.monsterEffects.regeneration).toBe(2);
  const next = new Battle(ticking).resolveTurn('melee', { rng: miss });
  expect(next.enemyHp).toBe(3);
  expect(next.lastTurn?.map((entry) => entry.kind)).toEqual([
    'attack',
    'monsterRegenerating',
    'monsterFrenzied',
    'affixTick',
    'attack',
  ]);
});

test('an enemy heal stays in the combat log when the player runs', () => {
  const checkpoint = makeCheckpoint();
  const battle = start(['regenerating'], 20);
  let draw = 0;
  const wounded = new Battle(battle).resolveTurn('melee', { rng: () => (draw++ === 7 ? 0.8 : 0) });
  expect(wounded.enemyHp).toBe(5);
  const escaped = transition(
    {
      kind: 'battle',
      battle: wounded,
      checkpoint,
      returnPosition: checkpoint.position,
      encounterId: 'slime-1',
    },
    { type: 'run' },
    miss,
  );
  expect(escaped).toMatchObject({
    kind: 'exploring',
    lastTurn: expect.arrayContaining([{ kind: 'monsterRegenerating', healed: 1, remaining: 1 }]),
  });
});
