import { Battle } from '../src/game/battle';
import { expect, test } from 'vitest';
import { Wave, isWave, MAX_WAVE } from '../src/game/waves';
import { World, restartCheckpoint } from '../src/game/world';
import { transition } from '../src/game/session';
import { createSlimeBattle as createBattle, makeCheckpoint } from './fixtures';

test('slime stats scale from the original baseline within the recorded dice limit', () => {
  for (const level of [1, 2, 3, 1022]) {
    expect(isWave(level)).toBe(true);
    expect(new Wave(level).monsterStats('slime', 'legacy-slime')).toEqual({
      maxHp: level + 2,
      attack: level + 2,
      defense: level + 2,
      initiative: level + 2,
      xp: level,
    });
  }
  for (const invalid of [0, -1, 1.1, 1023, Infinity, '2', null]) expect(isWave(invalid)).toBe(false);
});

test('level two uses four dice on defense and attack', () => {
  const checkpoint = makeCheckpoint();
  const battle = createBattle(checkpoint.hp, checkpoint.character, 2, () => 0);
  const turn = new Battle(battle).resolveTurn('melee', { rng: () => 0 });
  expect(turn.enemyHp).toBe(4);
  expect(turn.lastTurn).toMatchObject([
    { kind: 'attack', roll: { defense: { original: Array(4).fill(1) } } },
    { kind: 'attack', roll: { attack: { original: Array(4).fill(1) } } },
  ]);
  let roll = 0;
  expect(new Battle(battle).resolveTurn('melee', { rng: () => (roll++ < 5 ? 0.8 : 0) })).toMatchObject({
    result: 'victory',
    lastTurn: [{ attacker: 'hero' }],
  });
});

test('Find advances only a cleared wave and Restart restores level one', () => {
  const checkpoint = makeCheckpoint();
  const cleared = {
    ...checkpoint,
    completedEncounterIds: checkpoint.world.encounters.map((slime) => slime.id),
  };
  const next = new World(cleared).findMoreMonsters({ random: () => 0 });
  expect(next.wave).toBe(2);
  expect(next.completedEncounterIds).toEqual([]);
  expect(new World(next).findMoreMonsters()).toBe(next);
  const final = { ...cleared, wave: MAX_WAVE, waveRules: 'legacy-slime' as const };
  expect(new World(final).findMoreMonsters()).toBe(final);
  expect(restartCheckpoint(next)).toMatchObject({
    wave: 1,
    world: checkpoint.world,
    progression: checkpoint.progression,
  });
});

test('a level eleven victory can grant three player levels at once', () => {
  const checkpoint = makeCheckpoint();
  checkpoint.progression.curve = 'flat-v1';
  checkpoint.wave = 11;
  checkpoint.waveRules = 'legacy-slime';
  checkpoint.position = { x: 14, y: 15 };
  checkpoint.progression.xp = 4;
  checkpoint.progression.level = 15;
  checkpoint.progression.investments.skills.melee = 14;
  let initiativeDie = 0;
  const battle = transition({ kind: 'exploring', checkpoint }, { type: 'move', direction: 'right' }, () =>
    initiativeDie++ < 6 ? 0.8 : 0,
  );
  let roll = 0;
  const won = transition(battle, { type: 'melee' }, () => (roll++ < 19 ? 0.8 : 0));
  expect(won).toMatchObject({
    kind: 'victory',
    xpAwarded: 11,
    levelGained: true,
    checkpoint: { progression: { level: 18, xp: 0 } },
  });
});

test('the final slime wave is clearable within the recorded dice limit', () => {
  const checkpoint = makeCheckpoint();
  checkpoint.wave = MAX_WAVE;
  checkpoint.waveRules = 'legacy-slime';
  checkpoint.position = { x: 14, y: 15 };
  checkpoint.completedEncounterIds = ['slime-2', 'slime-3'];
  checkpoint.progression.level = 1020;
  checkpoint.progression.investments.skills.melee = 1019;
  let initiativeDie = 0;
  const battle = transition({ kind: 'exploring', checkpoint }, { type: 'move', direction: 'right' }, () =>
    initiativeDie++ < 6 ? 0.8 : 0,
  );
  let roll = 0;
  const won = transition(battle, { type: 'melee' }, () => (roll++ < 1024 ? 0.8 : 0));
  expect(won).toMatchObject({ kind: 'victory', xpAwarded: 1022 });
  if (won.kind !== 'victory') throw Error('Expected a victory');
  const attack = won.lastTurn?.[0];
  if (attack?.kind !== 'attack') throw Error('Expected a hero attack');
  expect(attack.roll.defense.original).toHaveLength(1024);
  expect(new World(won.checkpoint).findMoreMonsters()).toBe(won.checkpoint);
});

test('victory reports credited rather than nominal XP at the player numeric limit', () => {
  const checkpoint = makeCheckpoint();
  checkpoint.position = { x: 14, y: 15 };
  checkpoint.progression.curve = 'flat-v1';
  checkpoint.progression.level = Number.MAX_SAFE_INTEGER - 10;
  checkpoint.progression.xp = 4;
  let initiativeDie = 0;
  const battle = transition({ kind: 'exploring', checkpoint }, { type: 'move', direction: 'right' }, () =>
    initiativeDie++ < 6 ? 0.8 : 0,
  );
  let roll = 0;
  expect(transition(battle, { type: 'melee' }, () => (roll++ < 5 ? 0.8 : 0))).toMatchObject({
    kind: 'victory',
    xpAwarded: 0,
    checkpoint: { progression: checkpoint.progression },
  });
});
