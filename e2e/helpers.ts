import { currentRosterFixture } from '../tests/fixtures';
import { parseRoster } from '../src/game/save';
import type { Checkpoint } from '../src/game/types';
import { projectAdventure } from '../src/game/roster';
import type { WorldDefinition } from '../src/game/types';
import type { ConsumableState } from '../src/game/consumable-effects';
import type { BiomeRotation } from '../src/game/biome-rotation';
import type { BiomeId } from '../src/game/biomes';
import type { MonsterId } from '../src/game/monsters';
import type { WaveRules } from '../src/game/waves';
import type { Shop } from '../src/game/shops';
import type { ClassId } from '../src/game/combat-actions';
import type { GearInventory, GearLoadout } from '../src/game/gear';
import { expect, type Page } from '@playwright/test';
export function fixtureGeometry(width = 20, height = 20) {
  const tiles = Array.from({ length: height }, (_, y) =>
    Array.from({ length: width }, (_, x) =>
      x < 3 || y < 3 || x >= width - 3 || y >= height - 3 || (x === 6 && y === 5) ? '4' : '0',
    ).join(''),
  );
  return { version: 6 as const, tileset: 'forest' as BiomeId, width, height, spawn: { x: 3, y: 3 }, tiles };
}

export const world: WorldDefinition = {
  ...fixtureGeometry(),
  encounters: [
    {
      id: 'slime-1',
      rarity: 'common' as const,
      affixes: [],
      species: 'slime' as MonsterId,
      position: { x: 15, y: 15 },
    },
    {
      id: 'slime-2',
      rarity: 'common' as const,
      affixes: [],
      species: 'slime' as MonsterId,
      position: { x: 8, y: 8 },
    },
    {
      id: 'slime-3',
      rarity: 'common' as const,
      affixes: [],
      species: 'slime' as MonsterId,
      position: { x: 10, y: 10 },
    },
  ],
};
export function worldWithSpecies(
  geometry: typeof world,
  species: readonly [MonsterId, MonsterId, MonsterId],
): typeof world {
  return {
    ...geometry,
    encounters: geometry.encounters.map((encounter, i) => ({ ...encounter, species: species[i] })),
  };
}

