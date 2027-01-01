import { bossStats } from '../src/game/bosses';
import { expect, it } from 'vitest';
import { Battle, createBattle } from '../src/game/battle';
import { createStarterCharacter } from '../src/game/character';
import { withEnemies, selectTarget, opponents } from '../src/game/opponents';
import { createSlimeBattle } from './fixtures';
import { scriptedFaces } from './rolls';

const miss = () => 0;
function pair() {
  const base = createSlimeBattle(5, createStarterCharacter(), 1, miss);
  const rear = {
    ...base.enemy,
    row: 'back' as const,
    stats: { ...base.enemy.stats, initiative: 1, attack: 2 },
  };
  return withEnemies(base, [base.enemy, rear], miss);
}
it('validates a free selection and leaves hero effects in place', () => {
  const start = pair();
  expect(selectTarget(start, 1)).toBe(start);
  const caster = {
    ...start,
    offense: 'magic' as const,
    effects: { aid: { tier: 1, remaining: 2 }, harm: { tier: 2, remaining: 1 } },
  };
  const back = selectTarget(caster, 1);
  expect(back.enemy.row).toBe('back');
  expect(back.effects).toEqual({ aid: caster.effects.aid });
  expect(back.lastTurn).toBe(caster.lastTurn);
  expect(selectTarget(back, 99)).toBe(back);
  expect(selectTarget(back, 0).effects).toEqual(caster.effects);
});
it('queues both opponents once in initiative order regardless of selection', () => {
  const start = { ...pair(), offense: 'ranged' as const };
  for (const battle of [start, selectTarget(start, 1)]) {
    const after = new Battle(battle).resolveTurn('ranged', { rng: miss });
    expect(
      after.lastTurn?.filter((r) => r.kind === 'attack').map((r) => r.roll.attack.original.length),
    ).toEqual([after.heroPools.attack, 3, 2]);
  }
});
it('skips a defeated actor, exposes the survivor and ends only after both fall', () => {
  const start = pair();
  const after = new Battle(start).resolveTurn('melee', {
    rng: scriptedFaces(8, 8, 8, 8, 8, 1, 1, 1, 1, 1, 1, 1, 1, 1),
  });
  expect(after.result).toBe('active');
  expect(after.enemy.row).toBe('back');
  expect(after.lastTurn?.filter((r) => r.kind === 'attack')).toHaveLength(2);
  expect(selectTarget(after, 0)).toBe(after);
  expect(new Battle(after).resolveTurn('melee', { rng: scriptedFaces(8, 8, 8, 8, 8, 1, 1, 1) }).result).toBe(
    'victory',
  );
});
it('ticks poison and harm on their owner even after switching away', () => {
  const start = pair();
  start.effects = { poison: { tier: 1, remaining: 4, stacks: 2 }, harm: { tier: 1, remaining: 2 } };
  const other = selectTarget({ ...start, offense: 'magic' }, 1);
  const after = new Battle(other).resolveTurn('magic', { rng: miss });
  expect(after.enemyHp).toBe(3);
  expect(after.effects).toEqual({});
  expect(opponents(after).find((o) => o.id === 0)).toMatchObject({
    hp: 2,
    effects: { harm: { remaining: 1 }, poison: { remaining: 3 } },
  });
  expect(start.effects.harm?.remaining).toBe(2);
});

function split() {
  const start = createBattle({
    baseCharacter: createStarterCharacter(),
    heroHp: 5,
    enemy: { kind: 'boss', bossId: 'slymok', stats: bossStats('slymok', 1) },
    rng: miss,
  });
  const faces = [8, 8, 8, 8, 8, ...Array<number>(20).fill(1)];
  return new Battle({ ...start, enemyHp: 1 }).resolveTurn('melee', { rng: scriptedFaces(...faces) });
}
it('delays both children until next round and allows only one heal, even across target changes', () => {
  const start = split();
  expect(start.result).toBe('active');
  expect(start.lastTurn?.map((r) => r.kind)).toEqual(['attack', 'split']);
  const injured = { ...start, offense: 'ranged' as const, enemyHp: 1 };
  const after = new Battle(selectTarget(injured, 1)).resolveTurn('ranged', { rng: miss });
  expect(after.lastTurn?.at(-1)).toMatchObject({ kind: 'mendSly' });
  const front = selectTarget(after, 0);
  expect(front.enemyHp).toBe(2);
  const later = new Battle(front).resolveTurn('ranged', { rng: miss });
  expect(later.enemyHp).toBe(2);
  expect(later.lastTurn?.at(-1)).toMatchObject({ kind: 'attack', opponent: 'Mok' });
});
it('keeps Sly healthy after skipping a defeated Mok at the end of the queue', () => {
  const start = selectTarget({ ...split(), offense: 'magic' }, 1);
  const after = new Battle(start).resolveTurn('magic', {
    rng: scriptedFaces(8, 8, 8, 8, 8, ...Array<number>(15).fill(1)),
  });
  expect(after).toMatchObject({ result: 'active', enemy: { child: 'Sly' }, enemyHp: 3 });
  expect(after.lastTurn?.at(-1)).toMatchObject({ opponent: 'Sly', attacker: 'enemy' });
});

it('rechecks a hidden Assassin’s reach and keeps Exploits with their target', () => {
  const hidden = {
    ...split(),
    classAction: {
      kind: 'exploit' as const,
      path: 'assassin' as const,
      stealthed: true,
      stealthPool: 4,
      stacks: 3n,
      currentResources: 1,
      maxResources: 3,
      openingPrepareAvailable: false,
    },
  };
  const back = selectTarget(hidden, 1);
  expect(back.classAction).toMatchObject({ stacks: 0n });
  const after = new Battle(back).resolveTurn('melee', { rng: miss });
  expect(after.enemy).toMatchObject({ child: 'Sly' });
  expect(after.classAction).toMatchObject({ stacks: 3n, stealthed: false });
  expect(opponents(after).find((o) => o.id === 1)?.stacks).toBe(1n);
  expect(selectTarget(after, 1)).toBe(after);
});
it('holds Rage recovery until the last split enemy falls', () => {
  const start = split();
  const rage = {
    ...start,
    classAction: {
      kind: 'momentum' as const,
      path: 'berserker' as const,
      stacks: 2n,
      currentResources: 2,
      maxResources: 3,
      debt: 2,
    },
  };
  const kill = () => scriptedFaces(8, 8, 8, 8, 8, ...Array<number>(35).fill(1));
  const survivor = new Battle(rage).resolveTurn('frenzy', { rng: kill() });
  expect(survivor.enemyHp).toBeGreaterThan(0);
  expect(survivor.classAction).toMatchObject({ debt: 2 });
  const recovery = new Battle(survivor).resolveTurn('frenzy', { rng: kill() });
  expect(recovery).toMatchObject({ enemyHp: 0, result: 'active' });
  expect(new Battle(recovery).resolveTurn('acceptPain', { rng: miss }).result).toBe('victory');
});
