import { readCheckpoint, readRoster } from './helpers';
import { expect, test } from '@playwright/test';
import {
  attack,
  checkpoint,
  createCharacter,
  seed,
  setCombatFaces,
  steps,
  worldWithSpecies,
} from './helpers';

const adjacent = { x: 14, y: 15 };
const wizard = { ...checkpoint.character, classId: 'wizard' as const };

test('creation explains the class choices and previews Nuke damage', async ({ page }) => {
  await page.goto('./');
  await page.getByRole('button', { name: 'New Character', exact: true }).click();
  const classPicker = page.getByRole('combobox', { name: 'Class', exact: true });
  await expect(classPicker).toHaveAccessibleDescription(
    /Warriors start with Strike.*Cunning \+ Arcana sets Nuke power and total Preparation.*any weapon attack/,
  );
  await createCharacter(page, wizard);
  await expect(page.getByLabel('Creation Nuke damage')).toHaveText('4 base damage');
  await expect(page.getByText(/half of Cunning .* Arcana/)).toBeVisible();
});

test('a saved Warrior builds Momentum, keeps it through Strike, and starts fresh after Run', async ({
  page,
}) => {
  await seed(page, {
    ...checkpoint,
    position: adjacent,
    equipment: { weapon: 'weapon:melee:cunning:1', armor: null },
  });
  await steps(page, 'right');
  const momentum = page.getByRole('button', { name: 'Momentum', exact: true });
  const stacks = page.getByRole('button', { name: /^Momentum ×/ });
  const pools = page.getByLabel('Battle Strike and Defense');
  await expect(momentum).toBeEnabled();
  await expect(stacks).toHaveCount(0);
  await expect(page.getByLabel('Momentum cost')).toHaveText('Momentum 4d10 · Cost 0');
  await expect(pools).toHaveText('Strike 5d10 · Defense 4d10');
  await setCombatFaces(page, [8, ...Array(7).fill(1), 8, 1, 1, 1, 1, 1, 1, 8]);
  await momentum.tap();
  await expect(page.getByLabel('Hero health')).toHaveText('5 / 5 Health');
  await expect(stacks).toHaveAccessibleName('Momentum ×1');
  await expect(pools).toHaveText('Strike 6d10 · Defense 5d10');
  await page.getByText('Roll details', { exact: true }).click();
  await expect(page.getByLabel('Your attack dice')).toContainText('8, 1, 1, 1');
  await expect(page.getByLabel('Your defense dice')).toContainText('1, 1, 1, 1, 8');
  await attack(page, Array(18).fill(1));
  await expect(stacks).toHaveAccessibleName('Momentum ×1');
  await page.getByRole('button', { name: 'Run', exact: true }).tap();
  await page.reload();
  await page.getByRole('button', { name: 'Resume', exact: true }).tap();
  await steps(page, 'right');
  await expect(momentum).toBeEnabled();
  await expect(stacks).toHaveCount(0);
  await expect(page.getByRole('button', { name: /^(Exploit|Nuke)$/ })).toHaveCount(0);
});

test('a slime can defend against Nuke and the later Wizard victory persists', async ({ page }) => {
  await seed(page, { ...checkpoint, position: adjacent, hp: 2, character: wizard });
  await page.getByText('Character', { exact: true }).click();
  await expect(page.getByLabel('Character Nuke damage', { exact: true })).toHaveText('Nuke · 4 base damage');
  await steps(page, 'right');
  await expect(page.getByLabel('Concentration', { exact: true })).toHaveText('Concentration 100%');
  await expect(page.getByLabel('Nuke damage', { exact: true })).toHaveText('2 before Defense');
  await page.getByRole('button', { name: 'Study', exact: true }).tap();
  await page.getByRole('radio', { name: 'Nuke', exact: true }).check();
  await expect(page.getByRole('spinbutton')).toBeHidden();
  await expect(page.getByRole('dialog')).toContainText('Full Nuke power · 4 free');
  await setCombatFaces(page, Array(7).fill(1));
  await page.getByRole('button', { name: 'Prepare Nuke', exact: true }).tap();
  await expect(page.getByLabel('Nuke damage', { exact: true })).toHaveText('4 before Defense');
  const nuke = page.getByRole('button', { name: 'Nuke', exact: true });
  const result = page.getByRole('status', { name: 'Combat result' });
  await setCombatFaces(page, Array(7).fill(1));
  await nuke.tap();
  await expect(page.getByRole('button', { name: /Casting: Nuke/ })).toBeVisible();
  await expect(page.getByLabel('Enemy health')).toHaveText('4 / 4 Health');
  await setCombatFaces(page, [10, 1, 1, 1, 8, ...Array(7).fill(1)]);
  await nuke.tap();
  await expect(result).toContainText('Nuke: 2 damage. Slime blocked 2 of 4 with Defense.');
  await expect(page.getByLabel('Enemy health')).toHaveText('2 / 4 Health');
  await page.getByText('Roll details', { exact: true }).click();
  await expect(page.getByLabel('Slime defense dice')).toContainText(
    'Original: 10, 1, 1, 1. Bonus: 8. Successes: 2.',
  );
  await expect(page.getByLabel('Your attack dice')).toHaveCount(0);
  await setCombatFaces(page, [1, 1, 1, 1]);
  await nuke.tap();
  await expect(page.getByRole('heading', { name: 'Victory!' })).toBeVisible();
  await expect(result).toContainText('Nuke: 4 damage. Slime blocked 0 of 4 with Defense.');
  const stored = await readCheckpoint(page);
  expect((await readRoster(page)).version).toBe(30);
  expect(stored).toMatchObject({
    ...checkpoint,
    preparations: { nuke: 1 },
    inventory: expect.any(Object),
    gold: '1',
    position: adjacent,
    character: wizard,
    hp: 2,
    completedEncounterIds: ['slime-1'],
    progression: { ...checkpoint.progression, xp: 1 },
  });
  await page.reload();
  await page.getByRole('button', { name: 'Resume', exact: true }).tap();
  await expect(page.getByLabel('Hero health')).toHaveText('2 / 5 Health');
  await page.getByText('Character', { exact: true }).click();
  await expect(page.getByLabel('Character Nuke damage', { exact: true })).toHaveText('Nuke · 4 base damage');
});

