import { expect, test } from 'vitest';
import { selectTarget, opponents } from '../src/game/opponents';
import { Battle, createBattle } from '../src/game/battle';
import { bossCombatPools, nextBossAction } from '../src/game/boss-combat';
import { bossStats, type BossId } from '../src/game/bosses';
import { createStarterCharacter } from '../src/game/character';
import { transition } from '../src/game/session';
import { makeCheckpoint } from './fixtures';

const hero = createStarterCharacter();
const enemy = { kind: 'boss' as const, bossId: 'dire-boar' as const, stats: bossStats('dire-boar', 4) };
const miss = () => 0;
function against(bossId: BossId, character = hero) {
  return createBattle({
    heroHp: 5,
    baseCharacter: character,
    enemy: { kind: 'boss', bossId, stats: bossStats(bossId, 4) },
    rng: miss,
  });
}

test('Slymok changes its Defense for one actual hero action before returning to Attack', () => {
  const start = against('slymok');
  expect(start.enemy.stats).toEqual({ maxHp: 8, attack: 4, defense: 3, initiative: 3, xp: 1 });
  expect(nextBossAction(start)).toBe('attack');
  const first = new Battle(start).resolveTurn('melee', { rng: miss });
  expect(nextBossAction(first)).toBe('puffUp');
  const puffed = new Battle(first).resolveTurn('melee', { rng: miss });
  expect(nextBossAction(puffed)).toBe('deflate');
  expect(bossCombatPools(puffed).defense).toBe(5);
  expect(new Battle(puffed).resolveTurn('nuke', { rng: miss })).toBe(puffed);
  const deflated = new Battle(puffed).resolveTurn('melee', { rng: miss });
  expect(
    deflated.lastTurn?.find((entry) => entry.kind === 'attack' && entry.attacker === 'hero'),
  ).toMatchObject({ roll: { defense: { original: Array(5).fill(1) } } });
  expect(bossCombatPools(deflated).defense).toBe(1);
  expect(nextBossAction(deflated)).toBe('attack');
  const reset = new Battle(deflated).resolveTurn('momentum', { rng: miss });
  expect(bossCombatPools(reset).defense).toBe(3);
  expect(nextBossAction(reset)).toBe('puffUp');
});

test('Stealth skips Slymok’s queued Puff Up', () => {
  const rogue = { ...hero, classId: 'rogue' as const };
  const started = new Battle(against('slymok', rogue)).resolveTurn('melee', { rng: miss });
  let draw = 0;
  const hidden = new Battle(started).resolveTurn('prepare', { rng: () => (draw++ === 0 ? 0.8 : 0) });
  expect(nextBossAction(hidden)).toBe('puffUp');
  expect(bossCombatPools(hidden).defense).toBe(3);
});

test('Slymok can replace Puff Up with Deflate before the hero acts when Bind expires', () => {
  const start = against('slymok');
  const bound = {
    ...start,
    bossTurns: 1,
    activeBind: 1,
    initiative: { ...start.initiative, enemy: { ...start.initiative.enemy, successes: 1 } },
  };
  const puffed = new Battle(bound).resolveTurn('melee', { rng: miss });
  expect(puffed.turnOrder[0].combatant).toBe('enemy');
  expect(bossCombatPools(puffed).defense).toBe(5);
  expect(nextBossAction(puffed)).toBe('deflate');
  const deflated = new Battle(puffed).resolveTurn('melee', { rng: miss });
  expect(
    deflated.lastTurn?.find((entry) => entry.kind === 'attack' && entry.attacker === 'hero'),
  ).toMatchObject({ roll: { defense: { original: [1] } } });
  expect(bossCombatPools(deflated).defense).toBe(3);
});

