import { expect, test } from 'vitest';
import { Battle } from '../src/game/battle';
import { classActions } from '../src/game/combat-actions';
import { transition } from '../src/game/session';
import { parseCheckpoint } from '../src/game/save';
import { validMugBonus } from '../src/game/loot';
import { createSlimeBattle, makeCheckpoint } from './fixtures';

const miss = () => 0;
const thief = {
  ...makeCheckpoint().character,
  classId: 'rogue' as const,
  specialization: 'masterThief' as const,
};
function hit(dice: number) {
  return () => (dice-- > 0 ? 0.75 : 0);
}
function enter() {
  const cp = makeCheckpoint();
  const checkpoint = {
    ...cp,
    character: thief,
    progression: { ...cp.progression, level: 10 },
    currentResources: 2,
    position: { x: 14, y: 15 },
  };
  const fight = transition({ kind: 'exploring', checkpoint }, { type: 'move', direction: 'right' }, miss);
  if (fight.kind !== 'battle') throw Error('Expected fight');
  return fight;
}
test('Master Thief retains the Rogue actions. Mug requires acting first and stacks', () => {
  expect(classActions(thief)).toEqual(['exploit', 'prepare', 'mug']);
  const fight = enter();
  expect(new Battle(fight.battle).canUse('mug')).toBe(false);
  const ready = new Battle(fight.battle).resolveTurn('melee', { rng: miss });
  expect(new Battle(ready).canUse('mug')).toBe(true);
  expect(
    new Battle({ ...ready, turnOrder: [ready.initiative.enemy, ready.initiative.hero] }).canUse('mug'),
  ).toBe(false);
  const ordinary = createSlimeBattle(5, { ...thief, specialization: undefined }, 1, miss);
  const normal = new Battle(ordinary).resolveTurn('melee', { rng: miss });
  expect(new Battle(normal).canUse('mug')).toBe(false);
});
test('Mug converts even on a miss without generating a new stack. A blocked hit pays nothing', () => {
  const battle = enter().battle;
  const ready = new Battle(battle).resolveTurn('melee', { rng: miss });
  for (const rng of [miss, () => 0.75]) {
    const blocked = new Battle({
      ...ready,
      enemy: { ...ready.enemy, stats: { ...ready.enemy.stats, defense: 20 } },
    }).resolveTurn('mug', { rng });
    expect(blocked.classAction).toMatchObject({ stacks: 0n, currentResources: 3, stealthed: false });
    expect(blocked.lastTurn).toContainEqual(expect.objectContaining({ kind: 'mug', earned: false }));
  }
});
test('damage reserves one payout even at full capacity, escape discards it, killing blows pay once', () => {
  let active = enter();
  for (let i = 0; i < 4; i++) {
    const next = transition(active, { type: 'melee' }, miss);
    if (next.kind !== 'battle') throw Error('Expected fight');
    active = next;
  }
  const mugged = transition(active, { type: 'mug' }, hit(1));
  if (mugged.kind !== 'battle') throw Error('Expected fight');
  expect(mugged.battle.classAction).toMatchObject({ stacks: 0n, currentResources: 5, muggedStacks: 4n });
  expect(mugged.checkpoint.gold).toBe(active.checkpoint.gold);
  const more = new Battle(mugged.battle).resolveTurn('melee', { rng: miss });
  expect(new Battle(more).canUse('mug')).toBe(false);
  const escaped = transition(mugged, { type: 'run' }, miss);
  if (escaped.kind !== 'exploring') throw Error('Expected escape');
  expect(escaped.checkpoint.consumables).toEqual(active.checkpoint.consumables);
  expect(escaped.checkpoint.gold).toBe(active.checkpoint.gold);
  const again = transition(escaped, { type: 'move', direction: 'right' }, miss);
  expect(again).not.toHaveProperty('battle.classAction.muggedStacks');
  for (const end of [
    transition(active, { type: 'mug' }, hit(5), miss),
    transition(mugged, { type: 'melee' }, hit(5), miss),
  ]) {
    if (end.kind !== 'victory') throw Error('Expected victory');
    expect(end.award?.loot).toMatchObject({ gold: 1, mugGold: '4', mugItem: 'health-potion:common:1' });
    const id = 'health-potion:common:1';
    expect(end.checkpoint.consumables[id]).toBe((active.checkpoint.consumables[id] ?? 0) + 1);
    expect(parseCheckpoint(JSON.stringify(end.checkpoint))?.gold).toBe('5');
  }
  expect(validMugBonus({ mugGold: '4' }, 5, true)).toBe(true);
  expect(validMugBonus({ mugGold: '3' }, 5, true)).toBe(false);
  expect(validMugBonus({ mugGold: '4' }, 5, false)).toBe(false);
});

test('two stacks earn only gold and Mug consumables require three stacks at the current tier', () => {
  const state = enter();
  if (state.battle.classAction.kind !== 'exploit') throw Error('Expected rogue');
  const end = transition(
    { ...state, battle: { ...state.battle, classAction: { ...state.battle.classAction, stacks: 2n } } },
    { type: 'mug' },
    hit(5),
    miss,
  );
  if (end.kind !== 'victory') throw Error('Expected victory');
  expect(end.award?.loot.mugGold).toBe('2');
  expect(end.award?.loot).not.toHaveProperty('mugItem');
  const mugItem = 'health-potion:common:2';
  expect(validMugBonus({ mugItem }, 5, true)).toBe(false);
  expect(validMugBonus({ mugGold: '4', mugItem }, 5, true)).toBe(false);
  expect(validMugBonus({ mugGold: '6', mugItem }, 5, true)).toBe(true);
  expect(validMugBonus({ mugGold: '6', mugItem: 'bad' }, 5, true)).toBe(false);
  expect(validMugBonus({ mugGold: '6', mugItem }, 1, true)).toBe(false);
});
