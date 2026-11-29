import type { MonsterId } from '../src/game/monsters';
import type { WaveRules } from '../src/game/waves';
import type { ClassId } from '../src/game/combat-actions';
import type { EquipmentState, EquipmentTier } from '../src/game/equipment';
import { expect, type Page } from '@playwright/test';
export const world = {version:3,layout:'woodland',width:20,height:20,encounters:[
  {id:'slime-1',species:'slime' as MonsterId,position:{x:15,y:15}}, {id:'slime-2',species:'slime' as MonsterId,position:{x:8,y:8}}, {id:'slime-3',species:'slime' as MonsterId,position:{x:10,y:10}},
]};
export const checkpoint = {version:14,equipment:{unlockedTier:1,weapon:null,armor:null} as EquipmentState,wave:1,waveRules:'bestiary' as WaveRules,progression:{curve:'linear-v1' as const,level:1,xp:0,investments:{attributes:{prowess:0,cunning:0,resistance:0},skills:{combat:0,subterfuge:0,lore:0}}},initialEncounters:world.encounters,character:{classId:'warrior' as ClassId,name:'Adventurer',attributes:{prowess:3,cunning:3,resistance:2},skills:{combat:2,subterfuge:2,lore:1}},world,position:{x:3,y:3},hp:5,completedEncounterIds:[] as string[]};
export const slotId='00000000-0000-4000-8000-000000000001';
type BrowserCheckpoint = typeof checkpoint & { currentResources?: number; equipment: EquipmentState };
export function wrapCheckpoint(value: BrowserCheckpoint = checkpoint) {
  const tier: EquipmentTier = value.wave >= 8 ? 3 : value.wave >= 4 ? 2 : 1;
  const equipment = tier > value.equipment.unlockedTier ? { ...value.equipment, unlockedTier: tier } : value.equipment;
  return { version:15, slots: [{ id: slotId, revision: 1, status: 'active', checkpoint: {
    ...value, equipment,
    waveRules: value.wave > 1 && value.world.encounters.every(entry => entry.species === 'slime') ? 'legacy-slime' : value.waveRules,
    initialEncounters: value.wave === 1 && value.world !== world ? value.world.encounters : value.initialEncounters,
  } }] };
}
export function legacyCheckpoint(value: BrowserCheckpoint, version: number) {
  const { wave, waveRules: _rules, world, initialEncounters, ...fields } = value;
  const { version: _version, encounters, ...geometry } = world;
  const placements = (entries: typeof encounters) => entries.map(({ id, position }) => ({ id, position }));
  return { ...fields, version, slimeLevel: wave, initialSlimes: placements(initialEncounters),
    world: { ...geometry, version: 2, slimes: placements(encounters) } };
}

export async function createCharacter(page:Page, build: Omit<typeof checkpoint.character,'classId'> & {classId?:ClassId}=checkpoint.character) {
  await page.getByRole('textbox',{name:'Character name',exact:true}).fill(build.name);
  const classPicker = page.getByRole('combobox', { name: 'Class', exact: true });
  if (await classPicker.count()) await classPicker.selectOption(build.classId ?? 'warrior');
  for(const [key,value] of Object.entries(build.attributes))for(let i=1;i<value;i++)await page.getByRole('button',{name:`Increase ${key}`,exact:true}).click();
  await page.getByRole('button',{name:'Next: skills',exact:true}).click();
  for(const [key,value] of Object.entries(build.skills))for(let i=0;i<value;i++)await page.getByRole('button',{name:`Increase ${key}`,exact:true}).click();
  await page.getByRole('button',{name:'Review character',exact:true}).click();
}
export async function startAdventure(page:Page,build=checkpoint.character) {
  await page.getByRole('button',{name:'New Character',exact:true}).click();
  await createCharacter(page,build);
  await page.getByRole('button',{name:'Begin adventure',exact:true}).click();
  await expect(page.getByLabel('Hero health')).toBeVisible();
  await expect(page.locator('#screen')).toHaveAttribute('aria-busy','false');
}
export async function seed(page:Page, value: BrowserCheckpoint = checkpoint) {
  await page.goto('./');
  await page.evaluate(value => localStorage.setItem('simple-rpg.save.v15',JSON.stringify(value)), wrapCheckpoint(value));
  await page.reload();
  await page.getByRole('button',{name:'Resume',exact:true}).tap();
  await expect(page.getByLabel('Position')).toBeVisible();
  await expect(page.locator('#screen')).toHaveAttribute('aria-busy','false');
}
export async function steps(page:Page, direction:string, count=1, initiativeFaces?:number[]) {
  const random = await page.evaluateHandle(() => Math.random);
  try {
    if (initiativeFaces) await setCombatFaces(page, initiativeFaces);
    else await page.evaluate(() => { Math.random = () => 0; });
    for(let i=0;i<count;i++) {await page.getByRole('button',{name:`Move ${direction}`,exact:true}).tap();await expect(page.locator('#screen')).toHaveAttribute('aria-busy','false');}
  } finally {
    await page.evaluate(original => { Math.random = original; }, random);
    await random.dispose();
  }
}
export async function enterBattle(page:Page) {
  await seed(page);
  await steps(page,'right',12); await steps(page,'down',12);
  await expect(page.getByRole('button',{name:'Melee',exact:true})).toBeVisible();
  await setCombatFaces(page, [...tradingFaces, 8,8,8,8,8,1,1,1,1]);
}

export const tradingFaces = [8,8,1,1,1, 1,1,1,1, 8,8,8, 8,1,1,1];
export const losingFaces = [1,1,1,1,1, 1,1,1,1, 8,8,8, 1,1,1,1];
declare global { interface Window { __combatOriginal?: () => number } }
export async function setCombatFaces(page: Page, faces: number[]): Promise<void> {
  await page.evaluate(faces => {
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
  await expect(page.getByRole('button', { name: /^(Attack|Melee|Magic)$/ })).toBeEnabled();
  const result=page.getByRole('status',{name:'Combat result'}),before=await result.textContent();
  await setCombatFaces(page, faces);
  await page.getByRole('button', { name: /^(Attack|Melee|Magic)$/ }).tap();
  await expect(result).not.toHaveText(before??'');
  await page.evaluate(() => { Math.random = window.__combatOriginal!; });
}