test('a slower Wizard can choose Nuke but cannot cast after defeat', async ({ page }) => {
  await seed(page, { ...checkpoint, position: adjacent, character: wizard, hp: 1 });
  await steps(page, 'right', 1, [1, 1, 1, 1, 1, 1, 8, 1, 1]);
  const nuke = page.getByRole('button', { name: 'Nuke', exact: true });
  await expect(nuke).toBeEnabled();
  await setCombatFaces(page, [8, 1, 1, 1, 1, 1, 1]);
  await nuke.tap();
  await expect(page.getByRole('heading', { name: 'Defeated' })).toBeVisible();
  await expect(page.getByRole('status', { name: 'Combat result' })).not.toContainText('Nuke');
});

for (const viewport of [
  { width: 320, height: 568 },
  { width: 390, height: 844 },
  { width: 844, height: 390 },
]) {
  for (const name of ['Momentum', 'Nuke'] as const) {
    test(`${name} stays reachable and ignores held input at ${viewport.width}×${viewport.height}`, async ({
      page,
    }) => {
      await page.setViewportSize(viewport);
      const character = name === 'Momentum' ? checkpoint.character : wizard;
      await seed(page, {
        ...checkpoint,
        character,
        position: adjacent,
        equipment:
          name === 'Momentum' ? { weapon: 'weapon:melee:cunning:1', armor: null } : checkpoint.equipment,
        wave: 3,
        world: worldWithSpecies(checkpoint.world, ['zombie', 'thug', 'warg']),
      });
      await steps(page, 'right');
      const action = page.getByRole('button', { name, exact: true });
      await expect(action).toBeEnabled();
      await page
        .locator('.four-combat-actions')
        .evaluate((controls) => controls.scrollIntoView({ block: 'center' }));
      const box = (await action.boundingBox())!;
      expect(box.width).toBeGreaterThanOrEqual(48);
      expect(box.height).toBeGreaterThanOrEqual(48);
      expect(box.y + box.height).toBeLessThanOrEqual(viewport.height);
      expect(box.x + box.width).toBeLessThanOrEqual(viewport.width);
      const now = new Date();
      await page.clock.install({ time: now });
      await page.clock.pauseAt(new Date(now.getTime() + 60_000));
      await setCombatFaces(page, Array(name === 'Momentum' ? 24 : 12).fill(1));
      await action.focus();
      await page.keyboard.press('Enter');
      await page.keyboard.down(' ');
      await expect(action).toBeDisabled();
      await page.clock.runFor(300);
      if (name === 'Momentum') await expect(action).toBeDisabled();
      else await expect(action).toBeEnabled();
      await page.keyboard.up(' ');
      await page.clock.runFor(300);
      await expect(
        name === 'Momentum' ? page.getByRole('button', { name: 'Strike', exact: true }) : action,
      ).toBeFocused();
      await expect(page.getByRole('status', { name: 'Combat result' })).toHaveText(/^Turn 1\./);
      if (name === 'Momentum')
        await expect(page.getByRole('button', { name: /^Momentum ×/ })).toHaveAccessibleName('Momentum ×1');
      else {
        await expect(page.getByLabel('Enemy health')).toHaveText('5 / 5 Health');
        await expect(page.getByRole('button', { name: /Casting: Nuke/ })).toBeVisible();
      }
    });
  }
}
