import { expect, test, type Page } from '@playwright/test';
import { createServer } from 'vite';
import { BIOME_IDS } from '../src/game/biomes';
import { BOSSES, BOSS_IDS_BY_BIOME, type BossId } from '../src/game/bosses';
import { Wave } from '../src/game/waves';
import { RARITY_ENCOUNTER_IDS } from '../src/game/types';
import { isWalkable, STEP_OFFSETS } from '../src/game/terrain';
import {
  attack,
  checkpoint,
  fixtureGeometry,
  readCheckpoint,
  seed,
  setCombatFaces,
  steps,
  wrapCheckpoint,
} from './helpers';
import {
  battleSpritePixelOrigin,
  captureStage,
  expectOutlinedMapSprites,
  mapSpriteOrigin,
  spritePixelMismatches,
} from './sprite-pixels';

const potion = 'health-potion:common:1';
const origin = { x: 9, y: 12 };
const entrance = { x: 10, y: 12 };
const bossPosition = { x: 12, y: 12 };
const room = {
  entrance,
  bossPosition,
  bossId: 'dire-boar' as const,
  footprint: Array.from({ length: 9 }, (_, index) => ({
    x: 11 + (index % 3),
    y: 11 + Math.floor(index / 3),
  })),
};
const geometry = fixtureGeometry(24, 24);
const tiles = geometry.tiles.map((row, y) =>
  [...row]
    .map((tile, x) => {
      if (x < 10 || x > 14 || y < 10 || y > 14) return tile;
      if ((x === 10 && y === 12) || room.footprint.some((cell) => cell.x === x && cell.y === y)) return '0';
      return '4';
    })
    .join(''),
);
const positions = [
  { x: 9, y: 11 },
  { x: 5, y: 4 },
  { x: 6, y: 4 },
];

function blockOneWrite(page: Page) {
  return page.evaluate(() => {
    const write = Storage.prototype.setItem;
    Storage.prototype.setItem = function (key, value) {
      if (key.endsWith('.save.v30')) {
        Storage.prototype.setItem = write;
        throw Error('Quota');
      }
      write.call(this, key, value);
    };
  });
}

async function bossSpriteOrigin(page: Page, bossId: BossId) {
  // These shorter silhouettes have room to sit two pixels above the shadow.
  const lift = ['slymok', 'dire-boar', 'cave-bear', 'stone-basilisk'].includes(bossId) ? 2 : 0;
  const tile = await mapSpriteOrigin(page, bossPosition);
  await expectOutlinedMapSprites(page, [tile], 'boss');
  return { x: tile.x, y: tile.y - lift };
}

async function expectBattleSprite(page: Page, bossId: string, size: number, feet: number, dx = 0, dy = 0) {
  const sprite = `./sprites/bosses/${bossId}-battle.png`;
  const dimensions = await page.evaluate(async (src) => {
    const image = new Image();
    image.src = src;
    await image.decode();
    return [image.naturalWidth, image.naturalHeight];
  }, sprite);
  expect(dimensions).toEqual([size, size]);
  const origin = battleSpritePixelOrigin(page, 'enemy', size, feet);
  origin.x += dx;
  origin.y += dy;
  if (bossId === 'bandit-lord') {
    origin.x += 32;
    origin.y -= 8;
  }
  await expect.poll(() => spritePixelMismatches(page, sprite, origin)).toBeLessThanOrEqual(1);
}

async function expectBackdrop(page: Page, biome: string) {
  const stage = await captureStage(page);
  const matches = await page.evaluate(
    async ({ biome, width, height, shot }) => {
      const readPixels = async (src: string, crop: boolean) => {
        const image = new Image();
        image.src = src;
        await image.decode();
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const context = canvas.getContext('2d')!;
        context.imageSmoothingEnabled = false;
        if (crop) {
          const scale = Math.max(width / image.width, height / image.height);
          const scaledWidth = image.width * scale;
          const scaledHeight = image.height * scale;
          context.drawImage(
            image,
            (width - scaledWidth) / 2,
            (height - scaledHeight) / 2,
            scaledWidth,
            scaledHeight,
          );
        } else {
          context.drawImage(image, 0, 0);
        }
        return context.getImageData(0, 0, width, 32).data;
      };
      const [expected, rendered] = await Promise.all([
        readPixels('./sprites/backgrounds/' + biome + '.png', true),
        readPixels('data:image/png;base64,' + shot, false),
      ]);
      let matches = 0;
      for (let pixel = 0; pixel < expected.length; pixel += 4) {
        if (
          [0, 1, 2].every((channel) => Math.abs(expected[pixel + channel] - rendered[pixel + channel]) <= 2)
        )
          matches++;
      }
      return matches / (expected.length / 4);
    },
    { biome, ...stage },
  );
  expect(matches, biome + ' backdrop with its aspect ratio preserved').toBeGreaterThan(0.8);
}

function slymokTutorial() {
  const encounters = checkpoint.world.encounters.map((entry, index) => {
    const position = positions[index];
    if (!position) throw Error('Missing tutorial encounter position');
    return { ...entry, position };
  });
  return {
    ...checkpoint,
    waveRules: 'rarity' as const,
    position: origin,
    completedEncounterIds: encounters.slice(1).map((entry) => entry.id),
    progression: { ...checkpoint.progression, xp: 2 },
    character: {
      ...checkpoint.character,
      attributes: { prowess: 5, cunning: 1, resistance: 2 },
      skills: { ...checkpoint.character.skills, melee: 5, evasion: 0 },
    },
    equipment: { weapon: 'weapon:melee:prowess:3' as const, armor: null },
    world: { ...geometry, tiles, encounters, bossRoom: { ...room, bossId: 'slymok' as const } },
  };
}

