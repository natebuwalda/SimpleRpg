import { expect, test } from 'vitest';
import { Battle } from '../src/game/battle';
import { classActions } from '../src/game/combat-actions';
import { transition } from '../src/game/session';
import type { GearLoadout } from '../src/game/gear';
import { makeCheckpoint } from './fixtures';

const miss = () => 0;
function assassin(weapon: GearLoadout['weapon'] = 'weapon:melee:resistance:1') {
  const checkpoint = makeCheckpoint();
  checkpoint.character = { ...checkpoint.character, classId: 'rogue', specialization: 'assassin' };
  checkpoint.progression.level = 10;
  checkpoint.currentResources = 2;
  checkpoint.position = { x: 14, y: 15 };
  checkpoint.equipment = { weapon, armor: null };
  const fight = transition({ kind: 'exploring', checkpoint }, { type: 'move', direction: 'right' }, miss);
  if (fight.kind !== 'battle') throw Error('Expected battle');
  return fight.battle;
}
function setup() {
  const built = new Battle(assassin()).resolveTurn('melee', { rng: miss });
  return new Battle({ ...built, turnOrder: [built.initiative.enemy, built.initiative.hero] }).resolveTurn(
    'shadowstep',
    { rng: miss },
  );
}
test('Shadowstep converts a missed Strike into Stealth and Exposed even when acting second', () => {
  const state = assassin();
  expect(classActions(state.baseCharacter)).toEqual(['shadowstep', 'assassinate']);
  for (const command of [
    'openingPrepare',
    'prepare',
    'exploit',
    'mug',
    'takeCover',
    'shadowstep',
    'assassinate',
  ] as const)
    expect(new Battle(state).canUse(command)).toBe(false);
  const ready = setup();
  expect(ready.classAction).toMatchObject({
    stacks: 0n,
    stealthed: true,
    exposed: true,
    currentResources: 3,
  });
  expect(new Battle(ready).canUse('assassinate')).toBe(true);
  const spent = new Battle(ready).resolveTurn('assassinate', { rng: miss });
  expect(spent.classAction).toMatchObject({ stacks: 0n, stealthed: false, exposed: false });
  expect(new Battle(spent).canUse('assassinate')).toBe(false);
});
test('Exposed disappears on escape', () => {
  const escaped = new Battle(setup()).resolveTurn('run', { rng: miss });
  expect(escaped.classAction).toMatchObject({ exposed: false, stealthed: false, stacks: 0n });
});

test('Assassin requires a melee weapon, even on a vulnerable target', () => {
  for (const weapon of [null, 'weapon:ranged:resistance:1', 'weapon:magic:resistance:1'] as const) {
    const start = assassin(weapon);
    const built = new Battle(start).resolveTurn(start.offense, { rng: miss });
    const battle = new Battle({ ...built, activeBind: 1 });
    expect(battle.canUse('shadowstep')).toBe(false);
    expect(battle.canUse('assassinate')).toBe(false);
  }
});
test('Bind or Harm at selection opens Assassinate without Shadowstep, including a final Harm tick when acting second', () => {
  const start = assassin();
  for (const condition of [{ activeBind: 1 }, { effects: { harm: { tier: 1, remaining: 1 } } }]) {
    const battle = new Battle({
      ...start,
      ...condition,
      turnOrder: [start.initiative.enemy, start.initiative.hero],
    });
    expect(battle.canUse('assassinate')).toBe(true);
    const end = battle.resolveTurn('assassinate', { rng: miss });
    const attack = end.lastTurn?.find((entry) => entry.kind === 'attack' && entry.attacker === 'hero');
    expect(attack?.kind === 'attack' && attack.roll.attack.original.length).toBe(start.heroPools.attack + 4);
    expect(end.classAction).toMatchObject({ currentResources: 0, stealthed: false, stacks: 0n });
    expect(end.effects.harm).toBeUndefined();
    expect(end.activeBind).toBe(0);
  }
});
test('Assassinate rolls the boosted pool against Defense and respects the 1024-die cap', () => {
  const state = setup();
  for (const resources of [3, 600]) {
    const attackState = {
      ...state,
      classAction: { ...state.classAction, currentResources: resources, maxResources: resources },
      enemy: { ...state.enemy, stats: { ...state.enemy.stats, defense: 1024 } },
    };
    const end = new Battle(attackState).resolveTurn('assassinate', { rng: () => 0.75 });
    const attack = end.lastTurn?.find((entry) => entry.kind === 'attack' && entry.attacker === 'hero');
    expect(attack?.kind === 'attack' && attack.roll.attack.original.length).toBe(
      Math.min(1024, state.heroPools.attack + 2 * resources),
    );
    expect(end.enemyHp).toBe(state.enemyHp);
    expect(end.classAction.currentResources).toBe(0);
    expect(new Battle({ ...end, activeBind: 1 }).canUse('assassinate')).toBe(false);
  }
});
