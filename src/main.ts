import type { EncounterSettlement } from './game/consumable-effects';
import { isCombatCommand } from './game/combat-actions';
import Phaser from 'phaser';
import {GameScene} from './view/GameScene';
import {mountUi} from './view/ui';
import { advanceEncounterLog, type EncounterLogEntry } from './view/encounter-log';
import type {UiAction,Action,Direction} from './game/types';
import {createSession,transition} from './game/session';
import {createRosterStore,type RosterResult} from './game/roster-store';
import {projectAdventure, type RosterSlot} from './game/roster';
import {ROSTER_KEY} from './game/save';
import {isAcceptanceBase} from './game/save-keys';
import type {SaveLocks} from './game/save-coordinator';
import {VIEWPORT_TILES,TILE_SIZE} from './game/viewport';
import './style.css';
import { availablePoints, effectiveCharacter } from './game/progression';

import { canReachShop } from './game/shop-placement';
import type { VictoryAward } from './game/loot';
import { isUnspentFloorTrapAt, type MapFeatureAction } from './game/map-features';
import { moveAdventure } from './game/world';
import { getBossRoomState, isBossRoomTile } from './game/boss-room';

const lootRandom = Math.random;
let pendingSettlements: EncounterSettlement[] = [];
let pendingAwards: VictoryAward[] = [];
let pendingFeature: (MapFeatureAction & { id: string; expectedRevision: number }) | null = null;
let history: readonly EncounterLogEntry[] = [];
const allowEarlyBiome=isAcceptanceBase(import.meta.env.BASE_URL);
const ui=mountUi(document.querySelector<HTMLElement>('#app')!,allowEarlyBiome);
const scene=new GameScene();let state=createSession(),selected:RosterSlot|null=null;
let storage:Storage|null=null,locks:SaveLocks|undefined;
try{storage=window.localStorage;}catch{/* Read failure is visible in the roster. */}
try{locks=navigator.locks;}catch{/* Browsers without locks can resume read-only. */}
const store=createRosterStore(storage,locks,ROSTER_KEY,{allowEarlyBiome});
let canMutate=!!storage&&!!locks,dirty=false,stale=false,active=true,busy=false,pending=0,queue=Promise.resolve();
const unsaved='Progress cannot be saved in this browser. You can still play.';
let saveStatus='';
const messages:Record<Exclude<RosterResult['kind'],'saved'>,string>={full:'All 10 slots are in use. Return to characters and delete one to make room.',stale:'This adventure changed in another tab. Return to characters to load the latest save.',missing:'This character was deleted in another tab. Return to characters.',invalid:'Saved data could not be read or this change is invalid.',unavailable:unsaved,'write-failed':unsaved};
function observation(){const o=store.read();ui.setRoster(o,canMutate&&o.status!=='unavailable');return o;}
function bossUnlockPending(): boolean {
 const savedAdventure = selected && projectAdventure(selected);
 return !!savedAdventure && state.kind !== 'title' && getBossRoomState(savedAdventure) === 'sealed'
   && getBossRoomState(state.checkpoint) === 'open';
}
function render(){const gatePending=bossUnlockPending();ui.render(state,saveStatus,dirty||!!pendingFeature,canMutate&&!stale,!!pendingFeature,gatePending,history);scene.renderState(state,gatePending);ui.setBusy(busy||pending>0);}
function refresh(){if(state.kind!=='title')return;const o=observation();saveStatus=o.status==='invalid'?'Your roster could not be read.':o.status==='unavailable'||!canMutate?unsaved:'';render();}
function failed(result:Exclude<RosterResult,{kind:'saved'}>){
 // A failed read can recover in this session; failed lock acquisition cannot.
 if(result.kind==='unavailable'&&result.observation.status!=='unavailable')canMutate=false;
 saveStatus=messages[result.kind];ui.showCreationMessage(saveStatus);ui.showRosterMessage(saveStatus);
 if(result.kind==='missing'||result.kind==='stale')stale=true;
}
function enter(slot:RosterSlot){
 const checkpoint = projectAdventure(slot);
 if(slot.needsSkillRespec || !checkpoint)return;
 clearPendingOutcomes();history=[];selected=slot;dirty=false;stale=false;state=createSession();
 state=transition(state,{type:slot.adventure?.status==='defeated'?'resumeDefeat':'continue',checkpoint:structuredClone(checkpoint)});
 scene.resetViewport();ui.completeCreation();saveStatus=canMutate?'Adventure ready.':unsaved;
}
function clearPendingOutcomes(){pendingAwards=[];pendingSettlements=[];pendingFeature=null;}
function returnToRoster(){clearPendingOutcomes();history=[];state=createSession();selected=null;dirty=false;stale=false;refresh();}
async function persist(){
 if(!selected||state.kind==='title'||state.kind==='battle'||state.kind==='shopping')return;
 if(stale){dirty=true;return;}
 const result=await store.transact({type:'update',id:selected.id,expectedRevision:selected.revision,checkpoint:state.checkpoint,awards:pendingAwards,settlements:pendingSettlements.length ? pendingSettlements : undefined,status:state.kind==='defeat'?'defeated':'active'});
 if(result.kind==='saved'&&result.slot){
  const checkpoint = projectAdventure(result.slot)!;
  const discovered = !state.checkpoint.mapFeatures?.trapDetected && checkpoint.mapFeatures?.trapDetected;
  state={...state,checkpoint};
  clearPendingOutcomes();selected=result.slot;dirty=false;saveStatus=discovered?'Trap detected.':'Adventure saved on this device.';
 }
 else if(result.kind!=='saved'){dirty=true;failed(result);}
}
async function useMapFeature(command: NonNullable<typeof pendingFeature>){
 if(state.kind!=='exploring')return;
 const result=await store.transact(command);
 if(result.kind==='saved'&&result.slot&&result.featureOutcome){
  pendingFeature=null;
  selected=result.slot;
  const { trapRoll, reward }=result.featureOutcome;
  const checkpoint = projectAdventure(result.slot)!;
  const trap = trapRoll ? `Trap (Tier ${checkpoint.world.features!.trap!.tier}) dealt ${trapRoll.damage} damage.` : undefined;
  state={kind:result.slot.adventure?.status==='defeated'?'defeat':'exploring',checkpoint,mapNotice:{trap,reward:reward ?? undefined}};
  saveStatus='Adventure saved on this device.';
 }else if(result.kind!=='saved'){
  failed(result);
  pendingFeature=canMutate&&(result.kind==='write-failed'||result.kind==='unavailable')?command:null;
  if(pendingFeature)saveStatus='This action cannot be saved yet. Retry save or return to characters.';
 }
}
async function process(action:UiAction){
 if(pendingFeature){
  if(action.type==='retrySave')await useMapFeature(pendingFeature);
  else if(action.type==='returnToRoster'||action.type==='discardProgress')returnToRoster();
  return;
 }
 if(action.type==='openShop'){
  if(state.kind!=='exploring')return;
  const shop=state.checkpoint.shops.find(shop=>shop.kind===action.shop);
  if(shop&&canReachShop(state.checkpoint.position,shop))state={kind:'shopping',checkpoint:state.checkpoint,shop:shop.kind};
  return;
 }
 if(action.type==='closeShop'){
  if(state.kind==='shopping')state={kind:'exploring',checkpoint:state.checkpoint};
  return;
 }
 if(action.type==='buyGear'||action.type==='sellGear'||action.type==='buyConsumable'||action.type==='sellConsumable'){
  if(state.kind!=='shopping'||action.shop!==state.shop||!selected||dirty||stale||!canMutate)return;
  const result=await store.transact({...action,id:selected.id,expectedRevision:selected.revision});
  if(result.kind==='saved'&&result.slot){
   selected=result.slot;
   state={...state,checkpoint:projectAdventure(result.slot)!};
   saveStatus=action.type.startsWith('buy')?'Item purchased.':'Item sold.';
  }else if(result.kind!=='saved')failed(result);
  return;
 }
 if(state.kind==='shopping')return;
 if(state.kind==='exploring'){
  const destination=action.type==='move'?moveAdventure(state.checkpoint,action.direction):null;
  const room=state.checkpoint.world.bossRoom;
  if(destination&&room&&bossUnlockPending()&&isBossRoomTile(room,destination))return;
  const floor=destination&&isUnspentFloorTrapAt(state.checkpoint,destination);
  if(floor||action.type==='openChest'){
   if(!selected||stale||!canMutate){
    saveStatus='This action requires a writable save. Return to characters to reload the adventure.';
    return;
   }
   if(dirty){
    saveStatus='Progress cannot be saved yet. Retry save before continuing.';
    return;
   }
   const feature:MapFeatureAction=action.type==='move'?{type:'stepOnTrap',direction:action.direction}:{type:'openChest'};
   await useMapFeature({...feature,id:selected.id,expectedRevision:selected.revision});
   return;
  }
 }
 if(action.type==='newGame'){
  if(state.kind!=='title')return;
  const result=await store.transact({type:'create',character:action.character});
  if(result.kind==='saved'&&result.slot)enter(result.slot);else if(result.kind!=='saved'){observation();failed(result);}return;
 }
 if(action.type==='respecSkills'){
  if(state.kind!=='title')return;
  const result=await store.transact(action);
  if(result.kind==='saved'&&result.slot)enter(result.slot);
  else if(result.kind!=='saved'){observation();failed(result);}
  return;
 }
 if(action.type==='resumeSlot'){
  if(state.kind!=='title')return;const o=observation(),slot=o.roster?.slots.find(s=>s.id===action.id);
  if (slot?.adventure) {
   enter(slot);
  } else if (slot) {
   const result = await store.transact({ type: 'newAdventure', id: slot.id, expectedRevision: slot.revision });
   if (result.kind === 'saved' && result.slot) enter(result.slot);
   else if (result.kind !== 'saved') failed(result);
  } else {
   saveStatus='This character is no longer available.';ui.showRosterMessage(saveStatus);
  }
  return;
 }
 if(action.type==='findMoreMonsters'||action.type==='findInNextBiome'||action.type==='findAndSpawnBoss'||action.type==='spendPoint'||action.type==='equip'||(action.type==='useItem'&&state.kind==='exploring')){
  if((action.type==='findInNextBiome'||action.type==='findAndSpawnBoss')&&!allowEarlyBiome)return;
  if(!selected||state.kind!=='exploring'||dirty||stale||!canMutate)return;
  const id=selected.id,expectedRevision=selected.revision;
  const result=await store.transact(action.type==='findMoreMonsters'||action.type==='findInNextBiome'
   ? {type:'findMoreMonsters',id,expectedRevision,early:action.type==='findInNextBiome'}
   : {...action,id,expectedRevision});
  if(result.kind==='saved'&&result.slot){
   const checkpoint = projectAdventure(result.slot)!;
   const discovered = !state.checkpoint.mapFeatures?.trapDetected && checkpoint.mapFeatures?.trapDetected;
   selected=result.slot;
   state={kind:'exploring',checkpoint};
   if(action.type==='findMoreMonsters'||action.type==='findInNextBiome'||action.type==='findAndSpawnBoss')scene.resetViewport();
   saveStatus=action.type==='equip'?'Equipment saved.':action.type==='useItem'?'Potion or elixir used.':
    action.type==='findAndSpawnBoss'?'Boss room unlocked.':'More monsters appeared.';
   if(action.type==='spendPoint'){
    const {group,key}=action.rating;
    const hero=effectiveCharacter(state.checkpoint.character,state.checkpoint.progression);
    const rating=group==='attributes'?hero.attributes[key]:hero.skills[key];
    const label=key[0].toUpperCase()+key.slice(1);
    saveStatus=`${label} raised to ${rating}. ${availablePoints(state.checkpoint.progression)} points available.`;
   }
   if(discovered)saveStatus+=' Trap detected.';
  }else if(result.kind!=='saved')failed(result);
  return;
 }
 if(action.type==='deleteSlot'||action.type==='resetRoster'||action.type==='restartSlot'||action.type==='restart'){
  if(action.type==='restart'&&(!selected||state.kind!=='defeat'||dirty||stale||!canMutate))return;
  if(action.type!=='restart'&&state.kind!=='title')return;
  const command=action.type==='resetRoster'?{type:'reset' as const,expectedRaw:action.raw,source:action.source}:!('id' in action)?{type:'restart' as const,id:selected!.id,expectedRevision:selected!.revision}:{type:action.type==='deleteSlot'?'delete' as const:'restart' as const,id:action.id,expectedRevision:action.revision};
  const result=await store.transact(command);
  if(result.kind==='saved'){
   if(result.slot)enter(result.slot);else{
    saveStatus=`${action.type==='deleteSlot'?'Character and adventure deleted.':'Roster reset.'} ${result.roster.slots.length} / 10 slots.`;
    observation();ui.showRosterMessage(saveStatus);
   }
  }else{if(state.kind==='title')observation();failed(result);}return;
 }
 if(action.type==='returnToRoster'){
  if(state.kind==='battle'||state.kind==='title')return;
  if(dirty)ui.confirmDiscard();else returnToRoster();return;
 }
 if(action.type==='discardProgress'){returnToRoster();return;}
 if(action.type==='retrySave'){if(dirty)await persist();return;}
 const previous=state;
 state=transition(state,action as Action,Math.random,lootRandom);
 history=advanceEncounterLog(history,previous,state,action as Action);
 if (state !== previous && 'settlement' in state && state.settlement) pendingSettlements.push(state.settlement);
 if (state !== previous && state.kind === 'victory' && state.award) pendingAwards.push(state.award);
 if(state!==previous&&state.kind!=='title'&&state.kind!=='battle'&&action.type!=='acknowledgeVictory')await persist();
}
function dispatch(action:UiAction){
 const combatInput=isCombatCommand(action.type)||(state.kind==='battle'&&action.type==='useItem');
 if(!active||pending>0||(ui.isConfirming()&&action.type!=='discardProgress')||(busy&&combatInput))return;
 const resolving=state.kind==='battle'&&combatInput;
 let done=false,delayDone=!resolving;
 const unlock=()=>{if(resolving&&done&&delayDone)busy=false;ui.setBusy(busy||pending>0);};
 if(resolving){busy=true;window.setTimeout(()=>{delayDone=true;unlock();},300);}
 pending++;ui.setCreationPending(true);ui.setBusy(true);
 queue=queue.then(()=>process(action)).catch(()=>{saveStatus=unsaved;ui.showCreationMessage(saveStatus);ui.showRosterMessage(saveStatus);}).finally(()=>{
  pending--;done=true;ui.setCreationPending(false);render();unlock();
 });
}
ui.onAction(dispatch);refresh();
window.addEventListener('storage',refresh);
window.addEventListener('blur',()=>{active=false;});
window.addEventListener('focus',()=>{active=true;refresh();});
document.addEventListener('visibilitychange',()=>{active=!document.hidden;if(active)refresh();});
const directions:Record<string,Direction>={ArrowUp:'up',w:'up',ArrowDown:'down',s:'down',ArrowLeft:'left',a:'left',ArrowRight:'right',d:'right'};
window.addEventListener('keydown',event=>{
 if(ui.isConfirming())return;
 if(event.target instanceof Element&&event.target.closest('input,textarea,select,[contenteditable="true"]'))return;
 if(event.repeat&&(event.key==='Enter'||event.key===' '))event.preventDefault();
 const direction=directions[event.key];const readingDetails=event.target instanceof Element&&event.target.closest('details');
 if(direction&&state.kind==='exploring'&&!readingDetails){event.preventDefault();if(!event.repeat)dispatch({type:'move',direction});}
});
new Phaser.Game({type:Phaser.AUTO,parent:'canvas',width:VIEWPORT_TILES*TILE_SIZE,height:VIEWPORT_TILES*TILE_SIZE,pixelArt:true,backgroundColor:'#223f35',banner:false,scene:[scene],audio:{noAudio:true}});
