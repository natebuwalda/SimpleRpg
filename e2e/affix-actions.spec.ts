import { expect, test, type Page } from '@playwright/test';
import { attack, checkpoint, readCheckpoint, seed, setCombatFaces, steps } from './helpers';

declare global {
  interface Window {
    __affixLootDraws?: number[];
  }
}

const epic = 'weapon:melee:prowess:1:epic:harm,growth';
const encounterLine = {
  ...checkpoint.world,
  encounters: checkpoint.world.encounters.map((entry, i) => ({ ...entry, position: { x: 4 + i, y: 3 } })),
};

async function lootSequence(page: Page) {
  await page.addInitScript(() => {
    const random = Math.random;
    Math.random = () => window.__affixLootDraws?.shift() ?? random();
  });
}

test('a phone player can retry an Epic reward and equip and use its actions', async ({ page }) => {
  await lootSequence(page);
  await seed(page, {
    ...checkpoint,
    character: { ...checkpoint.character, classId: 'wizard' },
    world: encounterLine,
  });
  await steps(page, 'right');
  await page.evaluate(() => {
    window.__affixLootDraws = [0, 0, 0.5, 0, 0, 0.99, 0.3, 0.5, 0];
    const write = Storage.prototype.setItem;
    Storage.prototype.setItem = function (key, value) {
      if (key.endsWith('.save.v29')) {
        Storage.prototype.setItem = write;
        throw Error('Quota');
      }
      write.call(this, key, value);
    };
  });
  await attack(page, [8, 8, 8, 8, 1, 1, 1, 1, 1]);
  await expect(
    page.locator('#screen .description').filter({ hasText: /Found Tier 1 Weapon.*Epic.*Harm.*Growth/ }),
  ).toBeVisible();
  await expect(page.locator('#screen .description .rarity-epic')).toHaveText('Epic');
  expect((await readCheckpoint(page)).inventory).toEqual({});
  await page.getByRole('button', { name: 'Retry save' }).tap();
  await expect(page.getByRole('status', { name: 'Save status' })).toContainText('Adventure saved');
  expect((await readCheckpoint(page)).inventory).toEqual({ [epic]: 1 });
  await page.getByRole('button', { name: 'Return to map' }).tap();
  await page.getByText('Character', { exact: true }).click();
  await expect(page.getByLabel('Inventory')).toContainText('Harm · Growth');
  await expect(page.getByLabel('Inventory').locator('.rarity-epic')).toHaveText('Epic');
  await page.getByRole('combobox', { name: 'Weapon setup' }).selectOption(epic);
  await expect(page.getByLabel('Equipment preview')).toContainText('Harm T1');
  await page.getByRole('button', { name: 'Apply equipment' }).tap();
  await expect(page.getByRole('status', { name: 'Save status' })).toContainText('Equipment saved');
  await page.reload();
  await page.getByRole('button', { name: 'Resume', exact: true }).tap();
  expect((await readCheckpoint(page)).equipment.weapon).toBe(epic);
  await steps(page, 'right', 2);
  await setCombatFaces(page, Array(7).fill(1));
  await page.getByRole('button', { name: 'Growth', exact: true }).tap();
  await expect(page.getByRole('button', { name: 'Growth · 1 tick' })).toBeVisible();
  await setCombatFaces(page, Array(7).fill(1));
  await page.getByRole('button', { name: 'Harm', exact: true }).tap();
  await expect(page.getByLabel('Enemy health')).toHaveText('3 / 4 Health');
  await expect(page.getByRole('status', { name: 'Combat result' })).toContainText('Harm: 1 direct damage');
});

for (const viewport of [
  { width: 320, height: 568 },
  { width: 844, height: 390 },
]) {
  test(`four gear actions and Bind preview fit at ${viewport.width}×${viewport.height}`, async ({ page }) => {
    await page.setViewportSize(viewport);
    await seed(page, {
      ...checkpoint,
      character: { ...checkpoint.character, classId: 'rogue' },
      currentResources: 3,
      world: encounterLine,
      equipment: {
        weapon: 'weapon:melee:cunning:2:epic:harm,growth',
        armor: 'armor:resistance:2:epic:aid,bind',
      },
    });
    await steps(page, 'right', 1, [...Array(10).fill(1), 8, 1, 1]);
    const group = page.getByRole('group', { name: 'Gear actions' });
    await expect(group.getByRole('button')).toHaveCount(4);
    await expect(page.getByRole('button', { name: 'Run', exact: true })).toBeEnabled();
    await expect(page.getByRole('button', { name: 'Prepare', exact: true })).toBeEnabled();
    const input = page.getByRole('spinbutton', { name: 'Resources to spend' });
    await input.fill('3');
    await expect(group.getByRole('button', { name: 'Bind' })).toBeDisabled();
    await expect(input).toHaveAttribute('aria-invalid', 'true');
    await expect(input).toHaveAccessibleDescription(/Enter a whole number from 1 to 2 for Bind/);
    await input.fill('1');
    await expect(input).toHaveAttribute('aria-invalid', 'false');
    await expect(input).toHaveAccessibleDescription(/You would act first next round/);
    await expect(page.getByLabel('Bind preview')).toContainText('You would act first');
    const bind = group.getByRole('button', { name: 'Bind' });
    await setCombatFaces(page, Array(11).fill(1));
    await bind.focus();
    await page.keyboard.press('Enter');
    await expect(page.getByRole('button', { name: 'Bind · this round' })).toBeVisible();
    await expect(bind).toBeFocused();
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
      viewport.width,
    );
    expect((await bind.boundingBox())?.height).toBeGreaterThanOrEqual(48);
  });
}

test('two equipped items grant a single action at the higher tier', async ({ page }) => {
  await seed(page, {
    ...checkpoint,
    world: encounterLine,
    character: { ...checkpoint.character, classId: 'wizard' },
    equipment: { weapon: 'weapon:melee:cunning:3:rare:aid', armor: 'armor:resistance:1:rare:aid' },
  });
  await steps(page, 'right');
  const aid = page.getByRole('button', { name: 'Aid', exact: true });
  await expect(aid).toHaveCount(1);
  await expect(aid).toHaveAccessibleDescription(/3 Resources.*Restore 3 Health/);
});