const starterItems: ConsumableState = {
  consumables: { 'health-potion:common:1': 2 },
  activeElixir: null,
  overextended: 0,
  warriorCharge: 0,
};
export const checkpoint = {
  ...starterItems,
  version: 24,
  shops: [] as Shop[],
  earlyBlackMarketWave: 2 as number | null,
  biomeRotation: null as BiomeRotation | null,
  equipment: { weapon: null, armor: null } as GearLoadout,
  inventory: {} as GearInventory,
  gold: '0',
  wave: 1,
  waveRules: 'bestiary' as WaveRules,
  progression: {
    curve: 'linear-v1' as const,
    level: 1,
    xp: 0,
    investments: {
      attributes: { prowess: 0, cunning: 0, resistance: 0 },
      skills: {
        melee: 0,
        magic: 0,
        ranged: 0,
        defense: 0,
        stealth: 0,
        detection: 0,
        speed: 0,
        evasion: 0,
        medicine: 0,
        arcana: 0,
        diplomacy: 0,
        willpower: 0,
        navigation: 0,
      },
    },
  },
  initialWorld: world,
  character: {
    classId: 'warrior' as ClassId,
    name: 'Adventurer',
    attributes: { prowess: 3, cunning: 3, resistance: 2 },
    skills: {
      ...{
        melee: 0,
        magic: 0,
        ranged: 0,
        defense: 0,
        stealth: 0,
        detection: 0,
        speed: 0,
        evasion: 0,
        medicine: 0,
        arcana: 0,
        diplomacy: 0,
        willpower: 0,
        navigation: 0,
      },
      melee: 2,
      magic: 1,
      defense: 2,
      detection: 2,
      evasion: 3,
      medicine: 1,
      arcana: 1,
    },
  },
  world,
  position: { x: 3, y: 3 },
  hp: 5,
  completedEncounterIds: [] as string[],
};
export const slotId = '00000000-0000-4000-8000-000000000001';
type BrowserCheckpoint = typeof checkpoint & { currentResources?: number };
export function wrapCheckpoint(value: BrowserCheckpoint | Checkpoint = checkpoint) {
  return currentRosterFixture({
    slots: [
      {
        id: slotId,
        revision: 1,
        status: 'active',
        checkpoint: {
          ...value,
          initialWorld: value.wave === 1 ? value.world : value.initialWorld,
        } as Checkpoint,
      },
    ],
  });
}
export async function createCharacter(
  page: Page,
  build: Omit<typeof checkpoint.character, 'classId'> & { classId?: ClassId } = checkpoint.character,
) {
  await page.getByRole('textbox', { name: 'Character name', exact: true }).fill(build.name);
  const classPicker = page.getByRole('combobox', { name: 'Class', exact: true });
  if (await classPicker.count()) await classPicker.selectOption(build.classId ?? 'warrior');
  for (const [key, value] of Object.entries(build.attributes))
    for (let i = 1; i < value; i++)
      await page.getByRole('button', { name: `Increase ${key}`, exact: true }).click();
  await page.getByRole('button', { name: 'Next: skills', exact: true }).click();
  for (const [key, value] of Object.entries(build.skills))
    for (let i = 0; i < value; i++)
      await page.getByRole('button', { name: `Increase ${key}`, exact: true }).click();
  await page.getByRole('button', { name: 'Review character', exact: true }).click();
}
export async function startAdventure(page: Page, build = checkpoint.character) {
  await page.getByRole('button', { name: 'New Character', exact: true }).click();
  await createCharacter(page, build);
  await page.getByRole('button', { name: 'Begin adventure', exact: true }).click();
  await expect(page.getByLabel('Hero health')).toBeVisible();
  await expect(page.locator('#screen')).toHaveAttribute('aria-busy', 'false');
}
export async function seed(page: Page, value: BrowserCheckpoint | Checkpoint = checkpoint) {
  await page.goto('./');
  await page.evaluate(
    (value) => localStorage.setItem('simple-rpg.save.v30', JSON.stringify(value)),
    wrapCheckpoint(value),
  );
  await page.reload();
  await page.getByRole('button', { name: 'Resume', exact: true }).tap();
  await expect(page.getByLabel('Position')).toBeVisible();
  await expect(page.locator('#screen')).toHaveAttribute('aria-busy', 'false');
  // Phaser allocates its text textures with random IDs. Wait before scripting dice via Math.random.
  await expect(page.locator('#canvas')).toHaveAttribute('data-stage', 'world');
}
export async function seedWithFixedLoot(page: Page, value: BrowserCheckpoint | Checkpoint) {
  // main.ts captures the loot RNG at startup. Keep texture IDs random during Phaser boot.
  await page.addInitScript(() => {
    const original = Math.random;
    let fixed = false;
    Math.random = () => (fixed ? 0 : original());
    window.fixLoot = () => {
      fixed = true;
      Math.random = original;
    };
  });
  await seed(page, value);
  await page.evaluate(() => window.fixLoot());
}
export async function steps(page: Page, direction: string, count = 1, initiativeFaces?: number[]) {
  const random = await page.evaluateHandle(() => Math.random);
  try {
    if (initiativeFaces) await setCombatFaces(page, initiativeFaces);
    else
      await page.evaluate(() => {
        Math.random = () => 0;
      });
    for (let i = 0; i < count; i++) {
      await page.getByRole('button', { name: `Move ${direction}`, exact: true }).tap();
      await expect(page.locator('#screen')).toHaveAttribute('aria-busy', 'false');
    }
  } finally {
    await page.evaluate((original) => {
      Math.random = original;
    }, random);
    await random.dispose();
  }
}
export const readRoster = async (page: Page, key = 'simple-rpg.save.v30') =>
  parseRoster(await page.evaluate((key) => localStorage.getItem(key), key))!;

