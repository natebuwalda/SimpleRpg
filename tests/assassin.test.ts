import { expect, test } from 'vitest';
import { Battle, createBattle } from '../src/game/battle';
import { classActions } from '../src/game/combat-actions';
import { transition } from '../src/game/session';
import { readGear, type GearLoadout } from '../src/game/gear';
import { makeCheckpoint } from './fixtures';

const miss = () => 0;
function opening(weapon: GearLoadout['weapon'] = 'weapon:melee:resistance:1') {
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
function assassin(weapon: GearLoadout['weapon'] = 'weapon:melee:resistance:1') {
  const state = opening(weapon);
  return createBattle({
    ...state,
    level: 10,
    currentResources: 2,
    weapon: { offense: state.offense, meleeWeapon: state.meleeWeapon, tier: readGear(weapon)?.tier },
    enemy: { ...state.enemy, stats: { ...state.enemy.stats, initiative: 50 } },
    rng: miss,
  });
}
test('Ambush follows opening turn order on tied rolls without spending Resources or raising initiative', () => {
  const first = opening();
  const second = assassin();
  for (const state of [first, second]) {
    expect(state.initiative.hero.successes).toBe(0);
    expect(state.initiative.enemy.successes).toBe(0);
    expect(state.classAction).toMatchObject({
      stealthed: state === first,
      currentResources: 2,
      openingPrepareAvailable: false,
    });
    expect(new Battle(state).canUse('openingPrepare')).toBe(false);
  }
  expect(first.turnOrder[0].combatant).toBe('hero');
  expect(second.turnOrder[0].combatant).toBe('enemy');
  const strike = new Battle(first).resolveTurn('melee', { rng: miss });
  expect(strike.classAction).toMatchObject({ stealthed: false, swarm: { blades: 1 } });
  const again = new Battle(strike).resolveTurn('melee', { rng: miss });
  expect(again.classAction).toMatchObject({ stealthed: false, swarm: { blades: 1 } });
});
function setup() {
  const built = new Battle(assassin()).resolveTurn('melee', { rng: miss });
  return new Battle({ ...built, turnOrder: [built.initiative.enemy, built.initiative.hero] }).resolveTurn(
    'shadowstep',
    { rng: miss },
  );
}
test('Shadowstep converts a missed Strike into Stealth even when acting second', () => {
  const state = assassin();
  expect(classActions(state.baseCharacter)).toEqual(['shadowstep', 'envenom', 'assassinate']);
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
    toxinTier: 3,
    currentResources: 3,
  });
  expect(new Battle(ready).canUse('assassinate')).toBe(true);
  const spent = new Battle(ready).resolveTurn('assassinate', { rng: miss });
  expect(spent.classAction).toMatchObject({ stacks: 0n, stealthed: false, currentResources: 1 });
  expect(new Battle(spent).canUse('assassinate')).toBe(false);
});
test('Stealth disappears on escape', () => {
  const escaped = new Battle(setup()).resolveTurn('run', { rng: miss });
  expect(escaped.classAction).toMatchObject({ stealthed: false, stacks: 0n });
});

test('Assassin requires a melee weapon, even on a vulnerable target', () => {
  for (const weapon of [null, 'weapon:ranged:resistance:1', 'weapon:magic:resistance:1'] as const) {
    const start = assassin(weapon);
    const built = new Battle(start).resolveTurn(start.offense, { rng: miss });
    const battle = new Battle({ ...built, activeBind: 1 });
    expect(battle.canUse('envenom')).toBe(false);
    expect(battle.canUse('shadowstep')).toBe(false);
    expect(battle.canUse('assassinate')).toBe(false);
  }
});

