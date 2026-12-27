import { expect, test, vi } from 'vitest';
import { Battle, createBattle } from '../src/game/battle';
import type { GearActionTiers } from '../src/game/affixes';
import type { ClassId } from '../src/game/combat-actions';
import { scriptedFaces } from './rolls';
import { transition } from '../src/game/session';
import { makeCheckpoint } from './fixtures';

const miss = () => 0;
const enemy = { species: 'slime' as const, stats: { maxHp: 8, attack: 3, defense: 4, initiative: 3, xp: 1 } };
const start = (classId: ClassId, actions: GearActionTiers, balance = 3, hp = 1, target = enemy) =>
  createBattle({
    heroHp: hp,
    baseCharacter: { ...makeCheckpoint().character, classId },
    enemy: target,
    rng: miss,
    currentResources: balance,
    gearActions: actions,
  });

test('Aid spends its tier and heals twice on later turns, capped at maximum', () => {
  const battle = start('rogue', { aid: 3 });
  expect(new Battle(battle).canUse('harm')).toBe(false);
  const cast = new Battle(battle).resolveTurn('aid', { rng: miss });
  expect(cast).toMatchObject({
    heroHp: 1,
    classAction: { currentResources: 0 },
    effects: { aid: { remaining: 2 } },
  });
  expect(new Battle(cast).heroStart.hp).toBe(4);
  const once = new Battle(cast).resolveTurn('melee', { rng: miss });
  expect(once).toMatchObject({ heroHp: 4, effects: { aid: { remaining: 1 } } });
  const twice = new Battle(once).resolveTurn('melee', { rng: miss });
  expect(twice.heroHp).toBe(5);
  expect(twice.effects.aid).toBeUndefined();
  expect(new Battle(twice).resolveTurn('melee', { rng: miss }).lastTurn?.[0]?.kind).toBe('attack');
});

test('Growth funds a later spend, refreshes and honors Wizard reservations and full Devotion', () => {
  const character = makeCheckpoint().character;
  const wizard = createBattle({
    heroHp: 1,
    enemy,
    rng: miss,
    gearActions: { growth: 3, harm: 1 },
    baseCharacter: { ...character, classId: 'wizard', skills: { ...character.skills, arcana: 2 } },
  });
  const shield = new Battle(wizard).resolveTurn('study', { rng: miss, amount: 5 });
  const growth = new Battle(shield).resolveTurn('growth', { rng: miss });
  expect(new Battle(growth).heroStart.currentResources).toBe(0);
  expect(new Battle(growth).canUse('harm')).toBe(false);
  const released = new Battle(growth).resolveTurn('study', { rng: miss });
  expect(released.classAction.currentResources).toBe(5);
  expect(new Battle(released).resolveTurn('growth', { rng: miss }).effects.growth?.remaining).toBe(3);

  const cleric = new Battle(start('cleric', { growth: 2, harm: 1 }, 0)).resolveTurn('growth', { rng: miss });
  expect(new Battle(cleric).heroStart.currentResources).toBe(1);
  expect(new Battle(cleric).canUse('harm')).toBe(true);
  const harm = new Battle(cleric).resolveTurn('harm', { rng: miss });
  expect(harm.classAction.currentResources).toBe(0);
  const full = new Battle(start('cleric', { growth: 1 }, 4)).resolveTurn('growth', { rng: miss });
  expect(new Battle(full).canUse('smite')).toBe(false);
  const fled = new Battle(full).resolveTurn('run', { rng: miss });
  expect(fled).toMatchObject({ result: 'escaped', classAction: { currentResources: 5 }, effects: {} });
});

test('Harm ticks before the target acts, including before Rogue Stealth rolls', () => {
  const rogue = start('rogue', { harm: 2 }, 4, 3, { ...enemy, stats: { ...enemy.stats, maxHp: 4 } });
  const prepared = new Battle(rogue).resolveTurn('openingPrepare', { rng: miss });
  const first = new Battle(prepared).resolveTurn('harm', { rng: miss });
  expect(first).toMatchObject({ enemyHp: 2, effects: { harm: { remaining: 1 } } });
  expect(first.lastTurn?.map((entry) => entry.kind).slice(0, 3)).toEqual([
    'affixCast',
    'affixTick',
    'stealth',
  ]);
  const roll = vi.fn(miss);
  const victory = new Battle(first).resolveTurn('prepare', { rng: roll });
  expect(victory).toMatchObject({ result: 'victory', enemyHp: 0, effects: {} });
  expect(roll).not.toHaveBeenCalled();
  const late = start('rogue', { harm: 2 }, 5, 3, { ...enemy, stats: { ...enemy.stats, initiative: 7 } });
  const after = new Battle(late).resolveTurn('harm', { rng: miss });
  expect(after).toMatchObject({ enemyHp: 8, effects: { harm: { remaining: 2 } } });
  expect(new Battle(after).resolveTurn('harm', { rng: miss })).toMatchObject({
    enemyHp: 6,
    effects: { harm: { remaining: 2 } },
  });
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
  const rogue = createBattle({
    heroHp: 5,
    baseCharacter: { ...makeCheckpoint().character, classId: 'rogue' },
    enemy,
    rng,
    currentResources: 4,
    gearActions: {
      bind: 2,
    },
  });
  expect(rogue.turnOrder[0].combatant).toBe('enemy');
  expect(new Battle(rogue).previewBind(3)).toBeNull();
  expect(new Battle(rogue).previewBind(2)?.[0]).toMatchObject({ combatant: 'hero', successes: 2 });
  const bound = new Battle(rogue).resolveTurn('bind', { rng: miss, amount: 2 });
  expect(bound.lastTurn?.[0]?.kind).toBe('attack');
  expect(bound.turnOrder).toEqual(new Battle(rogue).previewBind(2));
  const prepared = new Battle(bound).resolveTurn('prepare', { rng: miss });
  expect(prepared.activeBind).toBe(0);
  expect(prepared.turnOrder.map(({ combatant, successes }) => [combatant, successes])).toEqual([
    ['hero', 3],
    ['enemy', 3],
  ]);
});

test('Bind floors successes, can renew for one round, and expires on defeat', () => {
  const battle = start('cleric', { bind: 2, aid: 1 }, 5, 1);
  const initial = new Battle(battle).resolveTurn('bind', { rng: miss, amount: 2 });
  expect(initial.turnOrder[1].successes).toBe(0);
  expect(initial.initiative.enemy.successes).toBe(0);
  const renewed = new Battle(initial).resolveTurn('bind', { rng: miss, amount: 1 });
  expect(renewed.activeBind).toBe(1);
  const result = new Battle(renewed).resolveTurn('aid', { rng: scriptedFaces(8, 1, 1, 1, 1, 1, 1) });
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