export async function readCheckpoint(page: Page, key?: string, index = 0) {
  return projectAdventure((await readRoster(page, key)).slots[index])!;
}

export async function walkToEncounter(page: Page, species?: MonsterId, key?: string) {
  const { world, position, completedEncounterIds } = await readCheckpoint(page, key);
  const living = world.encounters.filter(({ id }) => !completedEncounterIds.includes(id));
  const queue: Array<{ x: number; y: number; path: string[] }> = [{ ...position, path: [] }];
  const seen = new Set([JSON.stringify([position.x, position.y])]);
  for (const { x, y, path } of queue) {
    const encounter = living.find(({ position }) => position.x === x && position.y === y);
    if (encounter) {
      if (species && species !== encounter.species) continue;
      for (const direction of path) await steps(page, direction);
      return {
        encounter,
        prior: path.slice(0, -1).reduce(
          (p, step) => ({
            x: p.x + Number(step === 'right') - Number(step === 'left'),
            y: p.y + Number(step === 'down') - Number(step === 'up'),
          }),
          position,
        ),
      };
    }
    for (const [direction, dx, dy] of [
      ['up', 0, -1],
      ['down', 0, 1],
      ['left', -1, 0],
      ['right', 1, 0],
    ] as const) {
      const next = JSON.stringify([x + dx, y + dy]);
      if (!/^[0-3]$/.test(world.tiles[y + dy]?.[x + dx] ?? '') || seen.has(next)) continue;
      seen.add(next);
      queue.push({ x: x + dx, y: y + dy, path: [...path, direction] });
    }
  }
  throw Error(`No reachable living encounter${species ? ` of species ${species}` : ''}`);
}

export async function enterBattle(page: Page) {
  await seed(page);
  await steps(page, 'right', 12);
  await steps(page, 'down', 12);
  await expect(page.getByRole('button', { name: 'Strike', exact: true })).toBeVisible();
  await setCombatFaces(page, [...tradingFaces, 8, 8, 8, 8, 8, 1, 1, 1, 1]);
}

const tradingFaces = [8, 8, 1, 1, 1, 1, 1, 1, 1, 8, 8, 8, 8, 1, 1, 1];
export const losingFaces = [1, 1, 1, 1, 1, 1, 1, 1, 1, 8, 8, 8, 1, 1, 1, 1];
declare global {
  interface Window {
    __combatOriginal?: () => number;
    fixLoot: () => void;
  }
}
export async function setCombatFaces(page: Page, faces: number[]): Promise<void> {
  await page.evaluate((faces) => {
    const original = window.__combatOriginal ?? Math.random;
    window.__combatOriginal = original;
    let index = 0;
    Math.random = () => {
      const face = faces[index++];
      if (face === undefined) throw Error('Unexpected extra combat die');
      if (index === faces.length) Math.random = original;
      return (face - 0.5) / 10;
    };
  }, faces);
}
export async function attack(page: Page, faces = tradingFaces): Promise<void> {
  await expect(page.getByRole('button', { name: /^(Attack|Strike|Magic|Shoot)$/ })).toBeEnabled();
  const result = page.getByRole('status', { name: 'Combat result' }),
    before = await result.textContent();
  await setCombatFaces(page, faces);
  await page.getByRole('button', { name: /^(Attack|Strike|Magic|Shoot)$/ }).tap();
  await expect(result).not.toHaveText(before ?? '');
  await page.evaluate(() => {
    Math.random = window.__combatOriginal!;
  });
}

export function failNextSave(page: Page) {
  return page.evaluate(() => {
    const write = Storage.prototype.setItem;
    Storage.prototype.setItem = function (key, value) {
      Storage.prototype.setItem = write;
      if (key.endsWith('.save.v30')) throw Error('quota');
      write.call(this, key, value);
    };
  });
}
