import { readCheckpoint } from './helpers';
import { sampleSkills } from '../tests/skill-fixtures';
import { test, expect } from '@playwright/test';
import { attack, checkpoint, seed, steps, walkToEncounter, worldWithSpecies } from './helpers';

declare global {
  interface Window {
    restoreProgressionTestWrites?: () => void;
  }
}

test('the map shortcut reveals skills without spending and tracks remaining points', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 568 });
  await seed(page, { ...checkpoint, progression: { ...checkpoint.progression, level: 2 } });
  const shortcut = page.getByRole('button', { name: 'Spend 2 skill points', exact: true });
  await expect(shortcut).toBeInViewport({ ratio: 1 });
  await shortcut.click();
  await expect(page.getByRole('group', { name: 'Spend skill points' })).toBeFocused();
  await expect(shortcut).toBeVisible();
  const raise = page.getByRole('button', { name: 'Raise Melee' });
  await expect(raise).toBeInViewport({ ratio: 1 });
  await raise.click();
  await expect(page.getByRole('button', { name: 'Spend 1 skill point', exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Raise Diplomacy' })).toHaveCount(0);
  await page.getByRole('button', { name: 'Raise Arcana' }).click();
  await expect.poll(async () => (await readCheckpoint(page)).progression.investments.skills.arcana).toBe(1);

  await expect(page.locator('[data-open-skills]')).toHaveCount(0);
  await page.reload();
  await page.getByRole('button', { name: 'Resume', exact: true }).click();
  await expect(page.getByLabel('Character skills')).toContainText('Arcana 2');
});

test('five wins across two waves unlock a spend and save the effective build', async ({ page }) => {
  const world = {
    ...checkpoint.world,
    encounters: checkpoint.world.encounters.map((s, index) => ({ ...s, position: { x: index + 4, y: 3 } })),
  };
  const character = { ...checkpoint.character, skills: sampleSkills(5, 0, 0) };
  await seed(page, { ...checkpoint, character, world });
  const win = async (direction: string, back = true, defense = 4) => {
    if (direction) await steps(page, direction);
    else await walkToEncounter(page);
    await attack(page, [...Array(8).fill(8), ...Array(defense).fill(1)]);
    if (back) await page.getByRole('button', { name: 'Return to map' }).click();
  };
  await win('right');
  await page.getByText('Character', { exact: true }).click();
  await expect(page.getByLabel('Character progression')).toContainText('1 / 5 total XP');
  await page.getByText('Character', { exact: true }).click();
  await steps(page, 'right');
  await win('right');
  await steps(page, 'right');
  await win('right');
  await page.reload();
  await page.getByRole('button', { name: 'Resume', exact: true }).click();
  const find = page.getByRole('button', { name: /^Find (more monsters|in next biome)$/ });
  await expect(find).toBeVisible();
  await page.evaluate(() => {
    Math.random = () => 0;
  });
  await find.click();
  await expect(find).toHaveCount(0);
  await win('', false);
  await expect(page.locator('#screen')).toContainText('Level 2 reached.');
  await page.getByRole('button', { name: 'Return to map' }).click();
  await win('', false);
  await expect(page.locator('#screen')).toContainText('0 monsters remain.');
  await page.reload();
  await page.getByRole('button', { name: 'Resume', exact: true }).click();
  await page.getByText('Character', { exact: true }).click();
  await expect(page.getByLabel('Character progression')).toContainText('Level 2');
  await page.getByRole('button', { name: 'Raise Melee', exact: true }).click();
  await expect(page.getByLabel('Character skills')).toContainText('Melee 6');
  await expect(page.getByLabel('Character progression')).toContainText('1 point available');
  await page.reload();
  await page.getByRole('button', { name: 'Resume', exact: true }).click();
  await page.getByText('Character', { exact: true }).click();
  await expect(page.getByLabel('Character skills')).toContainText('Melee 6');
});

test('failed wave generation and spending preserve the durable checkpoint', async ({ page }) => {
  await seed(page, {
    ...checkpoint,
    completedEncounterIds: checkpoint.world.encounters.map((s) => s.id),
    progression: { ...checkpoint.progression, level: 2 },
  });
  const read = () => page.evaluate(() => localStorage.getItem('simple-rpg.save.v29'));
  const before = await read();
  await page.evaluate(() => {
    const original = Storage.prototype.setItem;
    Storage.prototype.setItem = function (key, value) {
      if (key === 'simple-rpg.save.v29') throw Error('quota');
      original.call(this, key, value);
    };
  });
  const find = page.getByRole('button', { name: /^Find (more monsters|in next biome)$/ });
  await find.click();
  await expect(page.getByRole('status', { name: 'Save status' })).toContainText('cannot be saved');
  await expect(find).toBeEnabled();
  await page.getByText('Character', { exact: true }).click();
  await expect(page.getByRole('button', { name: 'Raise Prowess' })).toHaveCount(0);
  await page.getByRole('button', { name: 'Raise Arcana' }).click();
  await expect(page.getByLabel('Character progression')).toContainText('2 points available');
  expect(await read()).toBe(before);
  await page.reload();
  await page.getByRole('button', { name: 'Resume', exact: true }).click();
  await find.click();
  await expect(find).toHaveCount(0);
  await page.getByText('Character', { exact: true }).click();
  await page.getByRole('button', { name: 'Raise Arcana' }).click();
  await expect(page.getByLabel('Character skills')).toContainText('Arcana 2');
  await expect(page.getByLabel('Hero health')).toHaveText('5 / 5 Health');
});

test('two open tabs cannot spend the same point twice', async ({ page, context }) => {
  await seed(page, { ...checkpoint, progression: { ...checkpoint.progression, level: 2 } });
  const second = await context.newPage();
  await second.goto('./');
  await second.getByRole('button', { name: 'Resume', exact: true }).click();
  for (const candidate of [page, second]) {
    await candidate.bringToFront();
    await candidate.getByText('Character', { exact: true }).click();
  }
  await page.bringToFront();
  await page.getByRole('button', { name: 'Raise Melee', exact: true }).click();
  await expect(page.getByLabel('Character skills')).toContainText('Melee 3');
  await second.bringToFront();
  await second.getByRole('button', { name: 'Raise Arcana', exact: true }).click();
  await expect(second.getByRole('status', { name: 'Save status' })).toContainText('changed in another tab');
  const progress = (await readCheckpoint(page)).progression;
  expect(progress.investments).toMatchObject({ attributes: { prowess: 0 }, skills: { melee: 1 } });
});

test('Retry save commits two pending victories and their loot exactly once', async ({ page }) => {
  await page.addInitScript(() => {
    Math.random = () => 0;
  });
  const world = {
    ...checkpoint.world,
    encounters: checkpoint.world.encounters.map((s, index) => ({ ...s, position: { x: index + 4, y: 3 } })),
  };
  await seed(page, {
    ...checkpoint,
    world: worldWithSpecies(world, ['thug', 'warg', 'slime']),
    wave: 3,
    completedEncounterIds: ['slime-3'],
    progression: { ...checkpoint.progression, xp: 4 },
  });
  await page.evaluate(() => {
    const original = Storage.prototype.setItem;
    window.restoreProgressionTestWrites = () => {
      Storage.prototype.setItem = original;
    };
    Storage.prototype.setItem = function (key, value) {
      if (key.endsWith('.v29')) throw Error('quota');
      original.call(this, key, value);
    };
  });
  await steps(page, 'right');
  await attack(page, [8, 8, 8, 8, 8, 1, 1, 1, 1]);
  await page.getByRole('button', { name: 'Return to map' }).click();
  await steps(page, 'right', 2);
  await attack(page, [8, 8, 8, 8, 8, 1, 1, 1, 1]);
  await page.getByRole('button', { name: 'Return to map' }).click();
  await expect(page.getByRole('button', { name: /^Find (more monsters|in next biome)$/ })).toBeDisabled();
  await page.getByText('Character', { exact: true }).click();
  await expect(page.getByLabel('Character progression')).toContainText('Level 2 · 6 / 15 total XP');
  await expect(page.getByRole('button', { name: 'Raise Melee' })).toHaveCount(0);
  await page.evaluate(() => window.restoreProgressionTestWrites!());
  await page.getByRole('button', { name: 'Retry save' }).click();
  await expect(page.getByRole('button', { name: /^Find (more monsters|in next biome)$/ })).toBeEnabled();
  await page.reload();
  await page.getByRole('button', { name: 'Resume', exact: true }).click();
  await page.getByText('Character', { exact: true }).click();
  await expect(page.getByLabel('Character progression')).toContainText(
    'Level 2 · 6 / 15 total XP · 2 points available',
  );
  await expect(page.getByLabel('Gold balance')).toHaveText('Gold 2');
  await expect(page.getByLabel('Inventory')).toContainText('Tier 3 Weapon · Melee · +6 Prowess · Common ×2');
});

for (const viewport of [
  { width: 320, height: 568 },
  { width: 390, height: 844 },
  { width: 844, height: 390 },
]) {
  test(`advancement controls retain keyboard focus at ${viewport.width}×${viewport.height}`, async ({
    page,
  }) => {
    await page.setViewportSize(viewport);
    await seed(page, {
      ...checkpoint,
      completedEncounterIds: checkpoint.world.encounters.map((slime) => slime.id),
      progression: { ...checkpoint.progression, level: 2 },
    });
    await page.addStyleTag({
      content: '.detail-content { font-size: 20px; } .advancement-controls button { font-size: 18px; }',
    });
    const sheet = page.getByText('Character', { exact: true });
    await sheet.focus();
    await page.keyboard.press('Enter');
    const raise = page.getByRole('button', { name: 'Raise Melee', exact: true });
    await raise.focus();
    await page.keyboard.press('Enter');
    await expect(raise).toBeFocused();
    await expect(page.getByLabel('Character skills')).toContainText('Melee 3');
    await page.keyboard.press('Enter');
    await expect(sheet).toBeFocused();
    await expect(page.getByLabel('Character skills')).toContainText('Melee 4');
    const find = page.getByRole('button', { name: /^Find (more monsters|in next biome)$/ });
    await find.focus();
    await page.keyboard.press('Enter');
    await expect(find).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Move up' })).toBeFocused();
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
      viewport.width,
    );
  });
}
