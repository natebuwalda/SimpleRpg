import { expect, test } from '@playwright/test';
import type { EncounterPlacement } from '../src/game/types';
import { attack, checkpoint, readCheckpoint, seed, setCombatFaces, steps } from './helpers';

test('desktop combat groups health, Resources, and initiative by ownership', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 720 });
  await seed(page, {
    ...checkpoint,
    position: { x: 14, y: 15 },
    character: { ...checkpoint.character, name: 'Gerrin' },
  });
  await steps(page, 'right');
  const hero = page.getByRole('region', { name: 'Gerrin', exact: true });
  const enemy = page.getByRole('region', { name: 'Slime', exact: true });
  await expect(hero.getByLabel('Hero health')).toBeVisible();
  await expect(hero.getByLabel('Resources', { exact: true })).toBeVisible();
  await expect(enemy.getByLabel('Enemy health')).toBeVisible();
  await expect(enemy.getByLabel('Monster rarity')).toHaveText('Common');
  await expect(enemy.getByLabel('Resources', { exact: true })).toHaveCount(0);
  await expect(hero.getByRole('heading')).toHaveCSS('font-family', /^Georgia/);
  await expect(enemy.getByRole('heading')).toHaveCSS(
    'font-size',
    await hero.getByRole('heading').evaluate((heading) => getComputedStyle(heading).fontSize),
  );
  const [heroBox, enemyBox, orderBox] = await Promise.all([
    hero.boundingBox(),
    enemy.boundingBox(),
    page.getByRole('list', { name: 'Turn Order' }).boundingBox(),
  ]);
  expect(heroBox!.x).toBeLessThan(enemyBox!.x);
  expect(orderBox!.x).toBeGreaterThan(heroBox!.x + heroBox!.width);
  const stage = (await page.locator('#canvas').boundingBox())!;
  expect(stage.width).toBeGreaterThan(750);
  expect(stage.y).toBeGreaterThan(heroBox!.y + heroBox!.height);
  expect(enemyBox!.y + enemyBox!.height).toBeLessThan(stage.y);
  await expect(page.locator('#canvas canvas')).toHaveAttribute('width', '640');
  await expect(page.locator('.battle-location')).toContainText('Wave 1');
  for (const selector of ['.context-region', '.result-region']) {
    expect((await page.locator(selector).boundingBox())!.y).toBeGreaterThan(stage.y + stage.height);
  }
});

test('stacked enemy effects and expanded details stay clear of the battlefield', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  const encounters: EncounterPlacement[] = [
    {
      id: 'monster-1',
      species: 'cerberus',
      rarity: 'epic',
      affixes: ['frenzied', 'regenerating'],
      position: { x: 15, y: 15 },
    },
    { id: 'monster-2', species: 'raider', rarity: 'common', affixes: [], position: { x: 8, y: 8 } },
    { id: 'monster-3', species: 'wyrm', rarity: 'common', affixes: [], position: { x: 10, y: 10 } },
  ];
  await seed(page, {
    ...checkpoint,
    wave: 7,
    waveRules: 'rarity',
    character: { ...checkpoint.character, classId: 'wizard' },
    position: { x: 14, y: 15 },
    world: { ...checkpoint.world, encounters },
    equipment: { weapon: 'weapon:melee:prowess:1:rare:harm', armor: null },
  });
  await steps(page, 'right');
  await setCombatFaces(page, Array(60).fill(1));
  await page.getByRole('button', { name: 'Harm', exact: true }).click();
  const enemy = page.locator('.combat-enemy');
  await expect(enemy.locator('.status-chit')).toHaveCount(3);
  for (const [width, height] of [
    [1280, 800],
    [980, 601],
    [320, 568],
  ] as const) {
    await page.setViewportSize({ width, height });
    for (const expanded of [false, true]) {
      if (expanded) await enemy.getByRole('button', { name: 'Frenzied' }).click();
      await expect(enemy.locator('#enemy-effect-detail')).toBeVisible({ visible: expanded });
      const card = (await enemy.boundingBox())!;
      const scene = (await page.locator('#canvas').boundingBox())!;
      expect(card.y + card.height).toBeLessThanOrEqual(scene.y);
    }
    await enemy.getByRole('button', { name: 'Frenzied' }).click();
  }
});

