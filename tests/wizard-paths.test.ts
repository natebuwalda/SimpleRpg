import { expect, test } from 'vitest';
import { Battle } from '../src/game/battle';
import { auraDice, classActions, explosionPower } from '../src/game/combat-actions';
import { reservedPoints, studySlots } from '../src/game/preparation';
import type { WizardPath } from '../src/game/specialization';
import { createSlimeBattle, makeCheckpoint } from './fixtures';
import { scriptedFaces } from './rolls';

const miss = () => 0;
function encounter(specialization?: WizardPath, arcana = 2) {
  const { character } = makeCheckpoint();
  const state = createSlimeBattle(
    5,
    { ...character, skills: { ...character.skills, arcana }, classId: 'wizard', specialization },
    1,
    miss,
  );
  if (state.classAction.kind !== 'nuke') throw Error('Expected Wizard');
  return { ...state, enemyHp: 40, classAction: state.classAction };
}
test.each([
  [undefined, ['nuke', 'study'], ['shield', 'nuke', 'missile', 'rest']],
  ['archmage', ['nuke', 'study', 'meditation'], ['shield', 'nuke', 'missile', 'rest']],
  ['evoker', ['explosion', 'study'], ['explosion', 'rest']],
  ['abjurer', ['study', 'discharge'], ['enfeeblement', 'retribution', 'immolation', 'celerity', 'rest']],
] as const)('%s restricts its actions and Study slots at resolution', (path, actions, slots) => {
  const state = encounter(path);
  const battle = new Battle(state);
  expect(classActions(state.baseCharacter)).toEqual(actions);
  expect(studySlots(path)).toEqual(slots);
  for (const command of ['explosion', 'meditation', 'nuke'] as const) {
    if (!actions.some((a) => a === command)) expect(battle.resolveTurn(command, { rng: miss })).toBe(state);
  }
  for (const slot of [...studySlots(), ...studySlots('evoker'), ...studySlots('abjurer')]) {
    expect(battle.canUse('study', 1, slot)).toBe(slots.some((s) => s === slot));
  }
});
test('Meditation rounds up, preserves Shield and Concentration, and stops at unreserved capacity', () => {
  const state = encounter('archmage');
  state.classAction.concentration = 0.4;
  state.classAction.slots.shield = 2;
  state.classAction.currentResources = 0;
  const turn = new Battle(state).resolveTurn('meditation', { rng: miss });
  expect(turn.classAction).toMatchObject({ currentResources: 2, concentration: 0.4, slots: { shield: 2 } });
  const full = new Battle(turn).resolveTurn('meditation', { rng: miss });
  expect(full.classAction.currentResources).toBe(3);
  expect(new Battle(full).canUse('meditation')).toBe(false);
  const held = new Battle(full).resolveTurn('study', { slot: 'rest', amount: 3, rng: miss });
  expect(new Battle(held).canUse('meditation')).toBe(false);
  expect(new Battle(held).resolveTurn('run', { mode: 'expedition' }).classAction.currentResources).toBe(5);
});
test('Explosion scales with reservations and Rest before Defense, then spends a free point', () => {
  expect(explosionPower(12, 0, 1)).toBe(6);
  expect(explosionPower(12, 10, 0.5)).toBe(8);
  expect(explosionPower(15, 4, 0.8)).toBe(9);
  expect(explosionPower(16, 16, 1)).toBe(24);
  expect(explosionPower(16, 16, 0)).toBe(0);
  const state = encounter('evoker', 1);
  const prepared = new Battle(state).resolveTurn('study', {
    slot: 'explosion',
    amount: 3,
    rng: scriptedFaces(8, 8, 1, 1, 1, 1, 1),
  });
  const rested = new Battle(prepared).resolveTurn('study', { slot: 'rest', amount: 1, rng: miss });
  const cast = new Battle(rested).resolveTurn('explosion', { rng: miss });
  expect(cast.classAction).toMatchObject({ casting: 'explosion', currentResources: 0 });
  const resolved = new Battle(cast).resolveTurn('magic', { rng: miss });
  expect(resolved.lastTurn?.[0]).toMatchObject({
    kind: 'explosion',
    baseDamage: 4,
    damage: 4,
    currentResources: 0,
  });
  expect(new Battle(cast).canUse('explosion')).toBe(false);
  const escaped = new Battle(resolved).resolveTurn('run', { mode: 'expedition', rng: miss });
  expect(escaped.classAction.currentResources).toBe(4);
});

