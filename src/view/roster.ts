import { materialArt, modeCardArt, uiArtIcon, uiArtPath } from './ui-art';
import { isMaterialId, materialLabel, type MaterialInventory } from '../game/materials';
import { unusedSkillSummary } from './unused-skills';
import { CURRENT_ROSTER_VERSION } from '../game/save-keys';
import type { Checkpoint } from '../game/types';
import {deriveStats} from '../game/character';
import {CLASS_DEFINITIONS,OFFENSIVE_ACTIONS} from '../game/combat-actions';
import {MAX_CHARACTERS,projectAdventure,type RosterObservation} from '../game/roster';
import {classActionDetails,resourceText} from './class-action';
import {adventureCharacter} from '../game/consumable-effects';
import {getCappedCombatStats} from '../game/combat-actions';
import {equipmentSummary,initiativeText} from './equipment';
import {attackForLoadout,equippedCharacter} from '../game/gear';
import { SKILL_DESCRIPTIONS, type SkillKey } from '../game/skills';
import type { RosterSlot } from '../game/roster';
import {mountConfirmation} from './confirmation';
import { getRemainingMonsterCount } from '../game/world';
import { getBossRoomState } from '../game/boss-room';
import { progressionSummary } from '../game/progression';
import type { ClassId } from '../game/combat-actions';
type Callbacks={onCreate():void;onExplore(id:string):void;onRespec(slot:RosterSlot):void;onResume(id:string):void;onRestart(id:string,revision:number):void;onDelete(id:string,revision:number):void;onReset(raw:string,source?:RosterObservation['source']):void};
const title = (text: string) => text[0].toUpperCase() + text.slice(1);
const classSprite = (id: ClassId) => `<img class="class-sprite class-${id}" src="${import.meta.env.BASE_URL}sprites/classes/${id}-portrait.png" width="48" height="48" alt="">`;
function waveProgress(checkpoint: Checkpoint): string {
 const count = checkpoint.world.encounters.length;
 const room = getBossRoomState(checkpoint);
 const status = room === 'none' ? '' : room === 'defeated' ? ' · Boss defeated' : room === 'open' ? ' · Boss room unlocked' : ' · Boss room sealed';
 return `${count - getRemainingMonsterCount(checkpoint)} / ${count} monsters defeated${status}`;
}
function materialsDetails(materials: MaterialInventory) {
 const rows = Object.keys(materials).filter(isMaterialId).sort((a,b)=>a.localeCompare(b, undefined, { numeric: true }))
   .map(id=>`<li>${materialArt(id)}${materials[id]} × ${materialLabel(id)}</li>`).join('');
 return `<section aria-label="Materials"><h2>Materials</h2>${rows ? `<ul>${rows}</ul>` : '<p>No materials gathered.</p>'}</section>`;
}
export function mountRoster(root:HTMLElement,callbacks:Callbacks){
 let observation:RosterObservation={status:'empty',raw:null,roster:{version:CURRENT_ROSTER_VERSION,slots:[]}},canMutate=false,pending=false;
 let rendered=false;
 let selected:string|null=null,mode:'list'|'detail'|'delete'|'reset'='list',source:string|null=null,message='';
 let resetSource:RosterObservation['source'];
 let detailsOpen=false;
 let confirmation:ReturnType<typeof mountConfirmation>|null=null;
 const controller=new AbortController();
 const find=()=>observation.roster?.slots.find(s=>s.id===selected);
 function render(focus=true){
  rendered=true;
  const focused=document.activeElement instanceof HTMLElement&&root.contains(document.activeElement)?(document.activeElement.tagName==='H1'?'heading':document.activeElement.dataset.focus):null;
  const disclosure = root.querySelector<HTMLDetailsElement>('.roster-details');
  if (disclosure) detailsOpen = disclosure.open;
  confirmation?.destroy();confirmation=null;
  const slot=find();if(selected&&!slot){mode='list';selected=null;message='This character is no longer available.';focus=true;}
  root.toggleAttribute('data-roster-welcome', mode === 'list' && observation.status === 'empty' && !observation.roster?.slots.length);
  if(mode==='delete'&&slot){
   source=String(slot.revision);
   confirmation=mountConfirmation(root,{title:'End this story?',message:`Delete ${slot.shared.character.name} and their saved progress? This cannot be undone.`,cancel:'Keep character',confirm:'Delete permanently',onCancel(){mode='detail';render(false);root.querySelector<HTMLElement>('[data-roster="delete"]')?.focus();},onConfirm(){callbacks.onDelete(slot.id,slot.revision);}});
  }else if(mode==='reset'){
   source=observation.raw;
   resetSource=observation.source;
   confirmation=mountConfirmation(root,{title:'Reset unreadable roster?',message:resetSource!==undefined?'Start an empty roster for this version. The older roster will stay in browser storage.':'This permanently removes the unreadable roster and all adventures in it. This cannot be undone.',cancel:'Keep data',confirm:'Reset roster',onCancel(){mode='list';render();},onConfirm(){if(source!==null)callbacks.onReset(source,resetSource);}});
  }else if(mode==='detail'&&slot){
   const {progression,equipment,gold}=slot.shared;
   const checkpoint = projectAdventure(slot);
   const c=checkpoint?adventureCharacter(checkpoint):equippedCharacter(slot.shared),stats=deriveStats(c),offense=attackForLoadout(equipment),pools=getCappedCombatStats(c,offense,stats.initiative);
   root.innerHTML=`<div class="roster-identity">${classSprite(c.classId)}<div><h1 tabindex="-1" data-name></h1>
     <p class="roster-class" aria-label="Character class">${CLASS_DEFINITIONS[c.classId].label}</p></div></div>
     <p class="description" aria-label="Character progression">${progressionSummary(progression)}</p>
     <p class="description">${checkpoint ? `${slot.adventure?.status==='defeated'?'Defeated':`${checkpoint.hp} / ${stats.maxHp} Health`} · ${title(checkpoint.world.tileset)} · ${waveProgress(checkpoint)}` : 'Adventure ready to start'}</p>
     <div class="actions roster-mode-actions"><div class="mode-choices">
       <button class="primary${slot.needsSkillRespec ? '' : ' mode-choice'}" data-roster="play" data-focus="detail-play">
         ${slot.needsSkillRespec ? 'Choose Skills' : `${modeCardArt('adventure')}<span>${slot.adventure?.status === 'defeated' ? 'Restart adventure' : checkpoint ? 'Resume adventure' : 'New Adventure'}</span>`}
       </button>
       ${slot.needsSkillRespec ? '' : `<button class="mode-choice" data-roster="explore" data-focus="detail-explore">${modeCardArt('exploration')}<span>Explore</span></button>`}
     </div><button data-roster="back" data-focus="detail-back">Back</button></div>${equipmentSummary(equipment,gold)}
     <details class="game-details roster-details" ${detailsOpen ? 'open' : ''}><summary data-focus="detail-summary">${uiArtIcon('character')}Character details</summary><div class="detail-content">
     <div class="roster-sheet">${[...Object.entries(c.attributes),...(slot.needsSkillRespec ? [] : Object.entries(c.skills))].map(([key,value])=>`<p><span>${title(key)}${SKILL_DESCRIPTIONS[key as SkillKey] === 'No gameplay check yet' ? ' (unused)' : ''}</span><strong>${value}</strong></p>`).join('')}</div>
     ${slot.needsSkillRespec ? '<p class="description">Choose your new Skills to continue.</p>' : `<p class="description">Health ${stats.maxHp} · Initiative ${initiativeText(pools)} · Resource capacity ${stats.resourceCapacity}<br>${OFFENSIVE_ACTIONS[offense].label} ${pools.attack}d10 · Defense ${pools.defense}d10</p>`}
     ${checkpoint?.currentResources === undefined ? '' : `<p aria-label="Resources">${resourceText(checkpoint.currentResources, stats.resourceCapacity)}</p>`}
     ${slot.needsSkillRespec ? '' : classActionDetails(c)}${unusedSkillSummary()}${materialsDetails(slot.shared.materials)}<button class="danger" data-roster="delete" data-focus="detail-delete">Delete character</button></div></details>
     <p class="roster-message" role="status"></p>`;
   root.querySelector('[data-name]')!.textContent=c.name;
   root.querySelector<HTMLButtonElement>('[data-roster="play"]')!.disabled=(!slot.adventure || slot.needsSkillRespec || slot.adventure.status==='defeated')&&!canMutate;
   const explore = root.querySelector<HTMLButtonElement>('[data-roster="explore"]');
   if (explore) explore.disabled = !canMutate;
   root.querySelector<HTMLButtonElement>('[data-roster="delete"]')!.disabled=!canMutate;
  }else{
   const slots=observation.roster?.slots??[];
   const welcome = root.hasAttribute('data-roster-welcome');
   const branding = welcome ? `<div class="welcome-brand"><img src="${uiArtPath('branding/wordmark.png')}" alt="Simple RPG"><p>A World in Your Pocket</p></div>` : '';
   root.innerHTML=`${branding}<div class="roster-list"><h1 tabindex="-1">Your adventures</h1><div class="roster-count"><strong>Characters</strong><span aria-label="Roster capacity">${slots.length} / 10 slots</span></div><button data-roster="create" data-focus="create" class="primary roster-wide" ${!canMutate||!observation.roster||slots.length>=MAX_CHARACTERS?'disabled':''}>New Character</button>${slots.length>=MAX_CHARACTERS?'<p class="creation-notice">All 10 slots are in use. Delete a character to make room for a new one.</p>':''}${observation.status==='invalid'?'<p class="creation-notice">Your roster could not be read.</p><button data-roster="reset" '+(!canMutate?'disabled':'')+'>Reset roster</button>':''}<div data-slots></div><p class="roster-message" role="status"></p><p class="save-status">Each character has their own Adventure and Exploration progress. Saves are stored in this browser.</p></div>`;
   const container=root.querySelector('[data-slots]')!;
   for(const s of slots){
    const article=document.createElement('article');article.className='roster-slot';article.setAttribute('aria-label',s.shared.character.name);
    const { character, progression } = s.shared;
    const checkpoint = projectAdventure(s);
    article.innerHTML=`<div class="roster-identity">${classSprite(character.classId)}<div><h2></h2><p class="roster-class">${CLASS_DEFINITIONS[character.classId].label} · Level ${progression.level}</p></div></div>
     <p>${checkpoint ? `${s.adventure?.status==='defeated'?'<strong class="roster-defeated">Defeated</strong>':`${title(checkpoint.world.tileset)} · ${checkpoint.hp} / ${deriveStats(adventureCharacter(checkpoint)).maxHp} HP`} · ${waveProgress(checkpoint)}` : 'Adventure ready to start'}</p>
     <div class="actions"><button class="primary" data-roster="slot-play">${s.needsSkillRespec?'Choose Skills':s.adventure?.status==='defeated'?'Restart':checkpoint?'Resume':'New Adventure'}</button><button data-roster="view">View</button></div>`;
    article.querySelector('h2')!.textContent=s.shared.character.name;
    for(const b of article.querySelectorAll<HTMLButtonElement>('button')){b.dataset.id=s.id;b.dataset.focus=`${b.dataset.roster}-${s.id}`;}
    article.querySelector<HTMLButtonElement>('[data-roster="slot-play"]')!.disabled=(!s.adventure || s.needsSkillRespec || s.adventure.status==='defeated')&&!canMutate;
    container.append(article);
   }
   if(!slots.length&&observation.status==='empty')container.innerHTML='<p class="description">Your first story starts here. Create a character to begin an adventure.</p>';
  }
  if(confirmation){confirmation.showMessage(message);confirmation.setPending(pending);}
  else{root.querySelector('.roster-message')!.textContent=message;if(pending)root.querySelectorAll<HTMLButtonElement>('button').forEach(b=>{b.disabled=true});}
  if(focus&&!confirmation)root.querySelector<HTMLElement>('h1')?.focus({preventScroll:true});
  else if(focused==='heading'&&!confirmation)root.querySelector<HTMLElement>('h1')?.focus({preventScroll:true});
  else if(focused&&!confirmation)Array.from(root.querySelectorAll<HTMLElement>('[data-focus]')).find(element=>element.dataset.focus===focused)?.focus({preventScroll:true});
 }
 root.addEventListener('click',event=>{
  if(confirmation||pending)return;const button=(event.target as Element).closest<HTMLButtonElement>('button[data-roster]');if(!button||button.disabled)return;
  if(button.dataset.id)selected=button.dataset.id;
  switch(button.dataset.roster){
   case 'explore': {const slot=find();if(slot)callbacks.onExplore(slot.id);break;}
   case 'create':callbacks.onCreate();break;
   case 'view':mode='detail';message='';detailsOpen=false;render();break;
   case 'slot-play':case 'play':{const slot=find();if(slot){if(slot.needsSkillRespec)callbacks.onRespec(slot);else if(slot.adventure?.status==='defeated')callbacks.onRestart(slot.id,slot.revision);else callbacks.onResume(slot.id);}break;}
   case 'back':{const previous=selected;mode='list';selected=null;message='';render(false);detailsOpen=false;
    root.querySelector<HTMLElement>(`[data-roster="view"][data-id="${previous}"]`)?.focus();break;}
   case 'delete':mode='delete';message='';render();break;
   case 'reset':mode='reset';message='';render();break;
  }
 },{signal:controller.signal});
 return {
  select(id:string){selected=id;mode='detail';detailsOpen=false;message='';render();},
  update(next:RosterObservation,allow:boolean){const before=observation,oldPermission=canMutate;observation=next;canMutate=allow;
   if(confirmation&&((mode==='delete'&&source===String(find()?.revision))||(mode==='reset'&&source===next.raw&&resetSource===next.source)))return;
   if(confirmation)message='Saved data changed. Review and confirm again.';
   if(mode==='reset'&&next.status!=='invalid')mode='list';
   if(!rendered||JSON.stringify(before)!==JSON.stringify(next)||oldPermission!==allow)render(!rendered);
  },
  setPending(value:boolean){pending=value;if(confirmation)confirmation.setPending(value);else render(false);},
  showMessage(value:string){message=value;if(confirmation)confirmation.showMessage(value);else root.querySelector('.roster-message')!.textContent=value;},
  destroy(){confirmation?.destroy();controller.abort();root.removeAttribute('data-roster-welcome');root.replaceChildren();},
 };
}
