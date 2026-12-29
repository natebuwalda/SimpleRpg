import { expect, test } from 'vitest';
import { Battle } from '../src/game/battle';
import { classActions } from '../src/game/combat-actions';
import { transition } from '../src/game/session';
import type { GearLoadout } from '../src/game/gear';
import { makeCheckpoint } from './fixtures';

const miss = () => 0;
const hit = () => 0.75;
function archer(weapon: GearLoadout['weapon'] = 'weapon:ranged:resistance:1') {
  const checkpoint = makeCheckpoint();
  checkpoint.character = { ...checkpoint.character, classId: 'rogue', specialization: 'archer' };
  checkpoint.progression.level = 10;
  checkpoint.currentResources = 1;
  checkpoint.position = { x: 14, y: 15 };
  checkpoint.equipment = { weapon, armor: null };
  const fight = transition({ kind: 'exploring', checkpoint }, { type: 'move', direction: 'right' }, miss);
  if (fight.kind !== 'battle') throw Error('Expected battle');
  return fight.battle;
}
test('Archer trades the old Rogue actions for three ranged weapon skills', () => {
  const skills = ['takeCover', 'pinningShot', 'piercingShot'] as const;
  const battle = archer();
  expect(classActions(battle.baseCharacter)).toEqual(skills);
  const ready = new Battle(battle).resolveTurn('ranged', { rng: miss });
  for (const command of ['openingPrepare', 'prepare', 'exploit', 'mug'] as const)
    expect(new Battle(ready).canUse(command)).toBe(false);
  for (const weapon of [null, 'weapon:magic:resistance:1', 'weapon:melee:resistance:1'] as const) {
    const state = archer(weapon);
    const built = new Battle(state).resolveTurn(state.offense, { rng: miss });
    expect(new Battle(built).canUse(state.offense)).toBe(true);
    for (const command of skills) expect(new Battle(built).canUse(command)).toBe(false);
  }
});
test('Take Cover converts missed shots when acting second and enters Stealth', () => {
  const built = new Battle(archer()).resolveTurn('ranged', { rng: miss });
  const late = new Battle({ ...built, turnOrder: [built.initiative.enemy, built.initiative.hero] });
  expect(late.canUse('takeCover')).toBe(true);
  const covered = late.resolveTurn('takeCover', { rng: miss });
  expect(covered.classAction).toMatchObject({ stacks: 0n, currentResources: 2, stealthed: true });
});

function ready() {
  const state = archer();
  const start = new Battle(state);
  expect(start.canUse('takeCover')).toBe(false);
  expect(start.canUse('pinningShot')).toBe(false);
  expect(start.canUse('piercingShot')).toBe(false);
  const shot = start.resolveTurn('ranged', { rng: miss });
  return new Battle(shot).resolveTurn('takeCover', { rng: miss });
}
function oneSuccess() {
  let first = true;
  return () => {
    if (!first) return 0;
    first = false;
    return hit();
  };
}
test('Pinning Shot consumes two Resources and skips exactly one enemy action on Health damage', () => {
  const state = ready();
  const pinned = new Battle(state).resolveTurn('pinningShot', { rng: oneSuccess() });
  expect(pinned.lastTurn).toContainEqual({ kind: 'pinned' });
  expect(pinned.classAction).toMatchObject({ currentResources: 0, stealthed: false, stacks: 0n });
  expect(pinned.enemyHp).toBe(state.enemyHp - 1);
  expect(pinned.lastTurn).not.toContainEqual(expect.objectContaining({ attacker: 'enemy' }));
  const next = new Battle(pinned).resolveTurn('ranged', { rng: miss });
  expect(next.lastTurn).toContainEqual(expect.objectContaining({ attacker: 'enemy' }));
});
test('acting second leaves the pin pending until the following enemy turn', () => {
  const state = ready();
  const battle = {
    ...state,
    classAction: { ...state.classAction, stealthed: false },
    heroPools: { ...state.heroPools, attack: 1 },
    enemy: { ...state.enemy, stats: { ...state.enemy.stats, defense: 0 } },
  };
  const end = new Battle({
    ...battle,
    turnOrder: [state.initiative.enemy, state.initiative.hero],
  }).resolveTurn('pinningShot', { rng: hit });
  expect(end.classAction).toMatchObject({ pinned: true });
  expect(new Battle(end).resolveTurn('ranged', { rng: miss }).lastTurn).toContainEqual({ kind: 'pinned' });
});
test('Guarded absorbs either shot and prevents pinning. Misses spend Resources and break Stealth', () => {
  const state = ready();
  for (const command of ['pinningShot', 'piercingShot'] as const) {
    for (const rng of [miss, oneSuccess()]) {
      const result = new Battle({
        ...state,
        monsterEffects: { ...state.monsterEffects, guarded: true },
      }).resolveTurn(command, { rng });
      expect(result.classAction).toMatchObject({ currentResources: 0, stealthed: false, stacks: 0n });
      expect(result.enemyHp).toBe(state.enemyHp);
      expect(result.lastTurn).toContainEqual(expect.objectContaining({ attacker: 'enemy' }));
    }
  }
});
test('Piercing skips Defense dice even when a normal shot would be completely blocked', () => {
  const state = ready();
  const highDefense = {
    ...state,
    heroPools: { ...state.heroPools, attack: 1 },
    enemy: { ...state.enemy, stats: { ...state.enemy.stats, defense: 12 } },
  };
  const plain = new Battle(highDefense).resolveTurn('pinningShot', { rng: hit });
  expect(plain.enemyHp).toBe(state.enemyHp);
  const pierced = new Battle(highDefense).resolveTurn('piercingShot', { rng: hit });
  expect(pierced.enemyHp).toBe(state.enemyHp - 1);
});
