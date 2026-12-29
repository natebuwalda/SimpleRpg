import { createCheckpoint, generateWorld } from '../src/game/world';
import { searchOnApproach } from '../src/game/secret-room';
import { discoverMapTrap } from '../src/game/map-features';
import { expect, test } from 'vitest';
import { Battle } from '../src/game/battle';
import { transition } from '../src/game/session';
import { makeCheckpoint } from './fixtures';
import type { GearLoadout } from '../src/game/gear';
import { createOffer } from '../src/game/expedition';
const miss = () => 0;
function scout(weapon: GearLoadout['weapon'] = 'weapon:melee:resistance:1', rng = miss) {
  const checkpoint = makeCheckpoint();
  checkpoint.character = { ...checkpoint.character, classId: 'rogue', specialization: 'scout' };
  checkpoint.progression.level = 10;
  checkpoint.currentResources = 1;
  checkpoint.position = { x: 14, y: 15 };
  checkpoint.equipment = { weapon, armor: null };
  const fight = transition({ kind: 'exploring', checkpoint }, { type: 'move', direction: 'right' }, rng);
  if (fight.kind !== 'battle') throw Error('Expected battle');
  return fight.battle;
}
test('free form changes preserve stealth, turn order, ongoing effects and rolls', () => {
  const built = new Battle(scout()).resolveTurn('melee', { rng: miss });
  const hidden = new Battle(built).resolveTurn('prowl', { rng: miss });
  expect(hidden.classAction).toMatchObject({ stacks: 0n, currentResources: 2, stealthed: true });
  const state = { ...hidden, effects: { aid: { tier: 2, remaining: 2 } } };
  const rng = () => {
    throw Error('Free actions must not roll');
  };
  const wolf = new Battle(state).resolveTurn('wolfForm', { rng });
  expect(wolf).toEqual({ ...state, classAction: { ...state.classAction, wolf: true } });
  expect(new Battle(wolf).resolveTurn('humanForm', { rng })).toEqual(state);
});
test('only Scouts with a Melee weapon can become wolves', () => {
  for (const weapon of [null, 'weapon:magic:resistance:1', 'weapon:ranged:resistance:1'] as const) {
    const battle = new Battle(scout(weapon));
    expect(battle.canUse('wolfForm')).toBe(false);
    expect(battle.canUse('bite')).toBe(false);
  }
  const human = new Battle(scout());
  for (const action of ['openingPrepare', 'exploit', 'prepare', 'mug', 'bite', 'prowl', 'humanForm'] as const)
    expect(human.canUse(action)).toBe(false);
});
test('Wild Senses adds two discovery dice and successful reconnaissance grants one opening stack', () => {
  const hero = scout().baseCharacter;
  expect(createOffer(hero, miss).discovery.original.length).toBe(
    hero.attributes.cunning + hero.skills.navigation + 2,
  );
  expect(scout().classAction).toMatchObject({ stacks: 0n });
  const detected = scout(undefined, () => 0.75);
  expect(detected.classAction).toMatchObject({ stacks: 1n });
});

test('Bite spends stacks first on a miss, then Resources, and returns automatically', () => {
  const human = new Battle(scout()).resolveTurn('melee', { rng: miss });
  const wolf = new Battle(human).resolveTurn('wolfForm', { rng: miss });
  const first = new Battle(wolf).resolveTurn('bite', { rng: miss });
  expect(first.classAction).toMatchObject({ wolf: true, stacks: 0n, currentResources: 1 });
  const spent = new Battle(first).resolveTurn('bite', { rng: miss });
  expect(spent.classAction).toMatchObject({ wolf: false, stacks: 0n, currentResources: 0 });
  expect(new Battle(spent).canUse('wolfForm')).toBe(false);
  expect(new Battle(spent).canUse('melee')).toBe(true);
});
test('Wolf attacks use Melee plus Bite and Stealth dice. Human commands wait for reversion', () => {
  const strike = new Battle(scout()).resolveTurn('melee', { rng: miss });
  const hidden = new Battle(strike).resolveTurn('prowl', { rng: miss });
  const wolf = new Battle(hidden).resolveTurn('wolfForm', { rng: miss });
  const battle = new Battle({ ...wolf, gearActions: { growth: 1 } });
  for (const command of ['run', 'growth', 'melee', 'prowl', 'wolfForm'] as const)
    expect(battle.canUse(command)).toBe(false);
  expect(battle.itemUnavailableReason('health-potion:common:1')).toMatch(/Human/);
  const end = battle.resolveTurn('bite', { rng: miss });
  const attack = end.lastTurn?.find((entry) => entry.kind === 'attack' && entry.attacker === 'hero');
  expect(attack?.kind === 'attack' && attack.roll.attack.original.length).toBe(wolf.heroPools.attack + 4);
  expect(end.classAction).toMatchObject({ stealthed: false, stacks: 0n, currentResources: 1 });
});
test('blocked attacks can slow with Pounce but cannot inflict Savage Bite Harm', () => {
  const wolf = new Battle(scout()).resolveTurn('wolfForm', { rng: miss });
  const battle = new Battle({
    ...wolf,
    enemy: { ...wolf.enemy, stats: { ...wolf.enemy.stats, defense: 20 } },
  });
  for (const rng of [miss, () => 0.75]) {
    const savage = battle.resolveTurn('savageBite', { rng });
    const pounce = battle.resolveTurn('pounce', { rng });
    expect(pounce.activeBind).toBe(rng === miss ? 0 : 1);
    expect(savage.effects.harm).toBeUndefined();
    expect(savage.enemyHp).toBe(wolf.enemyHp);
    expect(pounce.classAction).toMatchObject({ wolf: false, currentResources: 0 });
  }
});

