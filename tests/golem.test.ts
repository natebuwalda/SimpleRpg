import { test, expect } from 'vitest';
import { createBattle, Battle } from '../src/game/battle';
import { opponents, selectTarget } from '../src/game/opponents';
import { createStarterCharacter } from '../src/game/character';
import { bossStats } from '../src/game/bosses';
import type { BattleState } from '../src/game/types';
const miss = () => 0;
function golem(hp: number) {
  const s = createBattle({
    baseCharacter: createStarterCharacter(),
    heroHp: 5,
    enemy: { kind: 'boss', bossId: 'flesh-golem', stats: bossStats('flesh-golem', 4) },
    rng: miss,
  });
  return { ...s, enemyHp: hp, heroPools: { ...s.heroPools, attack: 10 } };
}
function step(s: BattleState, n = 0) {
  return new Battle(s).resolveTurn('melee', { rng: () => (n-- > 0 ? 0.8 : 0) });
}
const health = (s: BattleState) =>
  opponents(s)
    .filter((o) => o.hp)
    .map((o) => o.hp);
test('the first arm acts independently starting next round and both are reachable in melee', () => {
  expect(step(golem(13)).formation).toBeUndefined();
  const s = step(golem(12));
  expect(health(s)).toEqual([12, 3]);
  expect(selectTarget(s, 1).enemyHp).toBe(3);
  const round = step(s);
  const attacks = round.lastTurn?.flatMap((e) =>
    e.kind === 'attack' && e.attacker === 'enemy' ? [e.roll.attack.original.length] : [],
  );
  expect(attacks).toEqual([5, 5]);
  expect(health(step({ ...round, enemyHp: 4 }))).toEqual([4, 3, 3]);
});
test('destroying the left arm prevents reattachment and it stays gone in the final phase', () => {
  const s = step(selectTarget(step(golem(12)), 1), 3);
  expect(s.result).toBe('active');
  expect(health(s)).toEqual([12]);
  const prep = step({ ...s, enemyHp: 8 });
  const healed = step(prep);
  expect(health(healed)).toEqual([13]);
  const final = step({ ...healed, enemyHp: 4 });
  expect(health(final)).toEqual([4, 3]);
  expect(selectTarget(final, 2).enemyHp).toBe(3);
});
test('Stitch Flesh restores a living arm and bonus Health once, then both arms detach', () => {
  const prep = step(golem(7));
  const healed = step(selectTarget(prep, 1));
  expect(health(healed)).toEqual([17]);
  expect(healed.formation).toBeUndefined();
  expect(healed.lastTurn).toContainEqual(expect.objectContaining({ kind: 'reattach' }));
  const final = step({ ...healed, enemyHp: 4 });
  expect(health(final)).toEqual([4, 3, 3]);
  expect(step(final).lastTurn).toContainEqual(expect.objectContaining({ kind: 'headbutt' }));
  expect(health(prep)).toEqual([7, 3]);
});
test('crossing both thresholds never lets Stitch reclaim arms in Falling Apart', () => {
  const final = step(golem(4));
  expect(health(step(final))).toEqual([9, 3, 3]);
  const win = step(final, 4);
  expect(win.result).toBe('victory');
  expect(win.formation).toBeUndefined();
  expect(win.enemyHp).toBe(0);
});
test('an interrupt on the torso leaves the detached arm alive', () => {
  const s = step(step(golem(8)), 3);
  expect(health(s)).toEqual([5, 3]);
  expect(s.lastTurn).toContainEqual(expect.objectContaining({ kind: 'bossStitchInterrupted' }));
});

test('running with a limb selected still identifies the boss encounter', () => {
  const s = selectTarget(step(golem(12)), 1);
  const escape = new Battle(s).resolveTurn('run', { rng: miss });
  expect(escape.result).toBe('escaped');
  expect(escape.formation?.encounter).toMatchObject({ bossId: 'flesh-golem' });
});
test('lethal Harm on the torso ends the fight while an arm is selected', () => {
  const s = selectTarget({ ...step(golem(4)), effects: { harm: { tier: 4, remaining: 1 } } }, 2);
  const end = step(s);
  expect(end.result).toBe('victory');
  expect(end.enemy).toMatchObject({ bossId: 'flesh-golem' });
  expect(end.formation).toBeUndefined();
});

test('reattaching the targeted arm restores torso initiative and Rogue stacks', () => {
  const base = golem(7);
  const rogue = createBattle({
    heroHp: 5,
    baseCharacter: { ...createStarterCharacter(), classId: 'rogue' },
    enemy: base.enemy,
    rng: miss,
  });
  const prep = step({ ...rogue, enemyHp: 7 });
  const arm = selectTarget(prep, 1);
  if (!arm.formation || arm.classAction.kind !== 'exploit') throw Error();
  const body = arm.formation.others.at(0)!;
  body.initiative = { ...body.initiative, successes: 2 };
  body.stacks = 3n;
  // The faster torso reattaches first. The Rogue then strikes it, adding one stack.
  const healed = step(arm);
  expect(healed.initiative.enemy.successes).toBe(2);
  expect(healed.classAction).toMatchObject({ stacks: 4n });
});