test('the Flesh Golem delays a threshold crossed by Harm and counts Harm toward the interrupt', () => {
  const start = { ...against('flesh-golem'), enemyHp: 9, effects: { harm: { tier: 2, remaining: 2 } } };
  const crossed = new Battle(start).resolveTurn('melee', { rng: miss });
  expect(nextBossAction(crossed)).toBe('stitchPrep');
  expect(crossed.lastTurn?.some((entry) => entry.kind === 'attack' && entry.attacker === 'enemy')).toBe(true);
  const ready = new Battle(crossed).resolveTurn('melee', { rng: miss });
  expect(nextBossAction(ready)).toBe('stitchHeal');
  expect(ready.bossEffects.stitchDamage).toBe(0);
  const attempt = { ...ready, effects: { harm: { tier: 2, remaining: 1 } } };
  const blocked = new Battle(attempt).resolveTurn('melee', { rng: () => 0 });
  expect(blocked.enemyHp).toBe(13);
  expect(nextBossAction(blocked)).toBe('attack');
  const interrupted = new Battle({
    ...attempt,
    bossEffects: { ...attempt.bossEffects, stitchDamage: 1 },
  }).resolveTurn('melee', { rng: miss });
  expect(interrupted.enemyHp).toBe(3);
  expect(interrupted.lastTurn?.some((entry) => entry.kind === 'attack' && entry.attacker === 'enemy')).toBe(
    true,
  );
  expect(nextBossAction(interrupted)).toBe('attack');
  const nearFull = new Battle({ ...ready, enemyHp: 16 }).resolveTurn('melee', { rng: miss });
  expect(nearFull.enemyHp).toBe(17);
});

test('Murk reduces only the next basic attack, and Maul alternates with Recover', () => {
  const dragon = against('black-dragon');
  const murk = new Battle(new Battle(dragon).resolveTurn('melee', { rng: miss })).resolveTurn('melee', {
    rng: miss,
  });
  expect(murk.bossEffects.fog).toBe(true);
  const cleared = new Battle(murk).resolveTurn('melee', { rng: miss });
  expect(
    cleared.lastTurn?.find((entry) => entry.kind === 'attack' && entry.attacker === 'hero'),
  ).toMatchObject({ roll: { attack: { original: Array(dragon.heroPools.attack - 2).fill(1) } } });
  expect(cleared.bossEffects.fog).toBe(false);
  const bear = against('cave-bear');
  expect(nextBossAction(bear)).toBe('maul');
  const mauled = new Battle(bear).resolveTurn('melee', { rng: miss });
  expect(
    mauled.lastTurn?.find((entry) => entry.kind === 'attack' && entry.attacker === 'enemy'),
  ).toMatchObject({ roll: { attack: { original: Array(9).fill(1) } } });
  expect(nextBossAction(mauled)).toBe('recover');
  expect(
    new Battle(mauled)
      .resolveTurn('melee', { rng: miss })
      .lastTurn?.some((entry) => entry.kind === 'attack' && entry.attacker === 'enemy'),
  ).toBe(false);
});

