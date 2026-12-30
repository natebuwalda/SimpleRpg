import { expect, test } from 'vitest';
import { CombatCommand } from '../src/game/combat-actions';
import { Direction } from '../src/game/types';
import { buttonCommand } from '../src/view/button-command';

test('every combat button produces the matching command and only Study, Pacts and Bind carry an amount', () => {
  for (const action of Object.values(CombatCommand)) {
    const expected = ['study', 'bind', 'ruin', 'hunger', 'torment', 'dread', 'corruption'].includes(action)
      ? { type: action, amount: 2 }
      : { type: action };
    expect(buttonCommand({ action }, { amount: 2, slot: 'immolation' })).toStrictEqual(
      action === 'study' ||
        action === 'discharge' ||
        action === 'raiseDead' ||
        action === 'empower' ||
        action === 'sacrifice'
        ? { ...expected, slot: 'immolation' }
        : expected,
    );
  }
});

test('movement and shop controls retain their targets', () => {
  expect(buttonCommand({ direction: 'up' })).toEqual({ type: 'move', direction: Direction.Up });
  expect(buttonCommand({ action: 'openShop', shop: 'black-market' })).toEqual({
    type: 'openShop',
    shop: 'black-market',
  });
});

test('expedition controls distinguish a zero-based node from a kit tier', () => {
  expect(buttonCommand({ expedition: 'enter', value: '0' })).toEqual({
    type: 'expedition',
    command: 'enter',
    node: 0,
  });
  expect(buttonCommand({ expedition: 'kit', value: '4' })).toEqual({
    type: 'expedition',
    command: 'kit',
    tier: 4,
  });
});

const invalidButtons: DOMStringMap[] = [
  { action: 'unknown' },
  { action: 'constructor' },
  { action: 'move' },
  { direction: 'diagonal' },
  { action: 'newGame' },
  { action: 'useItem' },
  { action: 'equip' },
  { action: 'openShop', shop: 'toString' },
  { expedition: 'unknown' },
  { expedition: 'preview', value: 'invalid' },
  { expedition: 'kit', value: '0' },
  { expedition: 'enter', value: '' },
  { expedition: 'enter', value: '-1' },
  { expedition: 'enter', value: '1.5' },
];
test.each(invalidButtons)('ignores an invalid or incomplete button %j', (data) => {
  expect(buttonCommand(data)).toBeNull();
});
