import { describe, it, expect, vi } from 'vitest';
import { parseRoster } from '../src/game/save';
import { loadRoster, writeRoster } from '../src/infrastructure/roster-storage';
import { getSaveKeys } from '../src/game/save-keys';
import { characterId, currentRosterFixture, makeCheckpoint } from './fixtures';
export const slot = (i = 1) => ({
  id: characterId(i),
  revision: 1,
  status: 'active' as const,
  checkpoint: makeCheckpoint(),
});
export const roster = (n = 1) =>
  currentRosterFixture({ slots: Array.from({ length: n }, (_, i) => slot(i + 1)) });
describe('combined roster', () => {
  it('accepts zero or ten independent slots and duplicate names', () => {
    for (const n of [0, 10]) expect(parseRoster(JSON.stringify(roster(n)))).toEqual(roster(n));
  });
  it.each([
    'capacity',
    'duplicate',
    'id',
    'revision',
    'overflow',
    'status',
    'budget',
    'name',
    'health',
    'world',
    'slimes',
    'position',
    'completion',
  ])('rejects whole document for %s', (kind) => {
    const r = roster();
    const s = r.slots[0],
      c = s.adventure!.checkpoint;
    switch (kind) {
      case 'capacity':
        r.slots = roster(11).slots;
        break;
      case 'duplicate':
        r.slots.push(structuredClone(s));
        break;
      case 'id':
        Object.assign(s, { id: 'Rowan' });
        break;
      case 'revision':
        s.revision = 0;
        break;
      case 'overflow':
        s.revision = Number.MAX_SAFE_INTEGER + 1;
        break;
      case 'status':
        Object.assign(s.adventure!, { status: 'battle' });
        break;
      case 'budget':
        s.shared.character.skills.melee = 5;
        break;
      case 'name':
        s.shared.character.name = ' ';
        break;
      case 'health':
        c.hp = 100;
        break;
      case 'world':
        c.world.width = 400;
        break;
      case 'slimes':
        c.world.encounters[1] = c.world.encounters[0];
        break;
      case 'position':
        c.position = { x: 0, y: 0 };
        break;
      case 'completion':
        Object.assign(c, { completedEncounterIds: ['bad'] });
    }
    expect(parseRoster(JSON.stringify(r))).toBeNull();
  });
  it('returns canonical independent snapshots', () => {
    const input = { ...roster(), extra: 'drop' };
    const parsed = parseRoster(JSON.stringify(input))!;
    expect(parsed).toEqual(roster());
    parsed.slots[0].shared.character.name = 'changed';
    expect(input.slots[0].shared.character.name).not.toBe('changed');
  });
  it('checks the current key before the Forest pilot source', () => {
    const storage = { getItem: vi.fn((_key: string): string | null => null) };
    expect(loadRoster(storage).status).toBe('empty');
    expect(storage.getItem.mock.calls).toEqual([
      ['simple-rpg.save.v30'],
      ['simple-rpg.save.v29'],
      ['simple-rpg.save.v28'],
      ['simple-rpg.save.v27'],
      ['simple-rpg.save.v26'],
      ['simple-rpg.save.v25'],
      ['simple-rpg.save.v24'],
      ['simple-rpg.save.v23'],
      ['simple-rpg.save.v22'],
      ['simple-rpg.save.v21'],
      ['simple-rpg.save.v20'],
      ['simple-rpg.save.v19'],
      ['simple-rpg.save.v18'],
      ['simple-rpg.save.v17'],
      ['simple-rpg.save.v16'],
    ]);
    storage.getItem.mockImplementation(() => '{');
    expect(loadRoster(storage).status).toBe('invalid');
    storage.getItem.mockImplementation(() => {
      throw Error();
    });
    expect(loadRoster(storage).status).toBe('unavailable');
  });
  it('writes validated combined data only and isolates acceptance', () => {
    expect(getSaveKeys('/SimpleRpg/').current).toBe('simple-rpg.save.v30');
    expect(getSaveKeys('/SimpleRpg/acceptance/').current).toBe('simple-rpg.acceptance.save.v30');
    const storage = { setItem: vi.fn() };
    expect(writeRoster(storage, roster())).toBe(true);
    expect(storage.setItem).toHaveBeenCalledTimes(1);
    expect(writeRoster(storage, roster(11))).toBe(false);
    expect(storage.setItem).toHaveBeenCalledTimes(1);
  });
});
