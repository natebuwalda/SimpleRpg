import { test, expect } from '@playwright/test';
import { attack, checkpoint, legacyCheckpoint, seed, startAdventure, steps, wrapCheckpoint } from './helpers';

declare global { interface Window { restoreProgressionTestWrites?: () => void } }

test('five wins across two waves unlock a spend and save the effective build', async ({ page }) => {
  const world = { ...checkpoint.world, encounters: checkpoint.world.encounters.map((s, index) => ({ ...s, position: { x: index + 4, y: 3 } })) };
  const character = { ...checkpoint.character, skills: { combat: 5, lore: 0, subterfuge: 0 } };
  await seed(page, { ...checkpoint, character, world });
  const win = async (direction: string, back = true, defense = 4) => {
    await steps(page, direction);
    await attack(page, [...Array(8).fill(8), ...Array(defense).fill(1)]);
    if (back) await page.getByRole('button', { name: 'Back to clearing' }).click();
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
  const find = page.getByRole('button', { name: 'Find more monsters' });
  await expect(find).toBeVisible();
  await page.evaluate(() => { Math.random = () => 0; });
  await find.click();
  await expect(find).toHaveCount(0);
  await win('right');
  await win('left', false);
  await expect(page.locator('#screen')).toContainText('Level 2 reached.');
  await page.reload();
  await page.getByRole('button', { name: 'Resume', exact: true }).click();
  await page.getByText('Character', { exact: true }).click();
  await expect(page.getByLabel('Character progression')).toContainText('Level 2');
  await page.getByRole('button', { name: 'Raise Combat', exact: true }).click();
  await expect(page.getByLabel('Character skills')).toContainText('Combat 6');
  await expect(page.getByLabel('Character progression')).toContainText('0 points available');
  await page.reload();
  await page.getByRole('button', { name: 'Resume', exact: true }).click();
  await page.getByText('Character', { exact: true }).click();
  await expect(page.getByLabel('Character skills')).toContainText('Combat 6');
});

test('a migrated flat character and a new linear character keep different thresholds in one roster', async ({ page }) => {
  const { slots } = wrapCheckpoint();
  const { investments } = checkpoint.progression;
  const previous = JSON.stringify({ version: 12, slots: [{ ...slots[0], status: 'defeated', checkpoint: {
    ...legacyCheckpoint({ ...slots[0].checkpoint, wave: 3 }, 11), character: { ...checkpoint.character, name: 'Legacy' },
    progression: { level: 2, xp: 0, investments },
  } }] });
  await page.goto('./');
  await page.evaluate(raw => localStorage.setItem('simple-rpg.save.v12', raw), previous);
  await page.reload();

  const legacy = page.getByRole('article', { name: 'Legacy', exact: true });
  const details = page.getByLabel('Character progression');
  const character = page.getByText('Character', { exact: true });
  const button = (name: string) => page.getByRole('button', { name, exact: true });
  await legacy.getByRole('button', { name: 'View' }).tap();
  await expect(details).toContainText('Level 2 · 5 / 10 total XP');
  await button('Restart adventure').tap();
  await expect(page.getByLabel('Current wave')).toHaveText('Wave 1');
  await character.click();
  await expect(details).toContainText('Level 2 · 5 / 10 total XP');
  await button('Return to characters').tap();

  await page.evaluate(() => { Math.random = () => 0; });
  await startAdventure(page, { ...checkpoint.character, name: 'Fresh', skills: { combat: 5, lore: 0, subterfuge: 0 } });
  for (let win = 0; win < 3; win++) {
    if (win > 0) await steps(page, 'right');
    await steps(page, 'right');
    await attack(page, [...Array(8).fill(8), 1,1,1,1]);
    await button('Back to clearing').click();
  }
  await button('Find more monsters').tap();
  await steps(page, 'right');
  await attack(page, [...Array(8).fill(8), 1,1,1,1]);
  await button('Back to clearing').click();
  await steps(page, 'left');
  await attack(page, [...Array(8).fill(8), 1,1,1,1]);
  await expect(page.locator('#screen')).toContainText('+1 XP.');
  await page.reload();
  const fresh = page.getByRole('article', { name: 'Fresh', exact: true });
  await fresh.getByRole('button', { name: 'View' }).tap();
  await expect(details).toContainText('Level 2 · 5 / 15 total XP');
  await button('Resume adventure').tap();
  await character.click();
  await expect(details).toContainText('Level 2 · 5 / 15 total XP');
  expect(await page.evaluate(() => localStorage.getItem('simple-rpg.save.v12'))).toBe(previous);
});

test('failed wave generation and spending preserve the durable checkpoint', async ({ page }) => {
  await seed(page, { ...checkpoint, completedEncounterIds: checkpoint.world.encounters.map(s => s.id), progression: { ...checkpoint.progression, level: 2 } });
  const read = () => page.evaluate(() => localStorage.getItem('simple-rpg.save.v15'));
  const before = await read();
  await page.evaluate(() => {
    const original = Storage.prototype.setItem;
    Storage.prototype.setItem = function (key, value) {
      if (key === 'simple-rpg.save.v15') throw Error('quota');
      original.call(this, key, value);
    };
  });
  const find = page.getByRole('button', { name: 'Find more monsters' });
  await find.click();
  await expect(page.getByRole('status', { name: 'Save status' })).toContainText('cannot be saved');
  await expect(find).toBeEnabled();
  await page.getByText('Character', { exact: true }).click();
  await page.getByRole('button', { name: 'Raise Prowess' }).click();
  await expect(page.getByLabel('Character progression')).toContainText('1 point available');
  expect(await read()).toBe(before);
  await page.reload();
  await page.getByRole('button', { name: 'Resume', exact: true }).click();
  await find.click();
  await expect(find).toHaveCount(0);
  await page.getByText('Character', { exact: true }).click();
  await page.getByRole('button', { name: 'Raise Prowess' }).click();
  await expect(page.getByLabel('Hero health')).toHaveText('5 / 6 HP');
});

test('two open tabs cannot spend the same point twice', async ({page,context}) => {
  await seed(page, { ...checkpoint, progression: { ...checkpoint.progression, level: 2 } });
  const second = await context.newPage();
  await second.goto('./');
  await second.getByRole('button', {name:'Resume', exact:true}).click();
  for (const candidate of [page,second]) {
    await candidate.bringToFront();
    await candidate.getByText('Character', {exact:true}).click();
  }
  await page.bringToFront();
  await page.getByRole('button', {name:'Raise Combat', exact:true}).click();
  await expect(page.getByLabel('Character skills')).toContainText('Combat 3');
  await second.bringToFront();
  await second.getByRole('button', {name:'Raise Prowess', exact:true}).click();
  await expect(second.getByRole('status', {name:'Save status'})).toContainText('changed in another tab');
  const progress=await page.evaluate(()=>JSON.parse(localStorage.getItem('simple-rpg.save.v15')!).slots[0].checkpoint.progression);
  expect(progress.investments).toMatchObject({attributes:{prowess:0},skills:{combat:1}});
});

test('Retry save commits two pending victories exactly once', async ({page}) => {
  const world = { ...checkpoint.world, encounters: checkpoint.world.encounters.map((s, index) => ({ ...s, position: { x: index + 4, y: 3 } })) };
  await seed(page,{...checkpoint,world,wave:3,completedEncounterIds:['slime-3'],progression:{...checkpoint.progression,xp:4}});
  await page.evaluate(() => {
    const original = Storage.prototype.setItem;
    window.restoreProgressionTestWrites = () => { Storage.prototype.setItem = original; };
    Storage.prototype.setItem = function (key, value) {
      if (key.endsWith('.v15')) throw Error('quota');
      original.call(this, key, value);
    };
  });
  await steps(page,'right');
  await attack(page,[8,8,8,8,8,1,1,1,1,1]);
  await page.getByRole('button',{name:'Back to clearing'}).click();
  await steps(page,'right',2);
  await attack(page,[8,8,8,8,8,1,1,1,1,1]);
  await page.getByRole('button',{name:'Back to clearing'}).click();
  await expect(page.getByRole('button',{name:'Find more monsters'})).toBeDisabled();
  await page.getByText('Character',{exact:true}).click();
  await expect(page.getByLabel('Character progression')).toContainText('Level 2 · 10 / 15 total XP');
  await expect(page.getByRole('button',{name:'Raise Combat'})).toHaveCount(0);
  await page.evaluate(() => window.restoreProgressionTestWrites!());
  await page.getByRole('button',{name:'Retry save'}).click();
  await expect(page.getByRole('button',{name:'Find more monsters'})).toBeEnabled();
  await page.reload();
  await page.getByRole('button',{name:'Resume',exact:true}).click();
  await page.getByText('Character',{exact:true}).click();
  await expect(page.getByLabel('Character progression')).toContainText('Level 2 · 10 / 15 total XP · 1 point available');
});

test('an Iteration 5 peaceful adventure upgrades and can spawn a new wave', async ({page}) => {
  const {progression,initialSlimes,slimeLevel,...previous}=legacyCheckpoint(checkpoint,5);
  const oldCheckpoint={...previous,completedEncounterIds:checkpoint.world.encounters.map(slime=>slime.id)};
  const roster={version:6,slots:[{...wrapCheckpoint().slots[0],checkpoint:oldCheckpoint}]};
  await page.goto('./');
  await page.evaluate(value=>localStorage.setItem('simple-rpg.save.v6',JSON.stringify(value)),roster);
  await page.reload();
  await page.getByRole('button',{name:'Resume',exact:true}).click();
  await expect(page.getByRole('button',{name:'Find more monsters'})).toBeEnabled();
  await page.getByText('Character',{exact:true}).click();
  await expect(page.getByLabel('Character progression')).toContainText('Level 1 · 0 / 5 total XP');
  const upgraded=await page.evaluate(()=>JSON.parse(localStorage.getItem('simple-rpg.save.v15')!));
  expect(upgraded.slots[0].checkpoint.initialEncounters).toEqual(checkpoint.initialEncounters);
  expect(upgraded.slots[0].checkpoint.completedEncounterIds).toEqual(oldCheckpoint.completedEncounterIds);
});

for (const viewport of [{width:320,height:568},{width:390,height:844},{width:844,height:390}]) {
  test(`advancement controls retain keyboard focus at ${viewport.width}×${viewport.height}`, async ({ page }) => {
    await page.setViewportSize(viewport);
    await seed(page,{...checkpoint,completedEncounterIds:checkpoint.world.encounters.map(slime=>slime.id),progression:{...checkpoint.progression,level:3}});
    await page.addStyleTag({content:'.detail-content { font-size: 20px; } .advancement-controls button { font-size: 18px; }'});
    const sheet=page.getByText('Character',{exact:true});
    await sheet.focus();
    await page.keyboard.press('Enter');
    const raise=page.getByRole('button',{name:'Raise Combat',exact:true});
    await raise.focus();
    await page.keyboard.press('Enter');
    await expect(raise).toBeFocused();
    await expect(page.getByLabel('Character skills')).toContainText('Combat 3');
    await page.keyboard.press('Enter');
    await expect(sheet).toBeFocused();
    await expect(page.getByLabel('Character skills')).toContainText('Combat 4');
    const find=page.getByRole('button',{name:'Find more monsters'});
    await find.focus();
    await page.keyboard.press('Enter');
    await expect(find).toHaveCount(0);
    await expect(page.getByRole('button',{name:'Move up'})).toBeFocused();
    expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(viewport.width);
  });
}
