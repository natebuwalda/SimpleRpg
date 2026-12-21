import { expect, test, vi } from 'vitest';
import {
  canUseCombatCommand,
  createBattle,
  previewBind,
  projectHeroStart,
  resolveTurn,
} from '../src/game/battle';
import type { GearActionTiers } from '../src/game/affixes';
import type { ClassId } from '../src/game/combat-actions';
import { scriptedFaces } from './rolls';
import { transition } from '../src/game/session';
import { makeCheckpoint } from './fixtures';

const miss = () => 0;
const enemy = { species: 'slime' as const, stats: { maxHp: 8, attack: 3, defense: 4, initiative: 3, xp: 1 } };
const start = (classId: ClassId, actions: GearActionTiers, balance = 3, hp = 1, target = enemy) =>
  createBattle(hp, { ...makeCheckpoint().character, classId }, target, miss, balance, actions);

test('Aid spends its tier and heals twice on later turns, capped at maximum', () => {
  const battle = start('rogue', { aid: 3 });
  expect(canUseCombatCommand(battle, 'harm')).toBe(false);
  const cast = resolveTurn(battle, 'aid', miss);
  expect(cast).toMatchObject({
    heroHp: 1,
    classAction: { currentResources: 0 },
    effects: { aid: { remaining: 2 } },
  });
  expect(projectHeroStart(cast).hp).toBe(4);
  const once = resolveTurn(cast, 'melee', miss);
  expect(once).toMatchObject({ heroHp: 4, effects: { aid: { remaining: 1 } } });
  const twice = resolveTurn(once, 'melee', miss);
  expect(twice.heroHp).toBe(5);
  expect(twice.effects.aid).toBeUndefined();
  expect(resolveTurn(twice, 'melee', miss).lastTurn?.[0]?.kind).toBe('attack');
});

test('Growth funds a later spend, refreshes and honors Wizard reservations and full Devotion', () => {
  const wizard = start('wizard', { growth: 3, harm: 1 });
  const shield = resolveTurn(wizard, 'study', miss, 5);
  const growth = resolveTurn(shield, 'growth', miss);
  expect(projectHeroStart(growth).currentResources).toBe(0);
  expect(canUseCombatCommand(growth, 'harm')).toBe(false);
  const released = resolveTurn(growth, 'study', miss);
  expect(released.classAction.currentResources).toBe(5);
  expect(resolveTurn(released, 'growth', miss).effects.growth?.remaining).toBe(3);

  const cleric = resolveTurn(start('cleric', { growth: 2, harm: 1 }, 0), 'growth', miss);
  expect(projectHeroStart(cleric).currentResources).toBe(1);
  expect(canUseCombatCommand(cleric, 'harm')).toBe(true);
  const harm = resolveTurn(cleric, 'harm', miss);
  expect(harm.classAction.currentResources).toBe(0);
  const full = resolveTurn(start('cleric', { growth: 1 }, 4), 'growth', miss);
  expect(canUseCombatCommand(full, 'smite')).toBe(false);
  const fled = resolveTurn(full, 'run', miss);
  expect(fled).toMatchObject({ result: 'escaped', classAction: { currentResources: 5 }, effects: {} });
});

test('Harm ticks before the target acts, including before Rogue Stealth rolls', () => {
  const rogue = start('rogue', { harm: 2 }, 4, 3, { ...enemy, stats: { ...enemy.stats, maxHp: 4 } });
  const prepared = resolveTurn(rogue, 'openingPrepare', miss);
  const first = resolveTurn(prepared, 'harm', miss);
  expect(first).toMatchObject({ enemyHp: 2, effects: { harm: { remaining: 1 } } });
  expect(first.lastTurn?.map((entry) => entry.kind).slice(0, 3)).toEqual([
    'affixCast',
    'affixTick',
    'stealth',
  ]);
  const roll = vi.fn(miss);
  const victory = resolveTurn(first, 'prepare', roll);
  expect(victory).toMatchObject({ result: 'victory', enemyHp: 0, effects: {} });
  expect(roll).not.toHaveBeenCalled();
  const late = start('rogue', { harm: 2 }, 5, 3, { ...enemy, stats: { ...enemy.stats, initiative: 7 } });
  const after = resolveTurn(late, 'harm', miss);
  expect(after).toMatchObject({ enemyHp: 8, effects: { harm: { remaining: 2 } } });
  expect(resolveTurn(after, 'harm', miss)).toMatchObject({ enemyHp: 6, effects: { harm: { remaining: 2 } } });
});

