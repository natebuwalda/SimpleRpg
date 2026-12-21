import { expect, test } from 'vitest';
import { createBattle, previewBind, projectHeroStart, resolveTurn } from '../src/game/battle';
import { bossCombatPools, nextBossAction } from '../src/game/boss-combat';
import { bossStats, type BossId } from '../src/game/bosses';
import { createStarterCharacter } from '../src/game/character';
import { transition } from '../src/game/session';
import { makeCheckpoint } from './fixtures';

const hero = createStarterCharacter();
const enemy = { kind: 'boss' as const, bossId: 'dire-boar' as const, stats: bossStats('dire-boar', 4) };
const miss = () => 0;
function against(bossId: BossId, character = hero) {
  return createBattle(5, character, { kind: 'boss', bossId, stats: bossStats(bossId, 4) }, miss);
}

test('Slymok changes its Defense for one actual hero action before returning to Attack', () => {
  const start = against('slymok');
  expect(start.enemy.stats).toEqual({ maxHp: 8, attack: 4, defense: 3, initiative: 3, xp: 1 });
  expect(nextBossAction(start)).toBe('attack');
  const first = resolveTurn(start, 'melee', miss);
  expect(nextBossAction(first)).toBe('puffUp');
  const puffed = resolveTurn(first, 'melee', miss);
  expect(nextBossAction(puffed)).toBe('deflate');
  expect(bossCombatPools(puffed).defense).toBe(5);
  expect(resolveTurn(puffed, 'nuke', miss)).toBe(puffed);
  const deflated = resolveTurn(puffed, 'melee', miss);
  expect(
    deflated.lastTurn?.find((entry) => entry.kind === 'attack' && entry.attacker === 'hero'),
  ).toMatchObject({ roll: { defense: { original: Array(5).fill(1) } } });
  expect(bossCombatPools(deflated).defense).toBe(1);
  expect(nextBossAction(deflated)).toBe('attack');
  const reset = resolveTurn(deflated, 'momentum', miss);
  expect(bossCombatPools(reset).defense).toBe(3);
  expect(nextBossAction(reset)).toBe('puffUp');
});

test('Stealth skips Slymok’s queued Puff Up', () => {
  const rogue = { ...hero, classId: 'rogue' as const };
  const started = resolveTurn(against('slymok', rogue), 'melee', miss);
  let draw = 0;
  const hidden = resolveTurn(started, 'prepare', () => (draw++ === 0 ? 0.8 : 0));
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
  const puffed = resolveTurn(bound, 'melee', miss);
  expect(puffed.turnOrder[0].combatant).toBe('enemy');
  expect(bossCombatPools(puffed).defense).toBe(5);
  expect(nextBossAction(puffed)).toBe('deflate');
  const deflated = resolveTurn(puffed, 'melee', miss);
  expect(
    deflated.lastTurn?.find((entry) => entry.kind === 'attack' && entry.attacker === 'hero'),
  ).toMatchObject({ roll: { defense: { original: [1] } } });
  expect(bossCombatPools(deflated).defense).toBe(3);
});

test('the Flesh Golem delays a threshold crossed by Harm and counts Harm toward the interrupt', () => {
  const start = { ...against('flesh-golem'), enemyHp: 9, effects: { harm: { tier: 2, remaining: 2 } } };
  const crossed = resolveTurn(start, 'melee', miss);
  expect(nextBossAction(crossed)).toBe('stitchPrep');
  expect(crossed.lastTurn?.some((entry) => entry.kind === 'attack' && entry.attacker === 'enemy')).toBe(true);
  const ready = resolveTurn(crossed, 'melee', miss);
  expect(nextBossAction(ready)).toBe('stitchHeal');
  expect(ready.bossEffects.stitchDamage).toBe(0);
  const attempt = { ...ready, effects: { harm: { tier: 2, remaining: 1 } } };
  const blocked = resolveTurn(attempt, 'melee', () => 0);
  expect(blocked.enemyHp).toBe(8);
  expect(nextBossAction(blocked)).toBe('attack');
  const interrupted = resolveTurn(
    { ...attempt, bossEffects: { ...attempt.bossEffects, stitchDamage: 1 } },
    'melee',
    miss,
  );
  expect(interrupted.enemyHp).toBe(3);
  expect(interrupted.lastTurn?.some((entry) => entry.kind === 'attack' && entry.attacker === 'enemy')).toBe(
    true,
  );
  expect(nextBossAction(interrupted)).toBe('attack');
  const nearFull = resolveTurn({ ...ready, enemyHp: 16 }, 'melee', miss);
  expect(nearFull.enemyHp).toBe(17);
});