test('a phone player can fight Slymok after the three Slimes and earn one Tier 1 Rare', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 568 });
  await seed(page, slymokTutorial());
  const status = page.getByLabel('Boss room status');
  const find = page.getByRole('button', { name: 'Find in next biome', exact: true });
  const resume = () => page.getByRole('button', { name: 'Resume', exact: true }).click();
  await expect(status).toContainText('Boss room sealed');
  await expect(find).toHaveCount(0);
  await steps(page, 'right');
  await expect(page.getByLabel('Position')).toHaveText('9, 12');
  await steps(page, 'up');
  await blockOneWrite(page);
  await attack(page, [...Array(16).fill(8), ...Array(10).fill(1)]);
  await page.getByRole('button', { name: 'Return to map' }).click();
  await expect(status).toContainText('Retry save');
  await expect(find).toHaveCount(0);
  await page.getByRole('button', { name: 'Retry save' }).click();
  await expect(status).toContainText('Entrance at 10, 12');
  await expect(status).toContainText('Fight Slymok or choose Find in next biome');
  await expect(find).toBeEnabled();
  await page.reload();
  await resume();
  await expect(find).toBeEnabled();
  const inventoryBeforeBoss = new Map(Object.entries((await readCheckpoint(page)).inventory));
  const sprite = await bossSpriteOrigin(page, 'slymok');
  expect(await spritePixelMismatches(page, './sprites/bosses/slymok-map.png', sprite)).toBeLessThanOrEqual(1);
  await steps(page, 'right', 3);
  await expect(page.getByRole('heading', { name: 'Slymok' })).toBeVisible();
  await expectBattleSprite(page, 'slymok', 80, 74);
  await expectBackdrop(page, 'forest');
  const cue = page.getByLabel('Next boss action');
  await expect(cue).toContainText('Attack');
  await attack(page, Array(40).fill(1));
  await expect(cue).toContainText('Puff Up');
  await attack(page, Array(40).fill(1));
  await expect(page.getByLabel('Boss mechanics')).toContainText('5d10');
  await expect(cue).toContainText('Deflate');
  await attack(page, Array(40).fill(1));
  await expect(page.getByLabel('Boss mechanics')).toContainText('1d10');
  await attack(page, [...Array(16).fill(8), ...Array(10).fill(1)]);
  const targets = page.getByRole('group', { name: 'Choose target' });
  await expect(targets.getByRole('button', { name: /Sly/ })).toHaveAttribute('aria-pressed', 'true');
  await expect(targets.getByRole('button', { name: /Mok/ })).toBeDisabled();
  await expect(targets.getByRole('button', { name: /Sly/ })).toBeEnabled();
  await expect(targets).toBeInViewport();
  await expect(page.getByRole('button', { name: 'Run', exact: true })).toBeInViewport({ ratio: 1 });
  await expect(page.locator('#canvas canvas')).not.toHaveAttribute('data-motion', /.+/);
  await page.screenshot({ path: test.info().outputPath('split.png') });
  await attack(page, [...Array(16).fill(8), ...Array(20).fill(1)]);
  await expect(targets.getByRole('button', { name: /Mok/ })).toHaveAttribute('aria-pressed', 'true');
  await attack(page, [...Array(16).fill(8), ...Array(20).fill(1)]);
  await expect(page.getByRole('heading', { name: 'Victory!' })).toBeVisible();
  await expect(page.locator('.combat-result').getByRole('listitem').locator('.player-damage')).toHaveText(
    /\d+ damage/,
  );
  await expect(page.locator('#screen')).toContainText('Tier 1');
  await expect(page.locator('#screen')).toContainText('Rare');
  await expect(page.locator('#screen')).toHaveAttribute('aria-busy', 'false');
  await page.reload();
  await resume();
  await expect(status).toHaveText('Slymok defeated.');
  const saved = await readCheckpoint(page);
  expect(saved.progression).toMatchObject({ xp: 4, level: 1 });
  expect(saved.completedEncounterIds).toContain('boss');
  const bossLoot = Object.entries(saved.inventory)
    .map(([piece, count]) => [piece, (count ?? 0) - (inventoryBeforeBoss.get(piece) ?? 0)] as const)
    .filter(([, gained]) => gained > 0);
  expect(bossLoot).toEqual([[expect.stringMatching(/:1:rare:[^,]+$/), 1]]);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
});

test('combat motion plays a split, respects speed settings and skips replays', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 640 });
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  const ready = slymokTutorial();
  const start = async () => {
    await seed(page, { ...ready, completedEncounterIds: ready.world.encounters.map((e) => e.id) });
    await steps(page, 'right', 3);
  };
  await start();
  const speed = page.getByLabel('Combat animations');
  await expect(speed).toHaveValue('Normal');
  const canvas = page.locator('#canvas canvas');
  await canvas.evaluate((el) => {
    const record = () =>
      el.setAttribute(
        'data-seen',
        (el.getAttribute('data-seen') ?? '') + ' ' + (el.getAttribute('data-motion') ?? ''),
      );
    new MutationObserver(record).observe(el, { attributes: true, attributeFilter: ['data-motion'] });
  });
  await attack(page, [...Array(16).fill(8), ...Array(20).fill(1)]);
  await expect(canvas).toHaveAttribute('data-seen', /melee.*split/);
  await expect(canvas).not.toHaveAttribute('data-motion', /.+/);
  await speed.selectOption('Fast');
  await start();
  await expect(speed).toHaveValue('Fast');
  await speed.selectOption('Off');
  await attack(page, [...Array(16).fill(8), ...Array(20).fill(1)]);
  await expect(canvas).not.toHaveAttribute('data-motion', /.+/);
  await speed.selectOption('Normal');
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await start();
  expect(errors).toEqual([]);
  await expect(speed).toBeDisabled();
  await expect(speed).toHaveValue('Off');
});

