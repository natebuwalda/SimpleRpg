import { expect, test } from '@playwright/test';
import { attack, checkpoint, readCheckpoint, seed, setCombatFaces, steps } from './helpers';

test('a phone player reads both sides of combat and opens an effect without acting', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 568 });
  await seed(page, {
    ...checkpoint,
    position: { x: 14, y: 15 },
    character: { ...checkpoint.character, classId: 'rogue' },
    currentResources: 2,
    activeElixir: { item: 'cunning-elixir:rare:1', remaining: 2 },
    overextended: 1,
  });
  const hero = page.getByRole('group', { name: 'Hero effects' });
  const enemy = page.getByRole('group', { name: 'Enemy effects' });
  const elixir = hero.getByRole('button', { name: 'Cunning Elixir · 2 victories' });
  await expect(hero.getByRole('button', { name: 'Overextended · 1 victory' })).toBeVisible();
  await steps(page, 'right');
  await expect(page.locator('.combat-stats')).toHaveCSS('display', 'grid');
  await attack(page, Array(20).fill(1));
  await expect(enemy.getByRole('button', { name: 'Exploit ×1' })).toBeVisible();
  const before = await readCheckpoint(page);
  const result = page.getByRole('status', { name: 'Combat result' });
  const lastTurn = await result.textContent();
  await elixir.focus();
  await page.keyboard.press('Enter');
  await expect(elixir).toHaveAttribute('aria-expanded', 'true');
  await expect(page.locator('#hero-effect-detail')).toContainText('Each victory counts toward expiry');
  expect(await readCheckpoint(page)).toEqual(before);
  await expect(result).toHaveText(lastTurn!);
  await attack(page, Array(20).fill(1));
  await expect(elixir).toHaveAttribute('aria-expanded', 'true');
  await expect(enemy.getByRole('button', { name: 'Exploit ×2' })).toBeVisible();
  const rows = page.locator('.combat-result').getByRole('listitem');
  await expect(rows).toHaveText([/^You.*no damage.*Exploit stack/, /^Slime.*no damage/]);
  await expect(rows.locator('.player-damage, .monster-damage')).toHaveCount(0);
  await page.getByText('Roll details', { exact: true }).tap();
  await expect(page.getByLabel('Full turn result')).toContainText('0 vs 0 → 0 damage');
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
});

test('an expired focused Shield chit returns focus to the basic attack', async ({ page }) => {
  await page.setViewportSize({ width: 844, height: 390 });
  await seed(page, {
    ...checkpoint,
    position: { x: 14, y: 15 },
    character: { ...checkpoint.character, classId: 'wizard' },
    equipment: { weapon: 'weapon:magic:prowess:1', armor: null },
  });
  await steps(page, 'right');
  await setCombatFaces(page, Array(15).fill(1));
  await page.getByRole('button', { name: 'Study', exact: true }).tap();
  const shield = page.getByRole('button', { name: 'Shield · 1 block' });
  await shield.focus();
  await page.keyboard.press('Enter');
  await expect(page.locator('#hero-effect-detail')).toContainText('Blocks up to 1 damage per hit');
  const release = page.getByRole('button', { name: 'Release Shield', exact: true });
  await expect(release).toBeEnabled();
  await setCombatFaces(page, Array(15).fill(1));
  await release.evaluate((button: HTMLButtonElement) => button.click());
  await expect(shield).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Magic', exact: true })).toBeFocused();
});

test('choosing another action preserves chits and the partially resolved turn', async ({ page }) => {
  const potion = 'resource-potion:common:1';
  await seed(page, {
    ...checkpoint,
    position: { x: 14, y: 15 },
    consumables: { [potion]: 1 },
    equipment: { weapon: 'weapon:melee:prowess:1', armor: null },
  });
  await steps(page, 'right', 1, [...Array(8).fill(1), 8, 1, 1]);
  await expect(page.getByRole('list', { name: 'Turn Order' }).getByRole('listitem').first()).toContainText(
    'Slime',
  );
  await setCombatFaces(page, Array(20).fill(1));
  await page.getByRole('button', { name: 'Momentum', exact: true }).tap();
  for (let turn = 0; turn < 4; turn++) await attack(page, Array(20).fill(1));
  const momentum = page.getByRole('button', { name: 'Momentum ×1' });
  await momentum.tap();
  await page.getByText('Items', { exact: true }).tap();
  await setCombatFaces(page, [8, ...Array(22).fill(1)]);
  await page.getByRole('button', { name: 'Use item' }).tap();
  await expect(page.getByText('Choose another action to finish this turn.')).toBeVisible();
  await expect(page.getByLabel('Resources', { exact: true })).toHaveText('5 / 5 Resources');
  await expect(momentum).toHaveAttribute('aria-expanded', 'true');
  await expect(page.getByLabel('Hero health')).toHaveText('4 / 7 Health');
  const rows = page.locator('.combat-result').getByRole('listitem');
  await expect(rows).toHaveText([/^Slime.*1 damage/]);
  await attack(page, Array(20).fill(1));
  await expect(rows).toHaveText([/^Slime.*1 damage/, /^You.*no damage/]);
  await expect(page.getByText('Choose another action to finish this turn.')).toHaveCount(0);
  await expect(page.getByLabel('Hero health')).toHaveText('4 / 7 Health');
  expect((await readCheckpoint(page)).consumables[potion]).toBe(1);
});
