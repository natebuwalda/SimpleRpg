import { expect, test } from 'vitest';
import { prepareMagic } from '../src/game/wizard';
import { Battle, createBattle } from '../src/game/battle';
import {
  isNecromancer,
  raiseGroup,
  resizeGroup,
  saveArmy,
  validArmy,
  unitStats,
  type Army,
  type UndeadKind,
} from '../src/game/undead';
import { spillDamage, attackHost } from '../src/game/undead-combat';
import type { BattleState } from '../src/game/types';
import { transition } from '../src/game/session';
import { makeCheckpoint } from './fixtures';
import { restartCheckpoint } from '../src/game/world';
const miss = () => 0,
  hit = () => 0.8;
const base = makeCheckpoint().character;
const hero = {
  ...base,
  classId: 'wizard' as const,
  specialization: 'necromancer' as const,
  attributes: { cunning: 25, resistance: 5, prowess: 5 },
  skills: { ...base.skills, arcana: 10 },
};
function fight(army: Army = []) {
  return createBattle({
    baseCharacter: hero,
    army,
    heroHp: 10,
    enemy: { species: 'slime', stats: { maxHp: 100, attack: 0, defense: 0, initiative: 1, xp: 1 } },
    rng: miss,
  });
}
function caster(state: BattleState) {
  if (!isNecromancer(state.classAction)) throw Error('Expected Necromancer');
  return state.classAction;
}
function group(kind: UndeadKind, hp = 1) {
  return { kind, capacity: 1, health: [hp] };
}
test('Study buys whole groups. Raise fills only vacancies next turn and dismissing releases their Mana', () => {
  const start = new Battle(fight());
  expect(start.canUse('nuke')).toBe(false);
  expect(start.canUse('study', 1, 'shield')).toBe(false);
  expect(start.canUse('study', 3, 'skeleton')).toBe(false);
  expect(start.canUse('raiseDead', undefined, 'skeleton')).toBe(false);
  const held = start.resolveTurn('study', { slot: 'skeleton', amount: 6, rng: miss });
  expect(saveArmy(caster(held).host)).toEqual([{ kind: 'skeleton', capacity: 3, health: [] }]);
  const raised = new Battle(held).resolveTurn('raiseDead', { slot: 'skeleton', rng: miss });
  expect(raised.classAction.currentResources).toBe(24);
  expect(raised.lastTurn).toContainEqual({ kind: 'raiseDead', type: 'skeleton', count: 3, hp: 2 });
  expect(raised.lastTurn?.some((r) => r.kind === 'servant')).toBe(false);
  expect(new Battle(raised).canUse('raiseDead', undefined, 'skeleton')).toBe(false);
  const active = new Battle(raised).resolveTurn('magic', { rng: miss });
  expect(active.lastTurn?.filter((r) => r.kind === 'servant')).toHaveLength(3);
  const released = new Battle(active).resolveTurn('study', { slot: 'skeleton', rng: miss });
  expect(released.classAction.currentResources).toBe(30);
  expect(caster(released).host.groups).toEqual([]);
  expect(caster(released).slots.skeleton).toBe(0);
});
test('four distinct types, shared Preparation, no extra population ceiling', () => {
  const setup = fight([group('zombie'), group('wraith'), group('lich'), group('skeleton')]);
  expect(new Battle(setup).canUse('study', 6, 'death-knight')).toBe(false);
  expect(new Battle(setup).canUse('study', 3, 'rest')).toBe(true);
  const large = createBattle({
    baseCharacter: { ...hero, attributes: { ...hero.attributes, cunning: 220 } },
    heroHp: 10,
    enemy: setup.enemy,
    rng: miss,
  });
  expect(new Battle(large).canUse('study', 200, 'skeleton')).toBe(true);
  expect(unitStats('lich', { ...hero, attributes: { ...hero.attributes, cunning: 5000 } }).attack).toBe(1024);
});
test('spillover stops at the group and one surviving injury stays after a replacement', () => {
  const start = fight([{ kind: 'skeleton', capacity: 4, health: [2, 2, 2, 2] }, group('zombie', 4)]);
  const host = caster(start).host;
  const g = host.groups[0]!;
  expect(spillDamage({ group: g, unit: g.units[2]! }, 7)).toEqual({ damage: 7, fallen: 3 });
  const next = new Battle(start).resolveTurn('raiseDead', { slot: 'skeleton', rng: miss });
  expect(saveArmy(caster(next).host)[0]?.health).toEqual([2, 2, 2, 1]);
  expect(saveArmy(host)[0]?.health).toEqual([1]);
  expect(spillDamage({ group: g, unit: g.units[3]! }, 99)).toEqual({ damage: 1, fallen: 1 });
  expect(saveArmy(host)[1]?.health).toEqual([4]);
});
test('reinforcements share conditions until the last servant falls, then Raise starts clean', () => {
  const action = caster(fight([{ kind: 'skeleton', capacity: 2, health: [2, 2] }]));
  const g = action.host.groups[0]!;
  const acid = { penalty: 3, harm: { tier: 6, remaining: 1 } };
  g.acid = acid;
  spillDamage({ group: g, unit: g.units[0]! }, 2);
  raiseGroup(action, 'skeleton', hero, miss);
  expect(g.acid).toEqual(acid);
  spillDamage({ group: g, unit: g.units[0]! }, 4);
  expect(g.acid).toBeUndefined();
  expect(raiseGroup(action, 'skeleton', hero, miss).count).toBe(2);
  expect(g.acid).toBeUndefined();
});
test('Study removing the only survivor clears conditions on the vacant slot', () => {
  const action = caster(fight([{ kind: 'skeleton', capacity: 2, health: [1, 2] }]));
  const g = action.host.groups[0]!;
  g.venom = { stacks: 2, remaining: 2 };
  spillDamage({ group: g, unit: g.units[0]! }, 1);
  expect(g.venom?.stacks).toBe(2);
  resizeGroup(action.host, 'skeleton', 2);
  expect(g.venom).toBeUndefined();
});
test('target weights expose the caster, Interpose redirects and Defense rolls only once', () => {
  const host = caster(fight([group('death-knight', 6)])).host;
  expect(attackHost(host, hero, 1, 1, () => 0.44)).toBeUndefined();
  expect(attackHost(host, hero, 1, 1, () => 0.45)?.type).toBe('death-knight');
  host.interpose = true;
  expect(attackHost(host, hero, 1, 1, miss)?.type).toBe('death-knight');
  expect(host.interpose).toBe(false);
});
test('zero Concentration suspends actions. Rest reactivates the host and scales new Health', () => {
  const state = fight([group('skeleton'), { kind: 'zombie', capacity: 2, health: [] }]);
  caster(state).concentration = 0;
  const b = new Battle(state);
  expect(b.canUse('raiseDead', undefined, 'zombie')).toBe(false);
  const prepared = b.resolveTurn('study', { slot: 'rest', amount: 3, rng: miss });
  expect(prepared.lastTurn?.some((r) => r.kind === 'servant')).toBe(false);
  const next = new Battle(prepared).resolveTurn('raiseDead', { slot: 'zombie', rng: miss });
  expect(saveArmy(caster(next).host)[1]?.health).toEqual([2, 2]);
  expect(next.lastTurn?.some((r) => r.kind === 'servant')).toBe(true);
});
test('a faster servant can win before hero and enemy, with one normal reward', () => {
  const battle = fight([group('lich')]);
  caster(battle).host.groups[0]!.units[0]!.initiative = 99;
  battle.enemyHp = 1;
  const checkpoint = { ...makeCheckpoint(), character: hero };
  const won = transition(
    { kind: 'battle', checkpoint, battle, encounterId: 'monster-1', returnPosition: checkpoint.position },
    { type: 'magic' },
    hit,
  );
  if (won.kind !== 'victory') throw Error('expected victory');
  expect(won.lastTurn).toHaveLength(1);
  expect(won.lastTurn?.[0]).toMatchObject({ kind: 'servant', move: 'Death Bolt', damage: 1 });
  expect(won.checkpoint.army).toEqual([group('lich')]);
  expect(won.award?.encounterId).toBe('monster-1');
  expect(restartCheckpoint(won.checkpoint, miss).army).toBeUndefined();
});
test('a Lich consumes a corpse only once and never treats a newly reserved vacancy as a corpse', () => {
  const s = fight([group('skeleton'), group('lich')]);
  const g = caster(s).host.groups[0]!;
  spillDamage({ group: g, unit: g.units[0]! }, 3);
  const burst = new Battle(s).resolveTurn('magic', { rng: miss });
  expect(burst.lastTurn).toContainEqual(expect.objectContaining({ move: 'Corpse Explosion' }));
  const again = new Battle(burst).resolveTurn('study', { slot: 'zombie', amount: 3, rng: miss });
  expect(again.lastTurn).toContainEqual(expect.objectContaining({ move: 'Death Bolt' }));
});
test('invalid save armies cannot add extra groups, duplicate a type or exceed capacity', () => {
  const one = group('lich');
  expect(validArmy([one], 'archmage')).toBe(false);
  for (const invalid of [
    [one, one],
    [{ ...one, capacity: 0 }],
    [{ ...one, health: [1, 2] }],
    [group('zombie', -1)],
    [{ ...one, kind: 'bad' }],
  ])
    expect(validArmy(invalid, 'necromancer')).toBe(false);
});

