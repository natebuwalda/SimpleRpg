import { projectAdventure } from '../src/game/roster';
import { sampleSkills } from './skill-fixtures';
import { expect, test } from 'vitest';
import { type CharacterData } from '../src/game/character';
import { createCheckpoint } from '../src/game/world';
import { parseCheckpoint as parseSave, parseRoster } from '../src/game/save';
import { writeRoster } from '../src/infrastructure/roster-storage';
import { currentRosterFixture, makeCheckpoint } from './fixtures';

const scholar: CharacterData = {
  classId: 'warrior',
  name: 'Moss',
  attributes: { prowess: 1, cunning: 5, resistance: 2 },
  skills: sampleSkills(0, 5, 0),
};
const warrior: CharacterData = {
  classId: 'warrior',
  name: 'Fern',
  attributes: { prowess: 5, cunning: 1, resistance: 2 },
  skills: sampleSkills(5, 0, 0),
};
test.each([
  [scholar, 3],
  [warrior, 7],
] as const)('retains allocated character and its Health range %j', (character, maxHp) => {
  for (let hp = 1; hp <= maxHp; hp++) {
    const cp = {
      ...makeCheckpoint(),
      version: 24 as const,
      character,
      hp,
      completedEncounterIds: ['slime-2' as const],
    };
    let value = '';
    expect(
      writeRoster(
        {
          setItem(key, raw) {
            expect(key).toBe('simple-rpg.save.v29');
            value = raw;
          },
        },
        currentRosterFixture({
          slots: [
            { id: '00000000-0000-4000-8000-000000000001', revision: 1, status: 'active', checkpoint: cp },
          ],
        }),
      ),
    ).toBe(true);
    expect(parseSave(JSON.stringify(projectAdventure(parseRoster(value)!.slots[0])))).toEqual(cp);
  }
  for (const hp of [0, maxHp + 1, 1.5])
    expect(parseSave(JSON.stringify({ ...makeCheckpoint(), version: 24, character, hp }))).toBeNull();
});
test('checkpoint construction copies the chosen build and derives its full Health', () => {
  const input = structuredClone(scholar),
    cp = createCheckpoint(makeCheckpoint().world, input);
  expect(cp).toMatchObject({ version: 24, hp: 7, character: scholar });
  input.attributes.prowess = 5;
  input.skills.melee = 5;
  input.name = 'Changed';
  expect(cp.character).toEqual(scholar);
});
