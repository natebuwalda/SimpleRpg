import { Battle } from '../src/game/battle';
import { Progression } from '../src/game/progression';
import { expect, test, vi } from 'vitest';
import { createCharacterDraft, finishCharacter } from '../src/game/creation';
import { transition } from '../src/game/session';
import { createSlimeBattle as createBattle, makeCheckpoint } from './fixtures';

test('starter weapon selects offense and Magic improves only that attack', () => {
  const checkpoint = makeCheckpoint();
  const warrior = { ...checkpoint.character, classId: 'warrior' as const };
  const wizard = { ...warrior, classId: 'wizard' as const };
  expect(createBattle(5, warrior)).toMatchObject({ offense: 'melee', heroPools: { attack: 5, defense: 4 } });
  expect(createBattle(5, wizard)).toMatchObject({ offense: 'magic', heroPools: { attack: 4, defense: 4 } });
  const progress = new Progression({ ...checkpoint.progression, level: 2 }).spendPoint({
    group: 'skills',
    key: 'magic',
  });
  expect(createBattle(5, new Progression(progress).applyTo(wizard)).heroPools.attack).toBe(5);
  expect(createBattle(5, new Progression(progress).applyTo(warrior)).heroPools.attack).toBe(5);
});

test('unauthorized attacks consume neither turns nor RNG, and Magic uses the usual damage rule', () => {
  const checkpoint = makeCheckpoint();
  checkpoint.character = { ...checkpoint.character, classId: 'wizard' };
  checkpoint.equipment.weapon = 'weapon:magic:resistance:1';
  checkpoint.position = { x: 14, y: 15 };
  const state = transition({ kind: 'exploring', checkpoint }, { type: 'move', direction: 'right' });
  const rng = vi.fn(() => 0);
  expect(transition(state, { type: 'melee' }, rng)).toBe(state);
  expect(rng).not.toHaveBeenCalled();
  const battle = createBattle(5, checkpoint.character, 1, () => 0);
  expect(new Battle(battle).resolveTurn('magic', { rng })).toMatchObject({ result: 'active', enemyHp: 3 });
  let die = 0;
  expect(new Battle(battle).resolveTurn('magic', { rng: () => (die++ < 4 ? 0.8 : 0) })).toMatchObject({
    result: 'victory',
    lastTurn: [{ attacker: 'hero' }],
  });
});

test('creation requires an explicitly chosen class', () => {
  const { character } = makeCheckpoint();
  expect(createCharacterDraft().classId).toBeNull();
  expect(finishCharacter({ ...character, classId: null })).toBeNull();
  expect(finishCharacter({ ...character, classId: 'wizard' })).toMatchObject({ classId: 'wizard' });
});
