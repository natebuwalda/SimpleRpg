import { expect, it } from 'vitest';
import { combatMotion } from '../src/view/combat-motion';
import { createSlimeBattle } from './fixtures';
import { createStarterCharacter } from '../src/game/character';
import type { TurnRolls } from '../src/game/types';

const battle = createSlimeBattle(5, createStarterCharacter(), 1, () => 0);
const pool = (successes: number) => ({ original: [], bonus: [], successes });
function attack(successes: number, damage: number, absorbed = 0): TurnRolls[number] {
  return {
    kind: 'attack',
    attacker: 'hero',
    absorbed,
    roll: { attack: pool(successes), defense: pool(successes - damage), damage },
  };
}
it('plays resolved weapon rolls in order and distinguishes a miss from a block', () => {
  const rolls = [attack(0, 0), attack(3, 2, 2), attack(5, 4, 1), { kind: 'split' }] satisfies TurnRolls;
  expect(combatMotion({ ...battle, offense: 'ranged' }, rolls)).toMatchObject([
    { kind: 'ranged', label: 'MISS' },
    { kind: 'ranged', label: 'BLOCK' },
    { kind: 'ranged', label: '−3' },
    { kind: 'split' },
  ]);
});
it('ignores redraws and skips the prefix of a resumed item turn', () => {
  const lastTurn = [attack(1, 1)];
  expect(combatMotion({ ...battle, lastTurn }, lastTurn)).toEqual([]);
  expect(
    combatMotion({ ...battle, lastTurn, heroPending: true }, [
      ...lastTurn,
      { kind: 'heal', amount: 2, roll: pool(2), currentResources: 0 },
    ]),
  ).toMatchObject([{ kind: 'heal', label: '+2' }]);
});
it('groups consecutive undead attacks without combining distinct targets', () => {
  const hit = {
    kind: 'servant',
    type: 'skeleton',
    move: 'Slash',
    roll: { attack: pool(1), defense: pool(0), damage: 1 },
    damage: 1,
    opponent: 'Sly',
  } as const;
  expect(combatMotion(battle, [hit, hit, { ...hit, opponent: 'Mok' }])).toMatchObject([
    { from: 'skeleton', to: 'Sly', label: '−2' },
    { to: 'Mok', label: '−1' },
  ]);
});