test('Parry spends its window and only a surviving Bandit Lord counters a basic attack or Momentum', () => {
  const start = against('bandit-lord');
  const stance = { ...start, bossTurns: 2, bossEffects: { ...start.bossEffects, parry: true } };
  const counter = new Battle(stance).resolveTurn('melee', { rng: miss });
  expect(
    counter.lastTurn?.filter((entry) => entry.kind === 'attack' && entry.attacker === 'enemy'),
  ).toHaveLength(2);
  expect(counter.bossEffects.parry).toBe(false);
  expect(
    new Battle(stance)
      .resolveTurn('momentum', { rng: miss })
      .lastTurn?.filter((entry) => entry.kind === 'attack' && entry.attacker === 'enemy'),
  ).toHaveLength(2);
  const killed = new Battle({ ...stance, enemyHp: 1 }).resolveTurn('melee', {
    rng: (() => {
      let i = 0;
      return () => (i++ === 0 ? 0.8 : 0);
    })(),
  });
  expect(killed.result).toBe('victory');
  expect(killed.lastTurn?.some((entry) => entry.kind === 'attack' && entry.attacker === 'enemy')).toBe(false);
  let die = 0;
  const physical = new Battle(stance).resolveTurn('melee', {
    rng: () => (die++ === stance.heroPools.attack + stance.enemy.stats.defense ? 0.8 : 0),
  });
  expect(
    physical.lastTurn?.find((entry) => entry.kind === 'attack' && entry.attacker === 'enemy'),
  ).toMatchObject({ roll: { damage: 1 }, absorbed: 0, resourceGain: 1 });
  const wizard = against('bandit-lord', { ...hero, classId: 'wizard' });
  if (wizard.classAction.kind !== 'nuke') throw Error('Expected Wizard');
  die = 0;
  const shielded = new Battle({
    ...wizard,
    bossTurns: 2,
    bossEffects: stance.bossEffects,
    classAction: {
      ...wizard.classAction,
      slots: { ...wizard.classAction.slots, shield: 1 },
      currentResources: 0,
    },
  }).resolveTurn('magic', {
    rng: () => (die++ === wizard.heroPools.attack + wizard.enemy.stats.defense ? 0.8 : 0),
  });
  expect(
    shielded.lastTurn?.find((entry) => entry.kind === 'attack' && entry.attacker === 'enemy'),
  ).toMatchObject({ roll: { damage: 1 }, absorbed: 1 });
});

test('Venom applies on Health damage, forecasts Aid and Shield, and can stop a consumable', () => {
  const battle = against('toxic-scorpion');
  const start = { ...battle, turnOrder: [battle.initiative.hero, battle.initiative.enemy] as const };
  const hits = (() => {
    let i = 0;
    return () => (i++ === start.heroPools.attack + start.enemy.stats.defense ? 0.8 : 0);
  })();
  const poisoned = new Battle(start).resolveTurn('melee', { rng: hits });
  expect(poisoned.bossEffects).toMatchObject({ venom: { stacks: 1, remaining: 3 } });
  const aided = { ...poisoned, effects: { aid: { tier: 2, remaining: 1 } } };
  expect(new Battle(aided).heroStart.hp).toBe(4);
  const ticked = new Battle(aided).resolveTurn('melee', { rng: miss });
  expect(ticked.bossEffects.venom?.remaining).toBe(2);
  const hidden = new Battle(ticked).resolveTurn('melee', { rng: miss });
  expect(hidden.bossEffects.venom?.remaining).toBe(1);
  const expired = new Battle(hidden).resolveTurn('wait', { rng: () => 0.9 });
  expect(expired.bossEffects.venom).toBeUndefined();
  const health = 'health-potion:common:1';
  const lethal = new Battle({
    ...poisoned,
    heroHp: 1,
    items: { ...poisoned.items, consumables: { [health]: 1 } },
  }).resolveTurn({ type: 'useItem', item: health }, { rng: miss });
  expect(lethal).toMatchObject({ result: 'defeat', heroHp: 0, consumed: [] });
  const wizard = against('toxic-scorpion', { ...hero, classId: 'wizard' });
  if (wizard.classAction.kind !== 'nuke') throw Error('Expected Wizard');
  const shield = {
    ...wizard,
    bossEffects: { ...poisoned.bossEffects },
    classAction: {
      ...wizard.classAction,
      slots: { ...wizard.classAction.slots, shield: 1 },
      currentResources: 0,
    },
  };
  expect(new Battle(shield).heroStart.hp).toBe(5);
  expect(new Battle(shield).resolveTurn('magic', { rng: miss }).heroHp).toBe(5);
});