test('desktop combat keeps supporting panes in their columns and shares outcome styling', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 720 });
  await seed(page, { ...checkpoint, position: { x: 15, y: 14 } });
  await steps(page, 'down', 1, [1, 1, 1, 1, 1, 1, 8, 1, 1]);
  const current = page.getByRole('region', { name: 'Current turn' });
  await expect(current.getByRole('heading', { name: 'Current turn' })).toBeVisible();
  await expect(current).toContainText('vs 4d10 defense');
  const character = page.locator('.hero-region [data-character-sheet]');
  await expect(character.locator('summary')).toHaveCSS('font-family', /^Georgia/);
  await character.locator('summary').click();
  await expect(character.getByLabel('Combat pools').locator('strong')).toHaveText(['5d10', '4d10']);
  const commands = page.locator('.context-region');
  const items = commands.locator('[data-items-panel]');
  await expect(items.locator('summary')).toHaveCSS('font-family', /^Georgia/);
  await items.locator('summary').click();
  await expect(items.getByLabel('Selected item').locator('p').first()).toHaveText(
    'Tier 1 Common Health Potion',
  );
  const preview = items.locator('.player-healing');
  await expect(preview).toHaveText('2 Health');
  await attack(page, [8, 1, 1, 1, 1, 1, 1, 8, 1, 1, 1, 1, 1, 1, 1, 1]);
  const rolls = commands.locator('[data-roll-details]');
  await expect(rolls.locator('summary')).toHaveCSS('font-family', /^Georgia/);
  await rolls.locator('summary').click();
  await expect(rolls).toHaveCSS('position', 'static');
  await expect(current.locator('.turn-rolls').first()).toBeVisible();
  const damage = current.locator('.player-damage');
  await expect(damage).toHaveText('1 damage');
  const damageColor = await damage.evaluate((el) => getComputedStyle(el).color);
  await expect(rolls.locator('.player-damage')).toHaveCSS('color', damageColor);
  await rolls.locator('summary').press('Escape');
  await setCombatFaces(page, Array(7).fill(1));
  await items.getByRole('button', { name: 'Use item' }).click();
  const healing = current.locator('.player-healing');
  await expect(healing).toHaveText('1 Health restored');
  const history = commands.locator('[data-combat-log]');
  await expect(history.locator('summary')).toHaveCSS('font-family', /^Georgia/);
  await history.locator('summary').click();
  await expect(history.locator('.player-healing')).toHaveCSS(
    'color',
    await healing.evaluate((el) => getComputedStyle(el).color),
  );
  await expect(history.locator('.player-damage')).toHaveText('1 damage');
  await history.locator('summary').focus();
  await page.setViewportSize({ width: 640, height: 360 });
  await expect(page.locator('.detail-region [data-combat-log]')).toHaveAttribute('open', '');
  await expect(page.locator('[data-combat-log] summary')).toBeFocused();
});

