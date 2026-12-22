import { expect, test } from '@playwright/test';
import { checkpoint, readCheckpoint, readRoster, slotId, steps } from './helpers';

test('a saved version 26 Adventure resumes and writes version 29 without replacing the old save', async ({
  page,
}) => {
  const oldKey = 'simple-rpg.save.v26';
  const newKey = 'simple-rpg.save.v29';
  const { navigation: _baseNavigation, ...skills } = checkpoint.character.skills;
  const { navigation: _investedNavigation, ...investedSkills } = checkpoint.progression.investments.skills;
  const old = JSON.stringify({
    version: 26,
    slots: [
      {
        id: slotId,
        revision: 4,
        status: 'active',
        checkpoint: {
          ...checkpoint,
          hp: 3,
          position: { x: 4, y: 3 },
          gold: '17',
          character: { ...checkpoint.character, skills },
          progression: {
            ...checkpoint.progression,
            investments: { ...checkpoint.progression.investments, skills: investedSkills },
          },
        },
      },
    ],
  });
  await page.addInitScript(
    ({ key, contents }) => {
      if (!localStorage.getItem(key)) localStorage.setItem(key, contents);
    },
    { key: oldKey, contents: old },
  );
  await page.goto('./');
  await page.getByRole('button', { name: 'Resume', exact: true }).click();
  await expect(page.getByLabel('Position')).toHaveText('4, 3');
  await expect(page.getByLabel('Hero health')).toHaveText('3 / 5 Health');
  expect(await page.evaluate((key) => localStorage.getItem(key), newKey)).toBeNull();

  await steps(page, 'right');
  await expect(page.getByRole('status', { name: 'Save status' })).toContainText('Adventure saved');
  const modeSave = (await readRoster(page)).slots[0];
  expect(modeSave).toMatchObject({
    revision: 5,
    expedition: null,
    adventure: { status: 'active', checkpoint: { hp: 3, position: { x: 5, y: 3 } } },
    shared: { gold: '17', ownedKitTiers: [1], character: { skills: { ...skills, navigation: 0 } } },
  });
  expect(modeSave.adventure?.checkpoint).not.toHaveProperty('character');
  expect(await page.evaluate((key) => localStorage.getItem(key), oldKey)).toBe(old);

  await page.reload();
  await page.getByRole('button', { name: 'Resume', exact: true }).click();
  await expect(page.getByLabel('Position')).toHaveText('5, 3');
  expect((await readCheckpoint(page)).gold).toBe('17');
});