test('a ranged hero can freely choose Mok before Sly', async ({ page }) => {
  const ready = slymokTutorial();
  await seed(page, {
    ...ready,
    equipment: { weapon: 'weapon:ranged:prowess:3', armor: null },
    completedEncounterIds: ready.world.encounters.map((e) => e.id),
  });
  await steps(page, 'right', 3);
  await attack(page, [...Array(11).fill(8), ...Array(25).fill(1)]);
  const targets = page.getByRole('group', { name: 'Choose target' });
  const order = page.getByLabel('Turn Order', { exact: true });
  await page.setViewportSize({ width: 1440, height: 900 });
  await expect(order.locator('img:visible')).toHaveCount(3);
  for (const name of ['Sly', 'Mok']) {
    const image = order.getByRole('listitem').filter({ hasText: name }).locator('img');
    await expect(image).toHaveAttribute('src', new RegExp(name.toLowerCase() + '-battle.png$'));
    await expect(image).toHaveJSProperty('naturalWidth', 80);
  }
  await order.screenshot({ path: test.info().outputPath('order.png') });
  const before = await order.innerText();
  await targets.getByRole('button', { name: /Mok/ }).click();
  await expect(page.getByRole('heading', { name: 'Mok', exact: true })).toBeVisible();
  expect(await order.innerText()).toEqual(before);
  await attack(page, [...Array(11).fill(8), ...Array(25).fill(1)]);
  await expect(targets.getByRole('button', { name: /Mok/ })).toHaveCount(0);
  await expect(order.locator('img:visible')).toHaveCount(2);
  await expect(targets.getByRole('button', { name: /Sly/ })).toHaveAttribute('aria-pressed', 'true');
});

test('Slymok’s warning, Momentum result, and full Strike button fit at 320×568', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 568 });
  const ready = slymokTutorial();
  await seed(page, {
    ...ready,
    completedEncounterIds: ready.world.encounters.map((encounter) => encounter.id),
  });
  await steps(page, 'right', 3);
  await setCombatFaces(page, Array(40).fill(1));
  await page.getByRole('button', { name: 'Momentum', exact: true }).tap();
  const current = page.getByRole('region', { name: 'Current turn' });
  const warning = page.getByLabel('Next boss action');
  const melee = page.getByRole('button', { name: 'Strike', exact: true });
  await expect(current).toContainText('Momentum: 1 stack gained');
  await expect(warning).toContainText('Puff Up');
  await expect(melee).toBeEnabled();
  await page.evaluate(() => window.scrollTo(0, 0));
  await expect(page.locator('.scene-region')).toBeInViewport({ ratio: 1 });
  await expect(warning).toBeInViewport({ ratio: 1 });
  await expect(current).toBeInViewport({ ratio: 1 });
  expect(await current.evaluate((el) => el.scrollHeight <= el.clientHeight)).toBe(true);
  await expect(melee).toBeInViewport({ ratio: 1 });
  const target = (await melee.boundingBox())!;
  expect(target.height).toBeGreaterThanOrEqual(48);
  expect(target.width).toBeGreaterThanOrEqual(48);
});

for (const [width, height] of [
  [320, 568],
  [360, 640],
  [640, 360],
]) {
  test(`Slymok’s turn, tell, and next command fit at ${width}×${height}`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    const ready = slymokTutorial();
    await seed(page, {
      ...ready,
      completedEncounterIds: ready.world.encounters.map((encounter) => encounter.id),
    });
    if (width === 360)
      await page.addStyleTag({
        content: '.combat-result, .boss-notice { font-family: monospace; font-size: 16px; }',
      });
    await steps(page, 'right', 3);
    await attack(page, Array(40).fill(1));
    await attack(page, Array(40).fill(1));
    await page.evaluate(() => window.scrollTo(0, 0));
    await expect(page.getByRole('region', { name: 'Current turn' })).toBeInViewport({ ratio: 1 });
    const melee = page.getByRole('button', { name: 'Strike', exact: true });
    await expect(melee).toBeInViewport({ ratio: 1 });
    expect((await melee.boundingBox())!.height).toBeGreaterThanOrEqual(48);
    await expect(page.getByLabel('Next boss action')).toContainText('Deflate');
    await expect(page.getByLabel('Next boss action')).toBeInViewport({ ratio: 1 });
    await page.getByRole('button', { name: /Puff Up/ }).tap();
    const effect = page.locator('#enemy-effect-detail');
    await expect(effect).toContainText('5 Defense dice');
    await expect(effect).toBeInViewport({ ratio: 1 });
  });
}