test('Empower follows each servant for two attacks even if one already acted', () => {
  const start = fight([{ kind: 'skeleton', capacity: 2, health: [2, 2] }]);
  caster(start).host.groups[0]!.units[0]!.initiative = 99;
  const first = new Battle(start).resolveTurn('empower', { slot: 'skeleton', rng: miss });
  expect(caster(first).currentResources).toBe(24);
  expect(caster(start).currentResources).toBe(26);
  const pools = (state: BattleState) =>
    state.lastTurn?.flatMap((r) => (r.kind === 'servant' ? [r.roll?.attack.original.length] : []));
  expect(pools(first)).toEqual([14, 21]);
  const second = new Battle(first).resolveTurn('magic', { rng: miss });
  expect(pools(second)).toEqual([21, 21]);
  const third = new Battle(second).resolveTurn('magic', { rng: miss });
  expect(pools(third)).toEqual([21, 14]);
  expect(pools(new Battle(third).resolveTurn('magic', { rng: miss }))).toEqual([14, 14]);
});
test('Sacrifice consumes the weakest servant, fuels a Lich and leaves a reserved vacancy', () => {
  const s = fight([{ kind: 'skeleton', capacity: 2, health: [2, 1] }, group('lich')]);
  caster(s).currentResources = 13;
  caster(s).concentration = 0.5;
  const paid = new Battle(s).resolveTurn('sacrifice', { slot: 'skeleton', rng: miss });
  expect(caster(paid)).toMatchObject({ currentResources: 15, concentration: 0.75, slots: { skeleton: 4 } });
  expect(saveArmy(caster(paid).host)[0]).toEqual({ kind: 'skeleton', capacity: 2, health: [2] });
  expect(paid.lastTurn).toContainEqual(expect.objectContaining({ move: 'Corpse Explosion' }));
  const raised = new Battle(paid).resolveTurn('raiseDead', { slot: 'skeleton', rng: miss });
  expect(saveArmy(caster(raised).host)[0]?.health).toEqual([2, 2]);
  expect(caster(raised).currentResources).toBe(15);
});
test('Sacrifice respects free capacity and works at zero Concentration', () => {
  const s = fight([group('lich')]);
  caster(s).concentration = 0;
  caster(s).host.groups[0]!.acid = { penalty: 1 };
  const paid = new Battle(s).resolveTurn('sacrifice', { slot: 'lich', rng: miss });
  expect(caster(paid).host.groups[0]!.acid).toBeUndefined();
  expect(caster(paid)).toMatchObject({ currentResources: 20, concentration: 0.25 });
  expect(new Battle(paid).canUse('sacrifice', undefined, 'lich')).toBe(false);
  expect(new Battle(paid).canUse('empower', undefined, 'lich')).toBe(false);
  expect(new Battle(paid).canUse('raiseDead', undefined, 'lich')).toBe(true);
});
test('an earlier enemy kill cancels Empower without spending Mana', () => {
  const s = fight([group('skeleton')]);
  s.initiative.enemy.successes = 100;
  s.turnOrder = [s.initiative.enemy, s.initiative.hero];
  s.enemy.stats.attack = 3;
  const lost = new Battle(s).resolveTurn('empower', { slot: 'skeleton', rng: hit });
  expect(lost.lastTurn).toContainEqual({ kind: 'lostGroup', type: 'skeleton' });
  expect(caster(lost).currentResources).toBe(28);
  caster(s).currentResources = 1;
  expect(new Battle(s).canUse('empower', undefined, 'skeleton')).toBe(false);
});

