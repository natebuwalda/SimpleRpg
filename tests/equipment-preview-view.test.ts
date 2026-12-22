import { expect, test } from 'vitest';
import { EquipmentComparison } from '../src/view/equipment';
import { makeCheckpoint } from './fixtures';

test('reports gained and lost actions when the stats are equal', () => {
  const checkpoint = {
    ...makeCheckpoint(),
    equipment: { weapon: 'weapon:melee:cunning:1:rare:growth', armor: null },
  } as const;
  const info = new EquipmentComparison(checkpoint, {
    weapon: 'weapon:melee:cunning:1:rare:harm',
    armor: null,
  });
  expect(info.stats.every((stat) => !stat.changed)).toBe(true);
  expect(info.actions).toEqual(
    expect.arrayContaining([
      { label: 'Harm', before: null, after: 1 },
      { label: 'Growth', before: 1, after: null },
    ]),
  );
  expect(info.actions).toHaveLength(2);
});

test('reports a tier change when another source remains equipped', () => {
  const checkpoint = {
    ...makeCheckpoint(),
    equipment: { weapon: 'weapon:melee:prowess:1:rare:aid', armor: 'armor:resistance:3:rare:aid' },
  } as const;
  expect(new EquipmentComparison(checkpoint, { ...checkpoint.equipment, armor: null }).actions).toEqual([
    { label: 'Aid', before: 3, after: 1 },
  ]);
});

test('shows resources removed by a lower equipment cap', () => {
  const base = makeCheckpoint();
  const checkpoint = {
    ...base,
    character: { ...base.character, classId: 'cleric' },
    currentResources: 7,
    equipment: { weapon: null, armor: 'armor:resistance:1' },
  } as const;
  expect(new EquipmentComparison(checkpoint, { weapon: null, armor: null }).stats).toContainEqual(
    expect.objectContaining({
      label: 'Current Resources',
      before: '7',
      after: '5',
      changed: true,
    }),
  );
});