test('Murk reduces only the next basic attack, and Maul alternates with Recover', () => {
  const dragon = against('black-dragon');
  const murk = resolveTurn(resolveTurn(dragon, 'melee', miss), 'melee', miss);
  expect(murk.bossEffects.fog).toBe(true);
  const cleared = resolveTurn(murk, 'melee', miss);
  expect(
    cleared.lastTurn?.find((entry) => entry.kind === 'attack' && entry.attacker === 'hero'),
  ).toMatchObject({ roll: { attack: { original: Array(dragon.heroPools.attack - 2).fill(1) } } });
  expect(cleared.bossEffects.fog).toBe(false);
  const bear = against('cave-bear');
  expect(nextBossAction(bear)).toBe('maul');
  const mauled = resolveTurn(bear, 'melee', miss);
  expect(
    mauled.lastTurn?.find((entry) => entry.kind === 'attack' && entry.attacker === 'enemy'),
  ).toMatchObject({ roll: { attack: { original: Array(9).fill(1) } } });
  expect(nextBossAction(mauled)).toBe('recover');
  expect(
    resolveTurn(mauled, 'melee', miss).lastTurn?.some(
      (entry) => entry.kind === 'attack' && entry.attacker === 'enemy',
    ),
  ).toBe(false);
});

test('Parry spends its window and only a surviving Bandit Lord counters a basic attack', () => {
  const start = against('bandit-lord');
  const stance = { ...start, bossTurns: 2, bossEffects: { ...start.bossEffects, parry: true } };
  const counter = resolveTurn(stance, 'melee', miss);
  expect(
    counter.lastTurn?.filter((entry) => entry.kind === 'attack' && entry.attacker === 'enemy'),
  ).toHaveLength(2);
  expect(counter.bossEffects.parry).toBe(false);
  expect(
    resolveTurn(stance, 'momentum', miss).lastTurn?.filter(
      (entry) => entry.kind === 'attack' && entry.attacker === 'enemy',
    ),
  ).toHaveLength(1);
  const killed = resolveTurn(
    { ...stance, enemyHp: 1 },
    'melee',
    (() => {
      let i = 0;
      return () => (i++ === 0 ? 0.8 : 0);
    })(),
  );
  expect(killed.result).toBe('victory');
  expect(killed.lastTurn?.some((entry) => entry.kind === 'attack' && entry.attacker === 'enemy')).toBe(false);
  let die = 0;
  const physical = resolveTurn(stance, 'melee', () =>
    die++ === stance.heroPools.attack + stance.enemy.stats.defense ? 0.8 : 0,
  );
  expect(
    physical.lastTurn?.find((entry) => entry.kind === 'attack' && entry.attacker === 'enemy'),
  ).toMatchObject({ roll: { damage: 1 }, absorbed: 0, resourceGain: 1 });
  const wizard = against('bandit-lord', { ...hero, classId: 'wizard' });
  if (wizard.classAction.kind !== 'nuke') throw Error('Expected Wizard');
  die = 0;
  const shielded = resolveTurn(
    {
      ...wizard,
      bossTurns: 2,
      bossEffects: stance.bossEffects,
      classAction: { ...wizard.classAction, reservedResources: 1, currentResources: 0 },
    },
    'magic',
    () => (die++ === wizard.heroPools.attack + wizard.enemy.stats.defense ? 0.8 : 0),
  );
  expect(
    shielded.lastTurn?.find((entry) => entry.kind === 'attack' && entry.attacker === 'enemy'),
  ).toMatchObject({ roll: { damage: 1 }, absorbed: 1 });
});