test('Bind alters next round only and Prepare keeps its underlying bonus', () => {
  const rng = vi
    .fn()
    .mockImplementationOnce(() => 0.8)
    .mockImplementationOnce(() => 0.8)
    .mockImplementationOnce(miss)
    .mockImplementationOnce(miss)
    .mockImplementationOnce(miss)
    .mockImplementationOnce(miss)
    .mockImplementationOnce(() => 0.8)
    .mockImplementationOnce(() => 0.8)
    .mockImplementationOnce(() => 0.8)
    .mockImplementation(miss);
  const rogue = createBattle(5, { ...makeCheckpoint().character, classId: 'rogue' }, enemy, rng, 4, {
    bind: 2,
  });
  expect(rogue.turnOrder[0].combatant).toBe('enemy');
  expect(previewBind(rogue, 3)).toBeNull();
  expect(previewBind(rogue, 2)?.[0]).toMatchObject({ combatant: 'hero', successes: 2 });
  const bound = resolveTurn(rogue, 'bind', miss, 2);
  expect(bound.lastTurn?.[0]?.kind).toBe('attack');
  expect(bound.turnOrder).toEqual(previewBind(rogue, 2));
  const prepared = resolveTurn(bound, 'prepare', miss);
  expect(prepared.activeBind).toBe(0);
  expect(prepared.turnOrder.map(({ combatant, successes }) => [combatant, successes])).toEqual([
    ['hero', 3],
    ['enemy', 3],
  ]);
});

test('Bind floors successes, can renew for one round, and expires on defeat', () => {
  const battle = start('cleric', { bind: 2, aid: 1 }, 5, 1);
  const initial = resolveTurn(battle, 'bind', miss, 2);
  expect(initial.turnOrder[1].successes).toBe(0);
  expect(initial.initiative.enemy.successes).toBe(0);
  const renewed = resolveTurn(initial, 'bind', miss, 1);
  expect(renewed.activeBind).toBe(1);
  const result = resolveTurn(renewed, 'aid', scriptedFaces(8, 1, 1, 1, 1, 1, 1));
  expect(result).toMatchObject({ result: 'defeat', effects: {}, activeBind: 0 });
  expect(result.lastTurn?.[0]?.kind).toBe('affixCast');
});

test('lethal Harm awards normal XP, gold and gear once through the session', () => {
  const base = makeCheckpoint();
  const checkpoint = {
    ...base,
    equipment: { weapon: 'weapon:melee:cunning:4:rare:harm', armor: null } as const,
    character: { ...base.character, classId: 'wizard' as const },
    position: { x: 14, y: 15 },
  };
  const battle = transition({ kind: 'exploring', checkpoint }, { type: 'move', direction: 'right' }, miss);
  const roll = vi.fn(() => 0.99);
  const victory = transition(battle, { type: 'harm' }, miss, roll);
  expect(victory).toMatchObject({
    kind: 'victory',
    xpAwarded: 1,
    award: { encounterId: 'slime-1', loot: { gold: 1, gear: null } },
    checkpoint: { gold: '1', completedEncounterIds: ['slime-1'] },
  });
  expect(transition(victory, { type: 'harm' }, miss, roll)).toBe(victory);
  expect(roll).toHaveBeenCalledTimes(2);
});
