import { expect, test } from '@playwright/test';
import { legacyWorld } from '../tests/skill-fixtures';
import { checkpoint, readCheckpoint, seed, slotId, steps } from './helpers';

test('a phone player can cancel, retry and persist a one-time Skill respec', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 568 });
  await page.goto('./');
  const oldKey = 'simple-rpg.save.v23';
  const currentKey = 'simple-rpg.save.v29';
  const old = JSON.stringify({
    version: 23,
    slots: [
      {
        id: slotId,
        revision: 1,
        status: 'active',
        checkpoint: {
          ...checkpoint,
          world: legacyWorld(checkpoint.world),
          initialWorld: legacyWorld(checkpoint.initialWorld),
          version: 21,
          position: { x: 6, y: 6 },
          gold: '17',
          character: {
            ...checkpoint.character,
            classId: 'wizard',
            skills: { combat: 2, subterfuge: 2, lore: 1 },
          },
          progression: {
            ...checkpoint.progression,
            level: 2,
            xp: 6,
            investments: {
              ...checkpoint.progression.investments,
              skills: { combat: 1, subterfuge: 0, lore: 0 },
            },
          },
          equipment: { weapon: 'weapon:prowess-resistance:1', armor: null },
        },
      },
    ],
  });
  await page.evaluate(({ oldKey, old }) => localStorage.setItem(oldKey, old), { oldKey, old });
  await page.reload();
  const choose = page.getByRole('button', { name: 'Choose Skills' });
  await expect(page.getByRole('button', { name: 'Resume', exact: true })).toHaveCount(0);
  await choose.click();
  await page.getByRole('button', { name: 'Increase magic' }).click();
  await page.getByRole('button', { name: 'Cancel' }).click();
  await choose.click();
  await expect(page.getByLabel('Skill points remaining')).toHaveText('12 points left');
  for (const [skill, value] of [
    ['magic', 5],
    ['defense', 5],
    ['speed', 2],
  ] as const) {
    for (let count = 0; count < value; count++)
      await page.getByRole('button', { name: 'Increase ' + skill }).click();
  }
  await page.getByRole('button', { name: 'Review character' }).click();
  await page.evaluate((key) => {
    const write = Storage.prototype.setItem;
    Storage.prototype.setItem = function (name, value) {
      if (name === key) {
        Storage.prototype.setItem = write;
        throw Error('Quota');
      }
      write.call(this, name, value);
    };
  }, currentKey);
  const save = page.getByRole('button', { name: 'Save Skills' });
  await save.click();
  await expect(page.getByRole('status', { name: 'Creation result' })).toContainText(/sav/i);
  expect(await page.evaluate((key) => localStorage.getItem(key), currentKey)).toBeNull();
  await save.click();
  await expect(page.getByLabel('Position')).toHaveText('6, 6');
  await page.getByText('Character', { exact: true }).click();
  await expect(page.getByLabel('Character progression')).toContainText('2 points available');
  await expect(page.getByLabel('Combat pools')).toHaveText('Magic 9d10 · Defense 8d10');
  expect((await readCheckpoint(page)).gold).toBe('17');
  expect(await page.evaluate((key) => localStorage.getItem(key), oldKey)).toBe(old);
  await page.reload();
  await expect(choose).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Resume', exact: true })).toBeVisible();
});

test('a Rogue can swap equal-pool weapons and build an Exploit stack from a blocked Ranged attack', async ({
  page,
}) => {
  const ranged = 'weapon:ranged:prowess:1';
  await seed(page, {
    ...checkpoint,
    position: { x: 14, y: 15 },
    equipment: { weapon: 'weapon:melee:prowess:1', armor: null },
    inventory: { [ranged]: 1 },
    currentResources: 1,
    character: {
      ...checkpoint.character,
      classId: 'rogue',
      skills: { ...checkpoint.character.skills, ranged: 2, evasion: 1 },
    },
  });
  await page.getByText('Character', { exact: true }).click();
  await page.getByRole('combobox', { name: 'Weapon setup' }).selectOption(ranged);
  await expect(page.getByLabel('Equipment preview')).toContainText(/Ranged.*7d10/);
  await page.getByRole('button', { name: 'Apply equipment' }).click();
  await expect(page.getByLabel('Combat pools')).toHaveText('Ranged 7d10 · Defense 4d10');
  await steps(page, 'right');
  await expect(page.getByRole('button', { name: 'Melee', exact: true })).toHaveCount(0);
  await page.evaluate(() => {
    Math.random = () => 0;
  });
  await page.getByRole('button', { name: 'Ranged', exact: true }).click();
  await expect(page.getByLabel('Enemy health')).toHaveText('4 / 4 Health');
  await expect(page.getByRole('button', { name: 'Exploit ×1' })).toBeVisible();
});