test('an enemy-first Venom tick that fills Resources only resolves once when the hero chooses again', () => {
  const battle = against('toxic-scorpion');
  if (battle.classAction.kind !== 'momentum') throw Error('Expected Warrior');
  const item = 'resource-potion:common:1';
  const ready = {
    ...battle,
    turnOrder: [battle.initiative.enemy, battle.initiative.hero] as const,
    classAction: { ...battle.classAction, currentResources: battle.classAction.maxResources - 2 },
    items: { ...battle.items, consumables: { [item]: 1 } },
  };
  let die = 0;
  const pending = new Battle(ready).resolveTurn(
    { type: 'useItem', item },
    { rng: () => (die++ === 0 ? 0.8 : 0) },
  );
  expect(pending).toMatchObject({
    heroPending: true,
    heroHp: 3,
    consumed: [],
    bossEffects: { venom: { stacks: 1, remaining: 2 } },
  });
  const finished = new Battle(pending).resolveTurn('melee', { rng: miss });
  expect(finished).toMatchObject({
    heroPending: false,
    heroHp: 3,
    bossEffects: { venom: { stacks: 1, remaining: 2 } },
  });
  expect(finished.lastTurn?.filter((entry) => entry.kind === 'bossVenomTick')).toHaveLength(1);
});

test('running from Venom preserves the damage and feedback on the map', () => {
  const battle = against('toxic-scorpion');
  const checkpoint = makeCheckpoint();
  let die = 0;
  const escaped = transition(
    {
      kind: 'battle',
      checkpoint,
      encounterId: 'boss',
      returnPosition: checkpoint.position,
      battle: { ...battle, turnOrder: [battle.initiative.enemy, battle.initiative.hero] },
    },
    { type: 'run' },
    () => (die++ === 0 ? 0.8 : 0),
  );
  expect(escaped).toMatchObject({ kind: 'exploring', checkpoint: { hp: 3 }, enemyBossId: 'toxic-scorpion' });
  expect(escaped).toHaveProperty(
    'lastTurn',
    expect.arrayContaining([expect.objectContaining({ kind: 'bossVenomTick', damage: 1 })]),
  );
});

test('Petrification persists after Bind expires without editing stored successes', () => {
  const start = against('stone-basilisk');
  if (start.classAction.kind !== 'momentum') throw Error('Expected Warrior');
  const ready = {
    ...start,
    bossTurns: 2,
    gearActions: { bind: 2 },
    classAction: { ...start.classAction, currentResources: 2 },
    initiative: {
      hero: { ...start.initiative.hero, successes: 3 },
      enemy: { ...start.initiative.enemy, successes: 3 },
    },
  };
  const affected = new Battle(ready).resolveTurn('bind', { rng: miss, amount: 2 });
  expect(new Battle(ready).previewBind(2)?.map((a) => a.successes)).toEqual([3, 1]);
  expect(affected.turnOrder.map((entry) => entry.successes)).toEqual([2, 1]);
  expect(affected.turnOrder[0].combatant).toBe('hero');
  expect(affected.initiative).toEqual(ready.initiative);
  expect(
    new Battle(affected).resolveTurn('melee', { rng: miss }).turnOrder.map((entry) => entry.successes),
  ).toEqual([3, 2]);
});

test('Ogre Hulk changes both pools once at exactly half Health', () => {
  const start = { ...against('ogre-hulk'), enemyHp: 10 };
  let die = 0;
  const angry = new Battle(start).resolveTurn('melee', { rng: () => (die++ === 0 ? 0.8 : 0) });
  expect(angry.enemyHp).toBe(9);
  expect(bossCombatPools(angry)).toEqual({ attack: 9, defense: 3 });
  const healed = { ...angry, enemyHp: 18 };
  expect(bossCombatPools(healed)).toEqual({ attack: 9, defense: 3 });
  expect(
    new Battle(angry)
      .resolveTurn('melee', { rng: miss })
      .lastTurn?.some((entry) => entry.kind === 'bossBreakChains'),
  ).toBe(false);
});

