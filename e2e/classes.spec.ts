import { expect, test } from '@playwright/test';
import {
  attack,
  checkpoint,
  createCharacter,
  seed,
  setCombatFaces,
  steps,
  walkToEncounter,
  readCheckpoint,
} from './helpers';

test('a Wizard keeps the draft through Back and a failed Begin, then casts Magic', async ({ page }) => {
  await page.goto('./');
  await page.getByRole('button', { name: 'New Character' }).click();
  await expect(page.getByRole('combobox', { name: 'Class' })).toHaveValue('');
  await createCharacter(page, { ...checkpoint.character, classId: 'wizard' });
  const back = page.getByRole('button', { name: 'Back', exact: true });
  await back.click();
  await back.click();
  await expect(page.getByRole('combobox', { name: 'Class' })).toHaveValue('wizard');
  await page.getByRole('button', { name: 'Next: skills' }).click();
  await page.getByRole('button', { name: 'Review character' }).click();
  await expect(page.getByLabel('Creation attack pool')).toHaveText('6d10');
  await page.evaluate(() => {
    const setItem = Storage.prototype.setItem;
    let failOnce = true;
    Storage.prototype.setItem = function (key, value) {
      if (key.endsWith('.save.v29') && failOnce) {
        failOnce = false;
        throw Error('quota');
      }
      setItem.call(this, key, value);
    };
    Math.random = () => 0;
  });
  const begin = page.getByRole('button', { name: 'Begin adventure' });
  await begin.click();
  await expect(page.getByRole('status', { name: 'Creation result' })).toBeVisible();
  await expect(page.getByLabel('Character class')).toHaveText('Wizard');
  await begin.click();
  await expect(page.getByLabel('Position')).toBeVisible();
  const spawn = (await readCheckpoint(page)).world.spawn;
  await expect(page.getByLabel('Position')).toHaveText(`${spawn.x}, ${spawn.y}`);
  await walkToEncounter(page);
  await expect(page.getByRole('button', { name: 'Strike', exact: true })).toHaveCount(0);
  await attack(page, [8, 8, 8, 8, 8, 8, 1, 1, 1, 1]);
  await expect(page.getByRole('heading', { name: 'Victory!' })).toBeVisible();
});

test('Magic investment improves Magic and Reload and Restart keep the Wizard action', async ({ page }) => {
  await seed(page, {
    ...checkpoint,
    position: { x: 3, y: 3 },
    hp: 1,
    character: { ...checkpoint.character, classId: 'wizard' },
    equipment: { weapon: 'weapon:magic:resistance:1', armor: null },
    world: {
      ...checkpoint.world,
      encounters: [
        {
          id: 'slime-1',
          rarity: 'common' as const,
          affixes: [],
          species: 'slime' as const,
          position: { x: 4, y: 3 },
        },
        ...checkpoint.world.encounters.slice(1),
      ],
    },
    progression: { ...checkpoint.progression, level: 2 },
  });
  await page.getByText('Character', { exact: true }).click();
  await expect(page.getByLabel('Combat pools')).toHaveText('Magic 4d10 · Defense 6d10');
  await page.getByRole('button', { name: 'Raise Magic', exact: true }).click();
  await expect(page.getByLabel('Combat pools')).toHaveText('Magic 5d10 · Defense 6d10');
  await page.reload();
  await page.getByRole('button', { name: 'Resume', exact: true }).click();
  await steps(page, 'right');
  const magic = page.getByRole('button', { name: 'Magic', exact: true });
  await expect(page.locator('.combat-result')).toHaveText('Magic 5d10 vs 4d10 defense.');
  await setCombatFaces(page, [1, 1, 1, 1, 1, 1, 1, 1, 1, 8, 1, 1, 1, 1, 1, 1, 1, 1]);
  await magic.focus();
  await page.keyboard.press('Enter');
  await expect(page.getByRole('heading', { name: 'Defeated' })).toBeVisible();
  await page.getByRole('button', { name: 'Restart adventure', exact: true }).click();
  await steps(page, 'right');
  await expect(magic).toBeEnabled();
  await expect(page.locator('.combat-result')).toHaveText('Magic 5d10 vs 4d10 defense.');
});

for (const viewport of [
  { width: 320, height: 568 },
  { width: 390, height: 844 },
  { width: 844, height: 390 },
]) {
  test(`held Magic input cannot queue a turn at ${viewport.width}×${viewport.height}`, async ({ page }) => {
    await page.setViewportSize(viewport);
    await seed(page, {
      ...checkpoint,
      position: { x: 14, y: 15 },
      character: { ...checkpoint.character, classId: 'wizard' },
      equipment: { weapon: 'weapon:magic:resistance:1', armor: null },
    });
    await steps(page, 'right');
    const magic = page.getByRole('button', { name: 'Magic', exact: true });
    const box = (await magic.boundingBox())!;
    expect(box.height).toBeGreaterThanOrEqual(48);
    expect(box.x + box.width).toBeLessThanOrEqual(viewport.width);
    const now = new Date();
    await page.clock.install({ time: now });
    await page.clock.pauseAt(new Date(now.getTime() + 60_000));
    await setCombatFaces(page, [8, 8, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1]);
    await magic.focus();
    await page.keyboard.press('Enter');
    await page.keyboard.down(' ');
    await expect(magic).toBeDisabled();
    await page.clock.runFor(300);
    await expect(magic).toBeEnabled();
    await page.keyboard.up(' ');
    await expect(magic).toBeFocused();
    await expect(page.getByLabel('Enemy health')).toHaveText('2 / 4 Health');
  });
}
