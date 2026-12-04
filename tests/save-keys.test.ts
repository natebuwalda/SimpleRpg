import { expect, test } from 'vitest';
import { getSaveKeys } from '../src/game/save-keys';

test('production uses the Forest pilot roster key', () => {
  expect(getSaveKeys('/SimpleRpg/').current).toEqual('simple-rpg.save.v25');
});
test('acceptance saves are isolated from production', () => {
  expect(getSaveKeys('/SimpleRpg/acceptance/').current).toEqual('simple-rpg.acceptance.save.v25');
});