test('the Dire Boar attacks, telegraphs on a free turn, then Charges with four extra dice', () => {
  const opened = createBattle({ heroHp: 5, baseCharacter: hero, enemy, rng: miss });
  expect(nextBossAction(opened)).toBe('attack');
  const first = new Battle(opened).resolveTurn('melee', { rng: miss });
  expect(
    first.lastTurn?.find((entry) => entry.kind === 'attack' && entry.attacker === 'enemy'),
  ).toMatchObject({ roll: { attack: { original: Array(7).fill(1) } } });
  expect(nextBossAction(first)).toBe('windUp');
  const windUp = new Battle(first).resolveTurn('melee', { rng: miss });
  expect(windUp.lastTurn).toContainEqual({ kind: 'bossWindUp' });
  expect(windUp.lastTurn?.some((entry) => entry.kind === 'attack' && entry.attacker === 'enemy')).toBe(false);
  expect(nextBossAction(windUp)).toBe('charge');
  const charged = new Battle(windUp).resolveTurn('melee', { rng: miss });
  expect(charged.lastTurn).toContainEqual({ kind: 'bossCharge', bonus: 4 });
  expect(
    charged.lastTurn?.find((entry) => entry.kind === 'attack' && entry.attacker === 'enemy'),
  ).toMatchObject({ roll: { attack: { original: Array(11).fill(1) } } });
  expect(nextBossAction(charged)).toBe('gore');
});

test('Stealth pauses the Dire Boar wind-up until its next actual action', () => {
  const rogue = { ...hero, classId: 'rogue' as const };
  let battle = createBattle({ heroHp: 5, baseCharacter: rogue, enemy, rng: miss });
  battle = new Battle(battle).resolveTurn('melee', { rng: miss });
  let draws = 0;
  const hidden = new Battle(battle).resolveTurn('prepare', { rng: () => (draws++ === 0 ? 0.8 : 0) });
  expect(nextBossAction(hidden)).toBe('windUp');
  expect(hidden.lastTurn?.some((entry) => entry.kind === 'bossWindUp')).toBe(false);
  const exposed = new Battle(hidden).resolveTurn('melee', { rng: miss });
  expect(exposed.lastTurn).toContainEqual({ kind: 'bossWindUp' });
  expect(nextBossAction(exposed)).toBe('charge');
});

test('an enemy-first Charge is not repeated when incoming damage makes a potion unavailable', () => {
  const actingFirst = { ...enemy, stats: { ...enemy.stats, initiative: 12 } };
  let battle = createBattle({ heroHp: 5, baseCharacter: hero, enemy: actingFirst, rng: miss });
  battle = new Battle(battle).resolveTurn('melee', { rng: miss });
  battle = new Battle(battle).resolveTurn('melee', { rng: miss });
  expect(nextBossAction(battle)).toBe('charge');
  const potion = 'resource-potion:common:1';
  if (battle.classAction.kind !== 'momentum') throw Error('Expected Warrior');
  const ready = {
    ...battle,
    classAction: { ...battle.classAction, currentResources: 4 },
    items: { ...battle.items, consumables: { [potion]: 1 } },
  };
  let draws = 0;
  const pending = new Battle(ready).resolveTurn(
    { type: 'useItem', item: potion },
    { rng: () => (draws++ === 0 ? 0.8 : 0) },
  );
  expect(pending).toMatchObject({ heroPending: true, bossTurns: 3, heroHp: 4, consumed: [] });
  const resolved = new Battle(pending).resolveTurn('melee', { rng: miss });
  expect(resolved.lastTurn?.filter((entry) => entry.kind === 'bossCharge')).toHaveLength(1);
  expect(
    resolved.lastTurn?.filter((entry) => entry.kind === 'attack' && entry.attacker === 'enemy'),
  ).toHaveLength(1);
  expect(nextBossAction(resolved)).toBe('gore');
});