test('Wild Senses helps both hidden entrances and trap detection', () => {
  const hero = scout().baseCharacter;
  const cp = createCheckpoint(generateWorld(miss), hero, miss);
  cp.character = hero;
  cp.progression.level = 10;
  cp.equipment = { weapon: null, armor: null };
  const dice = hero.attributes.cunning + hero.skills.navigation + 2;
  for (const room of [cp.world.secretRoom!, cp.world.sanctuary!]) {
    const search = searchOnApproach({ ...cp, position: room.approach });
    expect((room === cp.world.secretRoom ? search.secretSearch : search.sanctuarySearch)?.dice).toBe(dice);
  }
  const trapped = discoverMapTrap({
    ...cp,
    world: {
      ...cp.world,
      features: {
        chest: { position: cp.position, seed: 1 },
        trap: { position: cp.position, seed: 1, tier: 1, kind: 'chest' },
      },
    },
    mapFeatures: { trapSpent: false, trapDetected: false, chestOpened: false, checkedPairs: [] },
  });
  expect(trapped.mapFeatures?.checkedPairs[0]?.detection).toBe(hero.skills.detection + 2);
});

test('Savage Bite checks Health damage after Guarded', () => {
  const wolf = new Battle(scout()).resolveTurn('wolfForm', { rng: miss });
  for (const guarded of [true, false]) {
    let dice = 1;
    const end = new Battle({ ...wolf, monsterEffects: { ...wolf.monsterEffects, guarded } }).resolveTurn(
      'savageBite',
      { rng: () => (dice-- > 0 ? 0.75 : 0) },
    );
    expect(end.effects.harm?.tier).toBe(guarded ? undefined : 1);
    expect(end.enemyHp).toBe(wolf.enemyHp - (guarded ? 0 : 2));
  }
});
test('Pounce needs a strict initiative lead, including reductions from a prior Pounce', () => {
  const state = scout();
  const hero = { ...state.initiative.hero, successes: 1 },
    enemy = { ...state.initiative.enemy, successes: 1 };
  const wolf = new Battle({
    ...state,
    initiative: { hero, enemy },
    turnOrder: [hero, enemy],
    classAction: { ...state.classAction, currentResources: 2 },
  }).resolveTurn('wolfForm', { rng: miss });
  let dice = 1;
  const first = new Battle(wolf).resolveTurn('pounce', { rng: () => (dice-- > 0 ? 0.75 : 0) });
  expect(first.lastTurn).toContainEqual(expect.objectContaining({ kind: 'wolfAttack', extraDice: 0 }));
  expect(first.turnOrder[1].successes).toBe(0);
  const second = new Battle(first).resolveTurn('pounce', { rng: miss });
  expect(second.lastTurn).toContainEqual(expect.objectContaining({ kind: 'wolfAttack', extraDice: 4 }));
  const attack = second.lastTurn?.find((e) => e.kind === 'attack' && e.attacker === 'hero');
  expect(attack?.kind === 'attack' && attack.roll.attack.original.length).toBe(state.heroPools.attack + 4);
});