test('suppressed servants survive Study and combat without attacking or refunding inactive Mana', () => {
  const army: Army = [{ kind: 'skeleton', capacity: 6, health: [2, 1, 2, 1, 2, 1] }, group('lich', 3)];
  const start = createBattle({
    baseCharacter: hero,
    heroHp: 10,
    currentResources: 7,
    mode: 'expedition',
    army,
    enemy: fight().enemy,
    rng: miss,
  });
  const after = new Battle(start).resolveTurn('study', { slot: 'rest', amount: 1, rng: miss });
  expect(after.lastTurn?.filter((e) => e.kind === 'servant')).toHaveLength(3);
  expect(saveArmy(caster(after).host)).toEqual(army);
  expect(caster(after).currentResources).toBe(0);
  expect(new Battle(after).canUse('raiseDead', undefined, 'lich')).toBe(false);
  const dismissed = new Battle(after).resolveTurn('study', { slot: 'lich', rng: miss });
  expect(caster(dismissed).currentResources).toBe(0);
  expect(saveArmy(caster(dismissed).host)).toEqual(army.slice(0, 1));
  const released = new Battle(dismissed).resolveTurn('study', { slot: 'skeleton', rng: miss });
  expect(caster(released).currentResources).toBe(6);
  expect(saveArmy(caster(released).host)).toEqual([]);
  const restored = caster(fight(saveArmy(caster(after).host)));
  expect(restored.host.groups[0]?.units).toHaveLength(6);
  expect(saveArmy(restored.host)).toEqual(army);
});

test('map Study retains suppressed groups and explicit dismissal removes the entire group', () => {
  const army: Army = [{ kind: 'skeleton', capacity: 6, health: [1, 1, 1, 2] }, group('lich', 2)];
  const checkpoint = { ...makeCheckpoint(), character: hero, currentResources: 7, army };
  const prepared = prepareMagic(checkpoint, { type: 'prepareMagic', slot: 'rest', amount: 1 });
  expect(prepared?.army).toEqual(army);
  expect(prepareMagic(prepared!, { type: 'prepareMagic', slot: 'lich' })?.army).toEqual(army.slice(0, 1));
  expect(prepareMagic(prepared!, { type: 'prepareMagic', slot: 'skeleton' })?.army).toEqual(army.slice(1));
});