function sleepingBear() {
  const bear = { ...against('cave-bear'), enemyHp: 5 };
  return new Battle(bear).resolveTurn('melee', { rng: miss });
}
test('Cave Bear sleeps once per threshold and each arrival strengthens all subsequent Mauls', () => {
  const start = against('cave-bear');
  const step = (s: typeof start) => new Battle(s).resolveTurn('melee', { rng: miss });
  let s = step(step({ ...start, enemyHp: 9 }));
  expect(s.formation).toBeUndefined();
  for (const [threshold, bonus] of [
    [8, 7],
    [4, 11],
  ] as const) {
    s = step({ ...s, enemyHp: threshold });
    expect(opponents(s).map((o) => o.hp)).toEqual([threshold, 3, 3]);
    s = step(step(step(s)));
    expect(s.formation).toBeUndefined();
    expect(s.bossEffects.ancestralFury).toBe(bonus - 3);
    expect(nextBossAction(s)).toBe('maul');
    s = step(s);
    expect(s.lastTurn).toContainEqual(expect.objectContaining({ kind: 'bossMaul', bonus }));
    expect(s.lastTurn?.find((e) => e.kind === 'attack' && e.attacker === 'enemy')).toMatchObject({
      roll: { attack: { original: Array(6 + bonus).fill(1) } },
    });
    s = step({ ...s, enemyHp: threshold });
    expect(s.formation).toBeUndefined();
  }
  expect(start.bossEffects.ancestralFury).toBe(0);
});
test('spirits grant Fury even at full Health and while targeting another spirit', () => {
  const sleep = sleepingBear();
  const selected = selectTarget({ ...sleep, enemyHp: 17 }, 2);
  const step = (s: typeof selected) => new Battle(s).resolveTurn('melee', { rng: miss });
  const arrived = step(step(selected));
  expect(arrived.lastTurn).toContainEqual(
    expect.objectContaining({ kind: 'spiritStep', remaining: 0, healed: 0 }),
  );
  expect(selectTarget(arrived, 0).bossEffects.ancestralFury).toBe(2);
  expect(step(arrived).bossEffects.ancestralFury).toBe(4);
});
test('Cave Bear sleeps at half Health and spirits arrive after two and three actions', () => {
  const sleep = sleepingBear();
  expect(opponents(sleep).map((o) => o.hp)).toEqual([5, 3, 3]);
  const step = (s: typeof sleep) => new Battle(s).resolveTurn('melee', { rng: miss });
  const first = step(sleep);
  const second = step(first);
  const third = step(second);
  expect([first.enemyHp, second.enemyHp, third.enemyHp]).toEqual([5, 10, 15]);
  expect(third.formation).toBeUndefined();
  expect(nextBossAction(third)).toBe('maul');
  expect(step(step(third)).formation).toBeUndefined();
});
test('melee intercepts both spirits without any healing and returns to the wounded bear', () => {
  let sleep = sleepingBear();
  for (const id of [1, 2]) {
    const selected = selectTarget(sleep, id);
    expect(selected.formation?.selected).toBe(id);
    sleep = new Battle({ ...selected, enemyHp: 1 }).resolveTurn('melee', { rng: () => 0.8 });
    expect(sleep.formation?.selected ?? 0).toBe(0);
  }
  expect(sleep.formation).toBeUndefined();
  expect(sleep.enemyHp).toBe(5);
  expect(sleep.bossEffects.ancestralFury).toBe(0);
  expect(sleep.result).toBe('active');
});
test('lethal Harm on the sleeping bear ends combat even while targeting a spirit', () => {
  const sleep = sleepingBear();
  const selected = selectTarget({ ...sleep, effects: { harm: { tier: 5, remaining: 1 } } }, 2);
  const result = new Battle(selected).resolveTurn('melee', { rng: miss });
  expect(result.result).toBe('victory');
  expect(result.enemy).toEqual(sleep.enemy);
  expect(result.formation).toBeUndefined();
});