test('Wave 16 Flesh Golem keeps Stitch Flesh, the current turn, and Strike visible on a short phone', async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 568 });
  const wave = 16;
  const order = ['crypt' as const, ...BIOME_IDS.filter((biome) => biome !== 'crypt')];
  const sidePathPositions = [...positions, { x: 7, y: 4 }];
  const encounters = new Wave(wave)
    .selectMonsters(() => 0)
    .map((entry, index) => ({
      ...entry,
      id: RARITY_ENCOUNTER_IDS[index],
      position: sidePathPositions[index],
    }));
  await seed(page, {
    ...checkpoint,
    wave,
    waveRules: 'rarity',
    position: origin,
    biomeRotation: { order, index: 0, blockStartWave: 14 },
    world: { ...geometry, tileset: 'crypt', tiles, encounters, bossRoom: { ...room, bossId: 'flesh-golem' } },
    completedEncounterIds: encounters.map((entry) => entry.id),
    character: {
      ...checkpoint.character,
      attributes: { prowess: 5, cunning: 1, resistance: 2 },
      skills: { ...checkpoint.character.skills, melee: 5, evasion: 0 },
    },
    equipment: { weapon: 'weapon:melee:prowess:3', armor: null },
  });
  await steps(page, 'right', 3);
  await expect(page.getByRole('heading', { name: 'Flesh Golem' })).toBeVisible();
  await setCombatFaces(page, Array(60).fill(1));
  await page.getByRole('button', { name: 'Momentum', exact: true }).tap();
  await attack(page, [...Array(12).fill(8), ...Array(50).fill(1)]);
  const current = page.getByRole('region', { name: 'Current turn' });
  const warning = page.getByLabel('Next boss action');
  const melee = page.getByRole('button', { name: 'Strike', exact: true });
  await expect(current).toContainText('Stitch Flesh · Deal 3 to torso to interrupt.');
  await expect(current).toContainText('12 damage');
  await expect(warning).toContainText('Heal +11 · 0/3');
  await expect(page.getByRole('button', { name: 'Stitch Flesh · 0/3' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Momentum ×1' })).toBeVisible();
  await expect(melee).toBeEnabled();
  await page.evaluate(() => window.scrollTo(0, 0));
  await expect(page.locator('.scene-region')).toBeInViewport({ ratio: 1 });
  await expect(warning).toBeInViewport({ ratio: 1 });
  await expect(current).toBeInViewport({ ratio: 1 });
  expect(await current.evaluate((el) => el.scrollHeight <= el.clientHeight)).toBe(true);
  await expect(melee).toBeInViewport({ ratio: 1 });
  const target = (await melee.boundingBox())!;
  expect(target.height).toBeGreaterThanOrEqual(48);
  expect(target.width).toBeGreaterThanOrEqual(48);
});

for (const biome of ['swamp', 'desert'] as const) {
  const bossId = BOSS_IDS_BY_BIOME[biome];
  test(`Necromancer can respond to ${bossId} with four afflicted groups`, async ({ page }, info) => {
    const wave = 23;
    const order = [biome, ...BIOME_IDS.filter((id) => id !== biome)];
    const spots = [...positions, { x: 7, y: 4 }, { x: 8, y: 4 }, { x: 9, y: 4 }];
    const encounters = new Wave(wave)
      .selectMonsters(() => 0)
      .map((entry, i) => {
        const id = RARITY_ENCOUNTER_IDS[i];
        const position = spots[i];
        if (!id || !position) throw Error('Missing Wave 23 encounter placement');
        return { ...entry, id, position };
      });
    await seed(page, {
      ...checkpoint,
      version: 24,
      wave,
      waveRules: 'rarity',
      position: origin,
      hp: 15,
      biomeRotation: { order, index: 0, blockStartWave: 21 },
      world: { ...geometry, tileset: biome, tiles, encounters, bossRoom: { ...room, bossId } },
      completedEncounterIds: encounters.map((entry) => entry.id),
      progression: { ...checkpoint.progression, level: 13 },
      character: { ...checkpoint.character, classId: 'wizard', specialization: 'necromancer' },
      equipment: { weapon: 'weapon:magic:cunning:10', armor: 'armor:cunning-resistance:10' },
      army: [
        { kind: 'skeleton', capacity: 6, health: Array(6).fill(2) },
        { kind: 'zombie', capacity: 1, health: [5] },
        { kind: 'wraith', capacity: 1, health: [3] },
        { kind: 'death-knight', capacity: 1, health: [9] },
      ],
    });
    const miss = Array(500).fill(1);
    // Roll one enemy initiative success after the caster's 36 dice. All servants act later.
    await steps(page, 'right', 3, [...Array(36).fill(1), 8, ...miss]);
    const cue = page.getByLabel('Next boss action');
    await attack(page, miss);
    if (biome === 'swamp') await attack(page, miss);
    await attack(page, [8, ...miss]);
    const host = page.getByLabel('Undead host');
    await expect(host.getByRole('meter')).toHaveCount(4);
    await expect(host).toContainText(biome === 'desert' ? 'Venom' : 'Harm');
    if (biome === 'swamp') {
      const zombie = host.locator('.host-group').filter({ hasText: 'Zombie' });
      await expect(zombie).toContainText('Zombie 0/1');
      await expect(zombie).not.toContainText(/Def|Harm/);
    }
    const basic = biome === 'desert' ? 'Wait' : 'Magic';
    for (const [width, height] of [
      [320, 568],
      [844, 390],
      [1280, 800],
    ] as const) {
      await page.setViewportSize({ width, height });
      await expect(page.locator('[data-action="run"]')).toBeEnabled();
      await page.evaluate(() => window.scrollTo({ top: 0, behavior: 'instant' }));
      await page.screenshot({ path: info.outputPath('army-' + width + '.png') });
      await expect(cue).toBeInViewport({ ratio: 1 });
      await expect(host).toBeInViewport({ ratio: 1 });
      for (const name of [basic, 'Study', 'Raise Dead', 'Command', 'Run'])
        await expect(page.getByRole('button', { name, exact: true })).toBeInViewport({ ratio: 1 });
    }
  });
}

test('Find can leave the tutorial with Slymok undefeated', async ({ page }) => {
  const tutorial = slymokTutorial();
  await seed(page, {
    ...tutorial,
    completedEncounterIds: tutorial.world.encounters.map((entry) => entry.id),
    progression: { ...tutorial.progression, xp: 3 },
  });
  const status = page.getByLabel('Boss room status');
  await expect(status).toContainText('Fight Slymok or choose Find in next biome');
  await page.getByRole('button', { name: 'Find in next biome', exact: true }).click();
  await expect.poll(async () => (await readCheckpoint(page)).wave).toBe(2);
  expect(await readCheckpoint(page)).toMatchObject({
    progression: { xp: 3 },
    initialWorld: { bossRoom: { bossId: 'slymok' } },
  });
});

const openings = {
  swamp: 'Attack',
  grass: 'Pickpocket',
  cave: 'Maul',
  desert: 'Venom',
  badlands: 'Attack',
  crypt: 'Stitch Flesh',
  dungeon: 'Break Chains',
} as const;

const battleArt = {
  swamp: [128, 120],
  grass: [112, 106],
  cave: [128, 122],
  desert: [112, 106],
  badlands: [128, 122],
  crypt: [128, 126],
  dungeon: [128, 122],
} as const;

for (const biome of BIOME_IDS) {
  if (biome === 'forest') continue;
  const bossId = BOSS_IDS_BY_BIOME[biome];
  test(`${BOSSES[bossId].name} shows its map sprite, battle sprite, and opening mechanics`, async ({
    page,
  }) => {
    await page.setViewportSize({ width: 320, height: 568 });
    const order = [biome, ...BIOME_IDS.filter((value) => value !== biome)];
    const encounters = new Wave(4)
      .selectMonsters(() => 0)
      .map((entry, index) => ({
        ...entry,
        id: RARITY_ENCOUNTER_IDS[index],
        position: positions[index],
      }));
    await seed(page, {
      ...checkpoint,
      wave: 4,
      waveRules: 'rarity',
      position: origin,
      biomeRotation: { order, index: 0, blockStartWave: 2 },
      world: { ...geometry, tileset: biome, tiles, encounters, bossRoom: { ...room, bossId } },
      completedEncounterIds: encounters.map((entry) => entry.id),
      character: {
        ...checkpoint.character,
        attributes: { prowess: 5, cunning: 1, resistance: 2 },
        skills: { ...checkpoint.character.skills, melee: 5, evasion: 0 },
      },
      equipment: { weapon: 'weapon:melee:prowess:3', armor: null },
    });
    const sprite = await bossSpriteOrigin(page, bossId);
    const mapArt = `./sprites/bosses/${bossId}-map.png`;
    expect(await spritePixelMismatches(page, mapArt, sprite)).toBeLessThanOrEqual(1);
    await steps(page, 'right', 3);
    await expect(
      page.getByRole('heading', { name: biome === 'grass' ? 'Thug' : BOSSES[bossId].name }),
    ).toBeVisible();
    const [size, feet] = battleArt[biome];
    await expectBattleSprite(page, bossId, size, feet);
    await expectBackdrop(page, biome);
    const cue = biome === 'grass' ? page.locator('[data-target="0"]') : page.getByLabel('Next boss action');
    if (biome === 'grass') {
      await expect(cue).toBeDisabled();
      await expect(page.locator('[data-target="2"]')).toContainText('Enforcer');
      await expect(page.getByRole('button', { name: 'Strike', exact: true })).toBeInViewport({ ratio: 1 });
    }
    await expect(page.locator('#screen')).toContainText(openings[biome]);
    if (biome === 'swamp' || biome === 'grass' || biome === 'badlands') {
      await attack(page, Array(50).fill(1));
      await expect(cue).toContainText(
        biome === 'swamp' ? 'Murk' : biome === 'grass' ? 'Parry stance' : 'Warning',
      );
      if (biome === 'badlands') {
        const melee = page.getByRole('button', { name: 'Strike', exact: true });
        const turn = page.getByRole('region', { name: 'Current turn' });
        for (const locator of [cue, turn, melee]) await expect(locator).toBeInViewport({ ratio: 1 });
        await page.setViewportSize({ width: 1280, height: 720 });
        await page.evaluate(() => window.scrollTo(0, 0));
        const stage = (await page.locator('#canvas').boundingBox())!;
        expect((await cue.boundingBox())!.y).toBeLessThan(stage.y);
        await expect(melee).toBeInViewport({ ratio: 1 });
        await page.setViewportSize({ width: 320, height: 568 });
      }
    }
    if (biome === 'grass') {
      await expect(page.getByRole('button', { name: /Stolen .*Health Potion/ })).toBeVisible();
      await setCombatFaces(page, Array(80).fill(1));
      await page.getByRole('button', { name: 'Run', exact: true }).tap();
      await expect.poll(async () => (await readCheckpoint(page)).consumables[potion]).toBe(1);
      await page.reload();
      await page.getByRole('button', { name: 'Resume', exact: true }).click();
      expect((await readCheckpoint(page)).consumables[potion]).toBe(1);
      await expect(page.getByLabel('Boss room status')).toContainText('Boss room unlocked');
    }
    if (biome === 'badlands') {
      const avert = page.getByRole('button', { name: 'Avert Eyes', exact: true });
      await expect(avert).toHaveCount(0);
      await attack(page, Array(60).fill(1));
      await expect(cue).toContainText('Petrifying Gaze');
      await expect(page.locator('[data-gaze-risk="safe"]')).toContainText('0/5');
      await expect(avert).toBeInViewport({ ratio: 1 });
      await attack(page, Array(60).fill(1));
      await expect(cue).toContainText('1/5');
      await expect(avert).toHaveCount(0);
      await attack(page, Array(60).fill(1));
      await attack(page, Array(60).fill(1));
      await expect(avert).toBeInViewport({ ratio: 1 });
      await avert.tap();
      await expect(cue).toContainText('0/5');
      await expect(page.getByRole('status', { name: 'Combat result' })).toContainText('Removed one stack');
    }
    if (biome === 'desert') {
      await attack(page, Array(80).fill(1));
      await expect(cue).toContainText('Venom Spray');
      await attack(page, Array(80).fill(1));
      await expect(cue).toContainText('Burrow');
      const wait = page.getByRole('button', { name: 'Wait', exact: true });
      const beforeBurrow = await wait.isVisible();
      const pass = async () => {
        await expect(wait).toBeInViewport({ ratio: 1 });
        await setCombatFaces(page, Array(80).fill(1));
        await wait.tap();
      };
      if (beforeBurrow) await pass();
      else await attack(page, Array(80).fill(1));
      await expect(cue).toContainText('Impale');
      await expect(cue).toContainText('Cunning + Evasion');
      await expect(page.locator('[data-action="run"]')).toBeEnabled();
      await expect(page.locator('[data-action="run"]')).toBeInViewport({ ratio: 1 });
      await page.screenshot({ path: test.info().outputPath('scorpion.png') });
      if (beforeBurrow) await attack(page, Array(80).fill(1));
      else await pass();
      await expect(cue).toContainText('Attack');
      await expect(page.getByRole('status', { name: 'Combat result' })).toContainText('Impale');
    }
    if (biome === 'dungeon') {
      await attack(page, [...Array(9).fill(8), ...Array(50).fill(1)]);
      await expect(cue).toContainText('Open Wide');
      await attack(page, Array(50).fill(1));
      await expect(cue).toContainText('Iron Maw');
      await attack(page, Array(50).fill(1));
      await expect(cue).toContainText('Digest');
      await expect(page.getByRole('button', { name: /Swallowed/ })).toBeVisible();
      await expect(page.getByRole('button', { name: 'Run', exact: true })).toHaveCount(0);
      await attack(page, Array(50).fill(1));
      await expect(cue).toContainText('1/2');
      await attack(page, Array(50).fill(1));
      await expect(page.getByRole('status', { name: 'Combat result' })).toContainText('spits you out');
      await expect(page.getByRole('button', { name: 'Run', exact: true })).toBeEnabled();
    }
    if (biome === 'swamp') {
      await attack(page, Array(60).fill(1));
      await expect(cue).toContainText('Acid Breath');
      await expect(cue).toContainText('Corrosion');
      await expect(cue).toBeInViewport({ ratio: 1 });
      await expect(page.getByRole('button', { name: 'Strike', exact: true })).toBeInViewport({ ratio: 1 });
      await attack(page, Array(60).fill(1));
      await expect(page.getByRole('status', { name: 'Combat result' })).toContainText('Acid Breath');
      await expect(page.getByRole('button', { name: 'Corrosion −1', exact: true })).toBeVisible();
      await expect(cue).toContainText('Attack');
    }
    if (biome === 'cave') {
      await attack(page, Array(60).fill(1));
      await expect(cue).toContainText('50% Health');
      await attack(page, [...Array(9).fill(8), ...Array(50).fill(1)]);
      const targets = page.getByRole('group', { name: 'Choose target' });
      await expect(targets.getByRole('button')).toHaveCount(3);
      await expect(targets).toBeInViewport({ ratio: 1 });
      await targets.getByRole('button', { name: /Spirit II/ }).tap();
      await expect(page.getByRole('heading', { name: 'Spirit II' })).toBeVisible();
      await page.screenshot({ path: test.info().outputPath('bear.png') });
      await attack(page, [...Array(5).fill(8), ...Array(50).fill(1)]);
      await expect(targets.getByRole('button')).toHaveCount(2);
      await attack(page, Array(60).fill(1));
      await expect(cue).toContainText('Maul · +5 attack dice');
      await expect(cue).toContainText('25% Health');
      await expect(page.getByRole('button', { name: 'Ancestral Fury +2', exact: true })).toBeVisible();
      await expect(page.getByRole('button', { name: 'Strike', exact: true })).toBeInViewport({ ratio: 1 });
      await page.screenshot({ path: test.info().outputPath('fury.png') });
      await attack(page, [...Array(9).fill(8), ...Array(50).fill(1)]);
      await expect(targets.getByRole('button')).toHaveCount(3);
      for (let i = 0; i < 3; i++) await attack(page, Array(60).fill(1));
      await expect(cue).toContainText('Maul · +9 attack dice');
      await expect(cue).not.toContainText('Slumber');
      await expect(page.getByRole('button', { name: 'Ancestral Fury +6', exact: true })).toBeVisible();
    }
    if (biome === 'crypt') {
      const begin = await readCheckpoint(page);
      await attack(page, [...Array(9).fill(8), ...Array(45).fill(1)]);
      await expect(cue).toContainText('Heal +10 · 0/3');
      await expectBattleSprite(page, 'flesh-golem-one-arm', 128, 124, 28);
      await expectBattleSprite(page, 'flesh-golem-left-arm', 80, 75, -70, 12);
      await page.screenshot({ path: test.info().outputPath('one-arm.png') });
      await expect(page.getByLabel('Boss mechanics')).toContainText('0/3 Health damage');
      await expect(
        page
          .getByRole('group', { name: 'Enemy effects' })
          .getByRole('button', { name: 'Stitch Flesh · 0/3' }),
      ).toBeVisible();
      await attack(page, [...Array(3).fill(8), ...Array(45).fill(1)]);
      await expect(page.getByRole('status', { name: 'Combat result' })).toContainText(
        'Stitch Flesh interrupted',
      );
      await expect(page.getByLabel('Enemy health')).toHaveText('5 / 17 Health');
      await attack(page, [8, ...Array(60).fill(1)]);
      const targets = page.getByRole('group', { name: 'Choose target' });
      await expect(targets.getByRole('button')).toHaveCount(3);
      await expect(cue).toContainText('Headbutt');
      await targets.getByRole('button', { name: /Right Arm/ }).tap();
      await expect(page.getByRole('heading', { name: 'Right Arm' })).toBeVisible();
      await expectBattleSprite(page, 'flesh-golem-armless', 128, 124, 28);
      await expectBattleSprite(page, 'flesh-golem-right-arm', 80, 75, -58, -56);
      await expectBattleSprite(page, 'flesh-golem-left-arm', 80, 75, -70, 12);
      await page.screenshot({ path: test.info().outputPath('golem.png') });
      await attack(page, [...Array(4).fill(8), ...Array(60).fill(1)]);
      await expect(targets.getByRole('button')).toHaveCount(2);
      await expect(cue).toContainText('Headbutt');
      await seed(page, { ...begin, position: origin });
      await steps(page, 'right', 3);
      await attack(page, [...Array(9).fill(8), ...Array(45).fill(1)]);
      await attack(page, Array(60).fill(1));
      await expect(
        page.locator('.combat-result').getByRole('listitem').locator('.monster-healing'),
      ).toHaveText('9 Health restored');
      await expectBattleSprite(page, 'flesh-golem', 128, 126);
    }
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
  });
}

test('Find and Spawn Boss is Acceptance-only and the saved boss map can be cleared', async ({ page }) => {
  const cleared = {
    ...checkpoint,
    completedEncounterIds: checkpoint.world.encounters.map((entry) => entry.id),
    character: {
      ...checkpoint.character,
      attributes: { prowess: 5, cunning: 1, resistance: 2 },
      skills: { ...checkpoint.character.skills, melee: 5, evasion: 0 },
    },
    equipment: { ...checkpoint.equipment, weapon: 'weapon:melee:prowess:3' as const },
  };
  const shortcut = page.getByRole('button', { name: 'Find and Spawn Boss', exact: true });
  const find = page.getByRole('button', { name: /^Find (more monsters|in next biome)$/, exact: true });
  const early = page.getByRole('button', { name: 'Skip to next biome', exact: true });
  await seed(page, cleared);
  await expect(find).toHaveText('Find in next biome');
  await expect(shortcut).toHaveCount(0);
  await expect(early).toHaveCount(0);

  const server = await createServer({
    base: '/SimpleRpg/acceptance/',
    server: { host: '127.0.0.1', port: 0 },
  });
  try {
    await server.listen();
    await page.setViewportSize({ width: 320, height: 568 });
    await page.goto(server.resolvedUrls!.local[0]);
    const key = 'simple-rpg.acceptance.save.v30';
    await page.evaluate(({ key, save }) => localStorage.setItem(key, JSON.stringify(save)), {
      key,
      save: wrapCheckpoint(cleared),
    });
    const resume = () => page.getByRole('button', { name: 'Resume', exact: true }).click();
    await page.reload();
    await resume();
    await shortcut.click();
    const status = page.getByLabel('Boss room status');
    await expect(status).toContainText('Boss room unlocked');
    const open = await readCheckpoint(page, key);
    expect(open).toMatchObject({
      wave: 2,
      world: { tileset: 'forest', encounters: [] },
      progression: cleared.progression,
    });
    expect(open.position).toEqual(open.world.spawn);
    await page.reload();
    await resume();
    await expect(status).toContainText('Boss room unlocked');
    expect(await readCheckpoint(page, key)).toEqual(open);

    const goal = open.world.bossRoom!.bossPosition;
    const queue = [{ ...open.position, path: [] as string[] }];
    const seen = new Set([JSON.stringify(open.position)]);
    let path: string[] | undefined;
    for (const { x, y, path: route } of queue) {
      if (x === goal.x && y === goal.y) {
        path = route;
        break;
      }
      for (const [direction, offset] of Object.entries(STEP_OFFSETS)) {
        const point = { x: x + offset.x, y: y + offset.y };
        const id = JSON.stringify(point);
        if (!seen.has(id) && isWalkable(open.world, point)) {
          seen.add(id);
          queue.push({ ...point, path: [...route, direction] });
        }
      }
    }
    expect(path).toBeDefined();
    for (const direction of path!) await steps(page, direction);
    await expect(page.getByRole('heading', { name: 'Dire Boar' })).toBeVisible();
    await attack(page, [...Array(16).fill(8), ...Array(30).fill(1)]);
    await expect(page.getByRole('heading', { name: 'Victory!' })).toBeVisible();
    await expect(shortcut).toHaveCount(0);
    await expect(page.locator('#screen')).toHaveAttribute('aria-busy', 'false');
    await page.reload();
    await resume();
    await expect(status).toContainText('Dire Boar defeated');
    const defeated = await readCheckpoint(page, key);
    expect(defeated.progression.xp).toBe(4);
    expect(Object.entries(defeated.inventory)).toEqual([[expect.stringContaining(':epic:'), 1]]);
    await expect(find).toHaveText('Find in next biome');
    await find.click();
    await expect.poll(async () => (await readCheckpoint(page, key)).wave).toBe(3);
    const next = await readCheckpoint(page, key);
    expect(next.world.tileset).not.toBe('forest');
    expect(next.biomeRotation?.blockStartWave).toBe(3);
    await page.evaluate((key) => {
      const roster = JSON.parse(localStorage.getItem(key)!);
      const cp = roster.slots[0].adventure.checkpoint;
      cp.completedEncounterIds = cp.world.encounters.map(({ id }: { id: string }) => id);
      localStorage.setItem(key, JSON.stringify(roster));
    }, key);
    await page.reload();
    await resume();
    await expect(find).toHaveText('Find more monsters');
    await expect(early).toBeEnabled();
  } finally {
    await page.close();
    await server.close();
  }
});

test('a phone player unlocks the boss room durably, reads Charge, and retries one Epic award', async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 568 });
  const encounters = new Wave(7)
    .selectMonsters(() => 0)
    .map((entry, index) => ({
      ...entry,
      id: RARITY_ENCOUNTER_IDS[index],
      position: positions[index],
    }));
  const order = [...BIOME_IDS.filter((biome) => biome !== 'forest'), 'forest' as const];
  await seed(page, {
    ...checkpoint,
    wave: 7,
    waveRules: 'rarity',
    position: origin,
    biomeRotation: { order, index: 7, blockStartWave: 5 },
    character: {
      ...checkpoint.character,
      attributes: { prowess: 5, cunning: 1, resistance: 2 },
      skills: { ...checkpoint.character.skills, melee: 5, evasion: 0 },
    },
    equipment: { weapon: 'weapon:melee:prowess:3', armor: null },
    consumables: { [potion]: 1 },
    hp: 9,
    world: { ...geometry, tiles, encounters, bossRoom: room },
    completedEncounterIds: encounters.slice(1).map((entry) => entry.id),
  });
  const status = page.getByLabel('Boss room status');
  const find = page.getByRole('button', { name: /^Find (more monsters|in next biome)$/, exact: true });
  const retry = page.getByRole('button', { name: 'Retry save' });
  const resume = () => page.getByRole('button', { name: 'Resume', exact: true }).click();
  await expect(status).toContainText('Boss room sealed');
  await steps(page, 'right');
  await expect(page.getByLabel('Position')).toHaveText('9, 12');
  const beforeUnlock = await readCheckpoint(page);
  await blockOneWrite(page);
  await steps(page, 'up');
  await attack(page, [...Array(16).fill(8), ...Array(4).fill(1)]);
  await expect(page.getByRole('heading', { name: 'Victory!' })).toBeVisible();
  await page.getByRole('button', { name: 'Return to map' }).click();
  await expect(status).toContainText('Retry save');
  await expect(retry).toBeFocused();
  await expect(find).toHaveCount(0);
  await steps(page, 'right');
  await expect(page.getByLabel('Position')).toHaveText('9, 12');
  expect(await readCheckpoint(page)).toEqual(beforeUnlock);
  await retry.click();
  await expect(status).toContainText('Boss room unlocked');
  await expect(status).toContainText('10, 12');
  await expect(retry).toHaveCount(0);
  const unlocked = await readCheckpoint(page);
  expect(unlocked.position).toEqual(beforeUnlock.position);
  expect(unlocked.progression.xp).toBe(
    beforeUnlock.progression.xp + new Wave(7).monsterStats(encounters[0], 'rarity').xp,
  );
  await page.reload();
  await resume();
  expect(await readCheckpoint(page)).toEqual(unlocked);
  await expect(status).toContainText('Boss room unlocked');
  await expect(find).toHaveCount(0);
  await page.getByText('Items', { exact: true }).click();
  await page.getByRole('button', { name: 'Use item' }).click();
  await expect(page.getByLabel('Hero health')).toHaveText('11 / 13 Health');
  expect((await readCheckpoint(page)).consumables[potion]).toBeUndefined();
  const sprite = await bossSpriteOrigin(page, 'dire-boar');
  expect(await spritePixelMismatches(page, './sprites/bosses/dire-boar-map.png', sprite)).toBeLessThanOrEqual(
    1,
  );
  await steps(page, 'right');
  await steps(page, 'left');
  await expect(page.getByLabel('Position')).toHaveText('9, 12');
  await steps(page, 'right', 3);
  await expect(page.getByRole('heading', { name: 'Dire Boar' })).toBeVisible();
  await expectBattleSprite(page, 'dire-boar', 112, 106);
  const cue = page.getByLabel('Next boss action');
  await expect(cue).toContainText('Attack');
  await attack(page, Array(34).fill(1));
  await expect(cue).toContainText('Wind-up');
  await attack(page, Array(22).fill(1));
  await expect(cue).toContainText('Charge');
  await expect(page.getByRole('status', { name: 'Combat result' })).toContainText('paws the ground');
  await attack(page, [...Array(16).fill(8), ...Array(22).fill(1)]);
  await expect(page.getByRole('status', { name: 'Combat result' })).toContainText('Charges');
  await expect(cue).toContainText('Gore');
  await attack(page, [...Array(22).fill(1), 8, ...Array(21).fill(1)]);
  const land = page.getByRole('button', { name: 'Land', exact: true });
  await expect(land).toBeInViewport({ ratio: 1 });
  await setCombatFaces(page, Array(40).fill(1));
  await land.tap();
  await expect(page.getByRole('status', { name: 'Combat result' })).toContainText('Landed for 2 damage');
  await page.evaluate(() => {
    Math.random = window.__combatOriginal!;
  });
  await blockOneWrite(page);
  const before = await readCheckpoint(page);
  await attack(page, [...Array(16).fill(8), ...Array(6).fill(1)]);
  await expect(page.getByRole('heading', { name: 'Victory!' })).toBeVisible();
  await expect(page.locator('#screen')).toContainText('Epic');
  expect((await readCheckpoint(page)).inventory).toEqual(before.inventory);
  await retry.click();
  await expect(page.getByRole('status', { name: 'Save status' })).toContainText('Adventure saved');
  await page.reload();
  await resume();
  await expect(status).toContainText('Dire Boar defeated');
  const after = await readCheckpoint(page);
  expect(after.completedEncounterIds).toContain('boss');
  expect(
    Object.entries(after.inventory).some(([piece, count]) => piece.includes(':epic:') && count === 1),
  ).toBe(true);
  expect(after.progression).toMatchObject({ level: 2, xp: 7 });
  await expect(find).toBeEnabled();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
});