test('Venom applies once on Health damage, forecasts Aid and Shield, and can stop a consumable', () => {
  const battle = against('toxic-scorpion');
  const start = { ...battle, turnOrder: [battle.initiative.hero, battle.initiative.enemy] as const };
  const hits = (() => {
    let i = 0;
    return () => (i++ === start.heroPools.attack + start.enemy.stats.defense ? 0.8 : 0);
  })();
  const poisoned = resolveTurn(start, 'melee', hits);
  expect(poisoned.bossEffects).toMatchObject({ venomApplied: true, venomTicks: 2 });
  const aided = { ...poisoned, effects: { aid: { tier: 2, remaining: 1 } } };
  expect(projectHeroStart(aided).hp).toBe(4);
  const ticked = resolveTurn(aided, 'melee', miss);
  expect(ticked.bossEffects.venomTicks).toBe(1);
  const expired = resolveTurn(ticked, 'melee', miss);
  expect(expired.bossEffects.venomTicks).toBe(0);
  let die = 0;
  const hitAgain = resolveTurn(expired, 'melee', () =>
    die++ === start.heroPools.attack + start.enemy.stats.defense ? 0.8 : 0,
  );
  expect(hitAgain.bossEffects).toMatchObject({ venomApplied: true, venomTicks: 0 });
  expect(hitAgain.heroHp).toBe(expired.heroHp - 1);
  const health = 'health-potion:common:1';
  const lethal = resolveTurn(
    { ...poisoned, heroHp: 1, items: { ...poisoned.items, consumables: { [health]: 1 } } },
    { type: 'useItem', item: health },
    miss,
  );
  expect(lethal).toMatchObject({ result: 'defeat', heroHp: 0, consumed: [] });
  const wizard = against('toxic-scorpion', { ...hero, classId: 'wizard' });
  if (wizard.classAction.kind !== 'nuke') throw Error('Expected Wizard');
  const shield = {
    ...wizard,
    bossEffects: { ...poisoned.bossEffects },
    classAction: { ...wizard.classAction, reservedResources: 1, currentResources: 0 },
  };
  expect(projectHeroStart(shield).hp).toBe(5);
  expect(resolveTurn(shield, 'magic', miss).heroHp).toBe(5);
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
  const pending = resolveTurn(ready, { type: 'useItem', item }, () => (die++ === 0 ? 0.8 : 0));
  expect(pending).toMatchObject({
    heroPending: true,
    heroHp: 3,
    consumed: [],
    bossEffects: { venomTicks: 1 },
  });
  const finished = resolveTurn(pending, 'melee', miss);
  expect(finished).toMatchObject({ heroPending: false, heroHp: 3, bossEffects: { venomTicks: 1 } });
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

test('Petrifying Gaze and Bind combine for one round without editing stored successes', () => {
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
  const affected = resolveTurn(ready, 'bind', miss, 2);
  expect(previewBind(ready, 2)).toEqual(affected.turnOrder);
  expect(affected.turnOrder.map((entry) => entry.successes)).toEqual([1, 1]);
  expect(affected.turnOrder[0].combatant).toBe('hero');
  expect(affected.initiative).toEqual(ready.initiative);
  expect(resolveTurn(affected, 'melee', miss).turnOrder.map((entry) => entry.successes)).toEqual([3, 3]);
});

test('Ogre Hulk changes both pools once at exactly half Health', () => {
  const start = { ...against('ogre-hulk'), enemyHp: 10 };
  let die = 0;
  const angry = resolveTurn(start, 'melee', () => (die++ === 0 ? 0.8 : 0));
  expect(angry.enemyHp).toBe(9);
  expect(bossCombatPools(angry)).toEqual({ attack: 9, defense: 3 });
  const healed = { ...angry, enemyHp: 18 };
  expect(bossCombatPools(healed)).toEqual({ attack: 9, defense: 3 });
  expect(resolveTurn(angry, 'melee', miss).lastTurn?.some((entry) => entry.kind === 'bossBreakChains')).toBe(
    false,
  );
});

test('the Dire Boar attacks, telegraphs on a free turn, then Charges with four extra dice', () => {
  const opened = createBattle(5, hero, enemy, miss);
  expect(nextBossAction(opened)).toBe('attack');
  const first = resolveTurn(opened, 'melee', miss);
  expect(
    first.lastTurn?.find((entry) => entry.kind === 'attack' && entry.attacker === 'enemy'),
  ).toMatchObject({ roll: { attack: { original: Array(7).fill(1) } } });
  expect(nextBossAction(first)).toBe('windUp');
  const windUp = resolveTurn(first, 'melee', miss);
  expect(windUp.lastTurn).toContainEqual({ kind: 'bossWindUp' });
  expect(windUp.lastTurn?.some((entry) => entry.kind === 'attack' && entry.attacker === 'enemy')).toBe(false);
  expect(nextBossAction(windUp)).toBe('charge');
  const charged = resolveTurn(windUp, 'melee', miss);
  expect(charged.lastTurn).toContainEqual({ kind: 'bossCharge', bonus: 4 });
  expect(
    charged.lastTurn?.find((entry) => entry.kind === 'attack' && entry.attacker === 'enemy'),
  ).toMatchObject({ roll: { attack: { original: Array(11).fill(1) } } });
  expect(nextBossAction(charged)).toBe('attack');
});

test('Stealth pauses the Dire Boar wind-up until its next actual action', () => {
  const rogue = { ...hero, classId: 'rogue' as const };
  let battle = createBattle(5, rogue, enemy, miss);
  battle = resolveTurn(battle, 'melee', miss);
  let draws = 0;
  const hidden = resolveTurn(battle, 'prepare', () => (draws++ === 0 ? 0.8 : 0));
  expect(nextBossAction(hidden)).toBe('windUp');
  expect(hidden.lastTurn?.some((entry) => entry.kind === 'bossWindUp')).toBe(false);
  const exposed = resolveTurn(hidden, 'melee', miss);
  expect(exposed.lastTurn).toContainEqual({ kind: 'bossWindUp' });
  expect(nextBossAction(exposed)).toBe('charge');
});

test('an enemy-first Charge is not repeated when incoming damage makes a potion unavailable', () => {
  const actingFirst = { ...enemy, stats: { ...enemy.stats, initiative: 12 } };
  let battle = createBattle(5, hero, actingFirst, miss);
  battle = resolveTurn(battle, 'melee', miss);
  battle = resolveTurn(battle, 'melee', miss);
  expect(nextBossAction(battle)).toBe('charge');
  const potion = 'resource-potion:common:1';
  if (battle.classAction.kind !== 'momentum') throw Error('Expected Warrior');
  const ready = {
    ...battle,
    classAction: { ...battle.classAction, currentResources: 4 },
    items: { ...battle.items, consumables: { [potion]: 1 } },
  };
  let draws = 0;
  const pending = resolveTurn(ready, { type: 'useItem', item: potion }, () => (draws++ === 0 ? 0.8 : 0));
  expect(pending).toMatchObject({ heroPending: true, bossTurns: 3, heroHp: 4, consumed: [] });
  const resolved = resolveTurn(pending, 'melee', miss);
  expect(resolved.lastTurn?.filter((entry) => entry.kind === 'bossCharge')).toHaveLength(1);
  expect(
    resolved.lastTurn?.filter((entry) => entry.kind === 'attack' && entry.attacker === 'enemy'),
  ).toHaveLength(1);
  expect(nextBossAction(resolved)).toBe('attack');
});
