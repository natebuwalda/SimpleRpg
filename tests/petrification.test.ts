import { test, expect } from 'vitest';
import { Battle, createBattle } from '../src/game/battle';
import { bossStats } from '../src/game/bosses';
import { createStarterCharacter } from '../src/game/character';
import { enemyDetails } from '../src/view/enemy-details';
import { rankRound } from '../src/game/battle-rules';
import { transition } from '../src/game/session';
import { makeCheckpoint } from './fixtures';
const miss = () => 0;
function gaze(stacks = 0, faster = true, tier = 4) {
  const hero = createStarterCharacter();
  const state = createBattle({
    heroHp: 5,
    baseCharacter: { ...hero, skills: { ...hero.skills, willpower: 2 } },
    enemy: { kind: 'boss', bossId: 'stone-basilisk', stats: bossStats('stone-basilisk', 16), tier },
    rng: miss,
  });
  const initiative = {
    hero: { ...state.initiative.hero, successes: 5 },
    enemy: { ...state.initiative.enemy, successes: faster ? 6 : 0 },
  };
  return {
    ...state,
    bossTurns: 2,
    bossEffects: { ...state.bossEffects, petrification: stacks },
    initiative,
    turnOrder: rankRound(initiative, 0, stacks),
  };
}
test.each([
  [0, 3],
  [1, 3],
  [2, 2],
  [3, 1],
  [4, 0],
])('Gaze rolls Resistance + Willpower and adds the shortfall for %i successes', (hits, added) => {
  let dice = hits;
  const next = new Battle(gaze()).resolveTurn('melee', { rng: () => (dice-- > 0 ? 0.8 : 0) });
  expect(next.bossEffects.petrification).toBe(added);
  expect(next.lastTurn?.at(0)).toMatchObject({
    kind: 'bossGaze',
    tier: 4,
    roll: { successes: hits, original: expect.any(Array) },
    added,
  });
  const roll = next.lastTurn?.at(0);
  if (roll?.kind === 'bossGaze') expect(roll.roll.original).toHaveLength(4);
  expect(new Battle(next).pools).toEqual({ attack: 5 - added, defense: Math.floor((4 * (5 - added)) / 5) });
  expect(next.lastTurn?.at(1)).toMatchObject({
    kind: 'attack',
    roll: { attack: { original: Array(5 - added).fill(1) } },
  });
  expect(next.turnOrder.find((a) => a.combatant === 'hero')?.successes).toBe(5 - added);
  expect(next.initiative.hero.successes).toBe(5);
});
test.each([true, false])(
  'Avert Eyes spends the action and removes one stack with faster Basilisk = %s',
  (faster) => {
    const start = gaze(4, faster);
    const next = new Battle(start).resolveTurn('avertEyes', { rng: miss });
    expect(next.lastTurn).toEqual([{ kind: 'avertEyes', removed: 1, stacks: 3 }]);
    expect(next.bossEffects.petrification).toBe(3);
    expect(next.enemyHp).toBe(start.enemyHp);
    expect(next.bossTurns).toBe(3);
    expect(next.turnOrder.find((a) => a.combatant === 'hero')?.successes).toBe(2);
    expect(new Battle(next).resolveTurn('avertEyes')).toBe(next);
    expect(new Battle({ ...start, heroPending: true }).canUse('avertEyes')).toBe(false);
    expect(new Battle({ ...start, bossTurns: 1 }).canUse('avertEyes')).toBe(false);
    const attack = new Battle(next).resolveTurn('melee', { rng: miss });
    expect(attack.lastTurn?.find((e) => e.kind === 'attack' && e.attacker === 'enemy')).toMatchObject({
      roll: { defense: { original: [1] } },
    });
  },
);
test('five stacks stop a slower hero immediately and award no victory', () => {
  const checkpoint = makeCheckpoint();
  const result = transition(
    { kind: 'battle', checkpoint, battle: gaze(3), returnPosition: checkpoint.position, encounterId: 'boss' },
    { type: 'melee' },
    miss,
  );
  expect(result).toMatchObject({
    kind: 'defeat',
    settlement: { result: 'defeat' },
    lastTurn: [{ kind: 'bossGaze', added: 2, stacks: 5 }],
  });
  expect(result).not.toHaveProperty('award');
});
test.each([
  [0, 'safe'],
  [1, 'safe'],
  [2, 'danger'],
  [3, 'danger'],
  [4, 'critical'],
] as const)('danger at %i stacks has a text warning alongside color', (stacks, risk) => {
  const cue = enemyDetails(gaze(stacks)).cue;
  expect(cue).toContain('data-gaze-risk="' + risk + '"');
  expect(cue).toContain(
    ['Gaze nonlethal', 'Gaze nonlethal', 'Gaze can kill', 'Gaze can kill', 'Failed Gaze save is fatal'].at(
      stacks,
    ),
  );
  expect(cue).toContain('Avert Eyes');
});