test('short landscape fits the turn and next attack and keeps the open roll details on resize', async ({
  page,
}) => {
  await page.setViewportSize({ width: 640, height: 360 });
  await seed(page, {
    ...checkpoint,
    position: { x: 14, y: 15 },
    equipment: {
      weapon: 'weapon:melee:cunning:2:epic:harm,growth',
      armor: 'armor:resistance:2:epic:aid,bind',
    },
  });
  await steps(page, 'right');
  const canvas = page.locator('#canvas canvas');
  await expect(canvas).toHaveAttribute('width', '384');
  await expect(canvas).toHaveAttribute('height', '224');
  await attack(page, Array(60).fill(1));
  const current = page.locator('.combat-result');
  const next = page.getByRole('button', { name: 'Strike', exact: true });
  await expect(current).toBeInViewport();
  await expect(next).toBeInViewport();
  const resultRows = current.getByRole('listitem');
  const orderRows = page.getByRole('list', { name: 'Turn Order' }).getByRole('listitem');
  const result = await resultRows.allTextContents();
  const order = await orderRows.allTextContents();
  const beforeResize = await readCheckpoint(page);
  await page.locator('[data-roll-details] summary').click();
  for (const [width, height] of [
    [360, 640],
    [640, 360],
  ] as const) {
    await page.setViewportSize({ width, height });
    await expect(canvas).toHaveAttribute('width', width < height ? '352' : '384');
    if (width < height) {
      const frame = (await page.locator('.world-frame').boundingBox())!;
      const stage = (await canvas.boundingBox())!;
      expect(frame.width - stage.width).toBeLessThanOrEqual(8);
      const momentum = (await page.getByRole('button', { name: 'Momentum', exact: true }).boundingBox())!;
      expect(momentum.width).toBeGreaterThan(120);
      expect(momentum.height).toBeGreaterThanOrEqual(48);
    }
    await expect(resultRows).toHaveText(result);
    await expect(orderRows).toHaveText(order);
    await expect(next).toBeEnabled();
    await expect(page.locator('[data-roll-details]')).toHaveAttribute('open', '');
    await expect(current).toBeInViewport({ ratio: 1 });
    await expect(next).toBeInViewport({ ratio: 1 });
    expect(await readCheckpoint(page)).toEqual(beforeResize);
  }
  await page.getByRole('button', { name: 'Run', exact: true }).click();
  await expect(canvas).toHaveAttribute('width', '640');
  await expect(canvas).toHaveAttribute('height', '640');
  await expect(page.getByLabel('Position')).toHaveText('14, 15');
});

test('combat history starts closed and preserves completed rounds when opened', async ({ page }) => {
  await page.setViewportSize({ width: 640, height: 360 });
  await seed(page, { ...checkpoint, position: { x: 14, y: 15 } });
  await steps(page, 'right');
  const current = page.getByRole('region', { name: 'Current turn' });
  const history = page.locator('[data-combat-log]');
  await attack(page, Array(25).fill(1));
  await expect(current).toContainText('0 defense successes');
  await expect(history.locator('summary')).toHaveText('Combat log');
  await expect(history).not.toHaveAttribute('open', '');
  for (let turn = 0; turn < 4; turn++) await attack(page, Array(25).fill(1));
  await history.locator('summary').tap();
  await expect(current).toBeInViewport({ ratio: 1 });
  await history.getByRole('heading', { name: 'Round 5' }).scrollIntoViewIfNeeded();
  const next = page.getByRole('button', { name: 'Strike', exact: true });
  await expect(current).toBeInViewport({ ratio: 1 });
  await expect(next).toBeInViewport({ ratio: 1 });
  await attack(page, Array(25).fill(1));
  await expect(history).toHaveAttribute('open', '');
  await expect(history.getByRole('heading')).toHaveText([
    'Round 1',
    'Round 2',
    'Round 3',
    'Round 4',
    'Round 5',
    'Round 6',
  ]);
});
test('portrait combat opens log and rolls without changing the turn or losing focus', async ({ page }) => {
  await page.setViewportSize({ width: 393, height: 852 });
  await seed(page, { ...checkpoint, position: { x: 14, y: 15 } });
  await steps(page, 'right');
  await attack(page, [8, 8, ...Array(28).fill(1)]);
  const turn = page.getByRole('region', { name: 'Current turn' });
  const before = await turn.textContent();
  const log = page.getByRole('button', { name: 'Log & rolls', exact: true });
  const items = page.locator('[data-items-panel] summary');
  for (const control of [items, log]) {
    const { width, height } = (await control.boundingBox())!;
    expect(width).toBeGreaterThanOrEqual(48);
    expect(height).toBeGreaterThanOrEqual(48);
  }
  await log.click();
  const drawer = page.getByRole('dialog', { name: 'Combat log' });
  const close = drawer.getByRole('button', { name: 'Close', exact: true });
  await expect(close).toBeFocused();
  await expect(drawer.getByRole('heading', { name: 'Round 1' })).toBeVisible();
  await expect(drawer.getByRole('heading', { name: 'Turn result' })).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(drawer).not.toBeVisible();
  await expect(log).toBeFocused();
  await log.click();
  await close.click();
  await expect(log).toBeFocused();
  await expect(turn).toHaveText(before!);
});