test('Envenom spends on a miss without adding stacks or granting Stealth', () => {
  const end = new Battle(assassin()).resolveTurn('envenom', { rng: miss });
  expect(end.effects.poison).toBeUndefined();
  expect(end.classAction).toMatchObject({ currentResources: 1, stacks: 0n, stealthed: false });
});
test('a blocked hit refreshes Poison, which bypasses Defense before detection and leaves Stealth intact', () => {
  const s = setup();
  const battle = new Battle({
    ...s,
    enemyHp: 50,
    enemy: { ...s.enemy, stats: { ...s.enemy.stats, defense: 100 } },
    effects: { poison: { stacks: 1, tier: 1, remaining: 1 }, harm: { tier: 1, remaining: 2 } },
    turnOrder: [s.initiative.hero, s.initiative.enemy],
  });
  const end = battle.resolveTurn('envenom', { rng: () => 0.75 });
  expect(end.effects).toMatchObject({ poison: { stacks: 2, tier: 3, remaining: 3 }, harm: { remaining: 1 } });
  expect(end.enemyHp).toBe(43);
  expect(end.classAction).toMatchObject({ currentResources: 2, stealthed: true, stacks: 0n });
  const spent = new Battle(end).resolveTurn('assassinate', { rng: miss });
  expect(spent.classAction).toMatchObject({ currentResources: 0, stealthed: true });
  expect(new Battle(spent).canUse('envenom')).toBe(false);
  expect(new Battle(spent).canUse('assassinate')).toBe(false);
  expect(new Battle(end).resolveTurn('run', { rng: miss }).effects).toEqual({});
});
test('Assassinate requires Stealth and checks vulnerability at attack time even on a miss', () => {
  const s = setup();
  for (const condition of [
    { activeBind: 1 },
    { effects: { harm: { tier: 1, remaining: 2 } } },
    { effects: { poison: { stacks: 1, tier: 3, remaining: 2 } } },
  ]) {
    expect(new Battle({ ...assassin(), ...condition }).canUse('assassinate')).toBe(false);
    const end = new Battle({ ...s, ...condition }).resolveTurn('assassinate', { rng: miss });
    expect(end.classAction).toMatchObject({ currentResources: 1, stealthed: true });
    expect(new Battle(end).canUse('assassinate')).toBe(false);
  }
  const end = new Battle({
    ...s,
    effects: { poison: { stacks: 1, tier: 3, remaining: 1 } },
    turnOrder: [s.initiative.enemy, s.initiative.hero],
  }).resolveTurn('assassinate', { rng: miss });
  expect(end.effects.poison).toBeUndefined();
  expect(end.classAction).toMatchObject({ stealthed: false });
});
test('Assassinate uses the normal weapon pool without a personal bonus', () => {
  const s = setup();
  for (const attack of [5, 1020]) {
    const end = new Battle({
      ...s,
      heroPools: { ...s.heroPools, attack },
      enemy: { ...s.enemy, stats: { ...s.enemy.stats, defense: 1024 } },
    }).resolveTurn('assassinate', { rng: () => 0.75 });
    const hit = end.lastTurn?.find((e) => e.kind === 'attack' && e.attacker === 'hero');
    expect(hit?.kind === 'attack' && hit.roll.attack.original.length).toBe(attack);
    expect(end.enemyHp).toBe(s.enemyHp);
  }
});

test('hidden attacks leave blades after rolling, even on misses. Visible attacks keep the swarm', () => {
  const start = assassin('weapon:melee:resistance:4');
  const built = new Battle(start).resolveTurn('melee', { rng: miss });
  const ready = new Battle(built).resolveTurn('shadowstep', { rng: miss });
  const first = new Battle(ready).resolveTurn('envenom', { rng: miss });
  expect(first.classAction).toMatchObject({ swarm: { tier: 4, blades: 1, envenomed: 1 }, stealthed: true });
  expect(first.lastTurn?.find((e) => e.kind === 'swarm')).toMatchObject({
    attacks: [],
    created: 'envenomed',
  });
  const second = new Battle(first).resolveTurn('melee', { rng: miss });
  expect(second.classAction).toMatchObject({ swarm: { blades: 2, envenomed: 1 }, stealthed: false });
  const visible = new Battle(second).resolveTurn('melee', { rng: miss });
  const volley = visible.lastTurn?.find((e) => e.kind === 'swarm');
  expect(volley?.attacks.map((r) => r.attack.original.length)).toEqual([4, 4]);
  expect(visible.classAction).toMatchObject({ swarm: { blades: 2, envenomed: 1 } });
  expect(new Battle(visible).resolveTurn('run', { rng: miss }).classAction).toMatchObject({
    swarm: { blades: 0, envenomed: 0 },
  });
});
test('Assassinate spends every blade against separate Defense rolls, including blocked poison applications', () => {
  const s = setup();
  if (s.classAction.kind !== 'exploit') throw Error();
  const end = new Battle({
    ...s,
    enemyHp: 100,
    enemy: { ...s.enemy, stats: { ...s.enemy.stats, defense: 100 } },
    classAction: { ...s.classAction, swarm: { tier: 4, blades: 3, envenomed: 2 } },
    turnOrder: [s.initiative.enemy, s.initiative.hero],
  }).resolveTurn('assassinate', { rng: () => 0.75 });
  const volley = end.lastTurn?.find((e) => e.kind === 'swarm');
  expect(volley).toMatchObject({ poisons: 2, consumed: true, created: null, damage: 0 });
  expect(volley?.attacks).toHaveLength(3);
  for (const r of volley?.attacks ?? []) {
    expect(r.attack.original.length).toBe(
      s.baseCharacter.attributes.prowess + s.baseCharacter.skills.stealth + 4,
    );
    expect(r.defense.original.length).toBe(100);
  }
  expect(end.classAction).toMatchObject({
    swarm: { blades: 0, envenomed: 0 },
    stealthed: false,
    currentResources: 1,
  });
  expect(end.effects.poison).toEqual({ stacks: 2, tier: 3, remaining: 4 });
});