const hit = () => 0.75;
test('Enfeeblement removes only rolled successes, never more than the attack pool', () => {
  const state = encounter('abjurer');
  const study = (rng: () => number) =>
    new Battle(state).resolveTurn('study', { slot: 'enfeeblement', amount: 4, rng });
  expect(study(miss).lastTurn).toContainEqual(expect.objectContaining({ kind: 'aura', amount: 0 }));
  const weak = study(hit);
  expect(weak.lastTurn?.at(-1)).toMatchObject({ attacker: 'enemy', roll: { attack: { original: [] } } });
  state.classAction.concentration = 0.5;
  expect(study(hit).lastTurn?.[1]).toMatchObject({ kind: 'aura', roll: { successes: 2 } });
});
test('Immolation rolls at current focus, deals at most one and can finish before an attack', () => {
  const state = encounter('abjurer');
  state.classAction.concentration = 0.5;
  const first = new Battle(state).resolveTurn('study', { slot: 'immolation', amount: 4, rng: hit });
  expect(first.enemyHp).toBe(39);
  expect(first.lastTurn?.[1]).toMatchObject({ kind: 'aura', roll: { successes: 2 } });
  const next = new Battle(first).resolveTurn('study', { slot: 'rest', amount: 1, rng: miss });
  expect(next.enemyHp).toBe(39);
  const end = new Battle({ ...next, enemyHp: 1 }).resolveTurn('study', { slot: 'rest', rng: hit });
  expect(end.result).toBe('victory');
  expect(end.lastTurn?.at(-1)).toMatchObject({ kind: 'aura', slot: 'immolation', amount: 1 });
});
test('Retribution charges per damaging hit, spends all stacks against Defense and keeps other reservations', () => {
  const state = encounter('abjurer');
  const held = new Battle(state).resolveTurn('study', { slot: 'retribution', amount: 3, rng: miss });
  expect(new Battle(held).canUse('discharge', undefined, 'retribution')).toBe(false);
  const oneHit = () => {
    let i = 0;
    return () => (i++ === 0 ? hit() : 0);
  };
  const once = new Battle(held).resolveTurn('study', { slot: 'rest', amount: 1, rng: oneHit() });
  expect(once.classAction).toMatchObject({ bombs: 3 });
  const twice = new Battle(once).resolveTurn('study', { slot: 'enfeeblement', amount: 1, rng: miss });
  expect(twice.classAction).toMatchObject({ bombs: 3 });
  const charged = new Battle(twice).resolveTurn('study', { slot: 'enfeeblement', rng: oneHit() });
  expect(charged.classAction).toMatchObject({ bombs: 6 });
  const burst = new Battle(charged).resolveTurn('discharge', { slot: 'retribution', rng: oneHit() });
  expect(burst.enemyHp).toBe(35);
  expect(burst.classAction).toMatchObject({
    bombs: 0,
    currentResources: 1,
    slots: { retribution: 0, rest: 1 },
  });
  expect(new Battle(burst).resolveTurn('run').classAction.currentResources).toBe(2);
  const release = new Battle(charged).resolveTurn('study', { slot: 'retribution', rng: miss });
  expect(release.classAction).toMatchObject({ bombs: 0, currentResources: 4 });
  const escaped = new Battle(charged).resolveTurn('run', { mode: 'expedition' });
  if (escaped.classAction.kind !== 'nuke') throw Error();
  expect(reservedPoints(escaped.classAction.slots)).toBe(0);
  expect(escaped.classAction).toMatchObject({ bombs: 0, currentResources: 5 });
});
test('Celerity rolls anew each round. Discharge forces first place for just one round', () => {
  const state = encounter('abjurer');
  state.initiative.enemy.successes = 1;
  const held = new Battle(state).resolveTurn('study', { slot: 'celerity', amount: 3, rng: hit });
  expect(held.turnOrder[0].combatant).toBe('hero');
  const lost = new Battle(held).resolveTurn('magic', { rng: miss });
  expect(lost.turnOrder[0].combatant).toBe('enemy');
  const forced = new Battle(lost).resolveTurn('discharge', { slot: 'celerity', rng: miss });
  expect(forced.turnOrder[0].combatant).toBe('hero');
  expect(new Battle(forced).resolveTurn('magic', { rng: miss }).turnOrder[0].combatant).toBe('enemy');
});
test('Only eligible auras can discharge. Immolation rolls against Defense and spends the reservation', () => {
  const state = encounter('abjurer');
  for (const slot of studySlots('abjurer'))
    expect(new Battle(state).canUse('discharge', undefined, slot)).toBe(false);
  const held = new Battle(state).resolveTurn('study', { slot: 'immolation', amount: 3, rng: miss });
  let i = 0;
  const burst = new Battle(held).resolveTurn('discharge', {
    slot: 'immolation',
    rng: () => (i++ < 3 ? hit() : 0),
  });
  expect(burst.enemyHp).toBe(37);
  expect(burst.classAction).toMatchObject({ currentResources: 2, slots: { immolation: 0 } });
});
test('Rest replenishes aura pools from zero and bonus dice respect the shared limit', () => {
  expect(auraDice(5000, 1)).toBe(1024);
  expect(auraDice(50, 1, 1020)).toBe(4);
  const state = encounter('abjurer');
  state.classAction.concentration = 0;
  state.classAction.slots.immolation = 3;
  state.classAction.currentResources = 2;
  const resting = new Battle(state).resolveTurn('study', { slot: 'rest', amount: 2, rng: miss });
  expect(resting.lastTurn?.[1]).toMatchObject({ kind: 'aura', roll: { original: [] } });
  const first = new Battle(resting).resolveTurn('magic', { rng: miss });
  const second = new Battle(first).resolveTurn('magic', { rng: miss });
  expect(second.lastTurn?.[1]).toMatchObject({ kind: 'aura', roll: { original: [1] } });
});
test('A blocked Retribution discharge still consumes the reservation and every stack', () => {
  const state = encounter('abjurer');
  state.classAction.slots.retribution = 2;
  state.classAction.bombs = 1;
  state.classAction.currentResources = 3;
  const burst = new Battle(state).resolveTurn('discharge', { slot: 'retribution', rng: hit });
  expect(burst.enemyHp).toBe(40);
  expect(burst.classAction).toMatchObject({ bombs: 0, currentResources: 3, slots: { retribution: 0 } });
});
test.each([undefined, 'archmage', 'evoker', 'abjurer'] as const)(
  '%s shares Preparation across Rest and other slots, even with free Resources',
  (path) => {
    const state = encounter(path, 1);
    const slot = studySlots(path)[0]!;
    const first = new Battle(state).resolveTurn('study', { slot, amount: 3, rng: miss });
    const study = new Battle(first);
    expect(study.canUse('study', 2, 'rest')).toBe(false);
    expect(study.resolveTurn('study', { slot: 'rest', amount: 2, rng: miss })).toBe(first);
    const full = study.resolveTurn('study', { slot: 'rest', amount: 1, rng: miss });
    expect(full.classAction).toMatchObject({ currentResources: 1, slots: { rest: 1, [slot]: 3 } });
    const released = new Battle(full).resolveTurn('study', { slot, rng: miss });
    expect(released.classAction).toMatchObject({ currentResources: 4, slots: { rest: 1, [slot]: 0 } });
    expect(new Battle(released).canUse('study', 4, slot)).toBe(false);
    expect(new Battle(released).canUse('study', 3, slot)).toBe(true);
  },
);
test('Replacing Cunning with Resistance releases only excess Preparation and restores the freed Resource', () => {
  const state = encounter('evoker', 1);
  const boost = 'cunning-elixir:common:1';
  const replace = 'resistance-elixir:common:1';
  const start = { ...state, items: { ...state.items, consumables: { [boost]: 1, [replace]: 1 } } };
  const boosted = new Battle(start).resolveTurn({ type: 'useItem', item: boost }, { rng: miss });
  const spell = new Battle(boosted).resolveTurn('study', { slot: 'explosion', amount: 3, rng: miss });
  const filled = new Battle(spell).resolveTurn('study', { slot: 'rest', amount: 2, rng: miss });
  expect(filled.classAction).toMatchObject({ currentResources: 0, slots: { explosion: 3, rest: 2 } });
  const changed = new Battle(filled).resolveTurn({ type: 'useItem', item: replace }, { rng: miss });
  expect(changed.classAction).toMatchObject({
    currentResources: 1,
    maxResources: 6,
    slots: { explosion: 3, rest: 1 },
  });
  expect(new Battle(changed).canUse('explosion')).toBe(true);
});

test('Explosion retains reservations, rounds once after Concentration and costs one on a full block', () => {
  const state = encounter('evoker', 1);
  const prepared = new Battle(state).resolveTurn('study', { slot: 'explosion', amount: 1, rng: miss });
  const first = new Battle(prepared).resolveTurn('explosion', { rng: miss });
  const blocked = new Battle(first).resolveTurn('explosion', { rng: hit });
  expect(blocked.lastTurn?.[0]).toMatchObject({
    kind: 'explosion',
    baseDamage: 3,
    damage: 0,
    currentResources: 3,
  });
  const cast = new Battle(blocked).resolveTurn('magic', { rng: miss });
  expect(cast.classAction).toMatchObject({ currentResources: 2, slots: { explosion: 1 } });
  expect(cast.enemyHp).toBe(37);
});
