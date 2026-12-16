import { clampSavedExpedition } from './expedition-save';
import { changeExpedition, type ExpeditionStoreAction } from './expedition-transactions';
import { bossStats } from './bosses';
import { canEnterBossRoom, getBossRoomState } from './boss-room';
import { validateSettlements } from './consumable-save';
import { applyExplorationItem, clampConsumableCaps, type EncounterSettlement } from './consumable-effects';
import type { ConsumableId } from './consumables';
import { applyShopTrade, type ShopTrade } from './shop-transactions';
import { CURRENT_ROSTER_VERSION, type PreviousRosterVersion } from './save-keys';
import {createSaveCoordinator,type SaveLocks} from './save-coordinator';
import {loadRoster,parseCheckpoint,writeRoster} from './save';
import { adventureFields, createSharedCharacter, MAX_CHARACTERS, projectAdventure, withAdventure, type RosterObservation, type RosterSave, type RosterSlot, type SharedCharacterState } from './roster';
import type {Character,Checkpoint,WorldDefinition} from './types';
import { deriveStats, isValidCharacter } from './character';
import { startingResources } from './combat-actions';
import { isStartingAllocation, type SkillRatings } from './skills';
import {createCheckpoint,findAndSpawnBoss,findMoreMonsters,generateWorld,restartCheckpoint} from './world';
import {awardXp,effectiveCharacter,hasSupportedCombatPools,spendPoint,type Rating} from './progression';
import {monsterStats} from './waves';
import { monsterThreat } from './monster-rarity';
import { equippedCharacter, swapGear, type GearLoadout } from './gear';
import { applyVictoryLoot, isValidBossVictoryLoot, isValidVictoryLoot, type VictoryAward } from './loot';
import { discoverMapTrap, initializeMapFeatures, isUnspentFloorTrapAt, resolveMapFeature, type MapFeatureAction, type MapFeatureOutcome } from './map-features';
import { discoverAfterCombat } from './map-feature-save';

export type RosterCommand=
 |{type:'create';character:Character}
 |{type:'createCharacter';character:Character}
 |{type:'newAdventure';id:string;expectedRevision:number}
 |{type:'updateExpedition';id:string;expectedRevision:number;action:ExpeditionStoreAction}
 |{type:'update';id:string;expectedRevision:number;checkpoint:Checkpoint;status:'active'|'defeated';awards: readonly VictoryAward[];settlements?: readonly EncounterSettlement[]}
 |{type:'useItem';id:string;expectedRevision:number;item:ConsumableId}
 |{type:'restart';id:string;expectedRevision:number}
 |{type:'respecSkills';id:string;expectedRevision:number;skills:SkillRatings}
 |{type:'delete';id:string;expectedRevision:number}
 |{type:'findMoreMonsters';id:string;expectedRevision:number;early?:boolean}
 |{type:'findAndSpawnBoss';id:string;expectedRevision:number}
 |{type:'spendPoint';id:string;expectedRevision:number;rating:Rating}
 |{type:'equip';id:string;expectedRevision:number;loadout:GearLoadout}
 |(ShopTrade & {id:string;expectedRevision:number})
 |(MapFeatureAction & {id:string;expectedRevision:number})
 |{type:'reset';expectedRaw:string;source?:PreviousRosterVersion};
export type RosterResult={kind:'saved';roster:RosterSave;slot:RosterSlot|null;featureOutcome?: MapFeatureOutcome}
 |{kind:'full'|'stale'|'missing'|'invalid'|'unavailable'|'write-failed';observation:RosterObservation};
export function createRosterStore(storage:Pick<Storage,'getItem'|'setItem'>|null,locks:SaveLocks|undefined,key:string,dependencies:{newId?:()=>string;newWorld?:()=>WorldDefinition;newWaveRandom?:()=>number;newAdventureRandom?:()=>number;allowEarlyBiome?:boolean}={}){
 function startAdventure(shared: SharedCharacterState): Checkpoint {
  const initial = createCheckpoint((dependencies.newWorld ?? generateWorld)(), shared.character, dependencies.newAdventureRandom);
  const checkpoint = { ...initial, ...adventureFields(shared) };
  const stats = deriveStats(equippedCharacter(checkpoint));
  return initializeMapFeatures({
   ...checkpoint, hp: stats.maxHp,
   ...(shared.character.classId === 'cleric' ? { currentResources: startingResources(stats.resourceCapacity) } : {}),
  });
 }
 const coordinator=createSaveCoordinator(locks,key.replace(/\.v\d+$/,''));
 const read=():RosterObservation=>storage?loadRoster(storage,key):{status:'unavailable',raw:null,roster:null};
 return {read,transact(command:RosterCommand):Promise<RosterResult>{
  return coordinator.run(canWrite=>{
   const observation=read();const fail=(kind:Exclude<RosterResult['kind'],'saved'>):RosterResult=>({kind,observation});
   if(!canWrite||!storage||observation.status==='unavailable')return fail('unavailable');
   let roster=observation.roster,slot:RosterSlot|null=null;
   let featureOutcome: MapFeatureOutcome | undefined;
   if(command.type==='reset'){
    if(observation.raw!==command.expectedRaw||observation.source!==command.source)return fail('stale');
    if(observation.status!=='invalid')return fail('invalid');
    roster={version:CURRENT_ROSTER_VERSION,slots:[]};
   }else{
    if(!roster)return fail('invalid');
    if(command.type==='create'||command.type==='createCharacter'){
     if(roster.slots.length>=MAX_CHARACTERS)return fail('full');
     if(!isValidCharacter(command.character))return fail('invalid');
     slot = {
      id: (dependencies.newId ?? (() => crypto.randomUUID()))(), revision: 1,
      shared: createSharedCharacter(command.character), adventure: null, expedition: null, expeditionOffers: {},
     };
     if (command.type === 'create') slot = withAdventure(slot, startAdventure(slot.shared), 'active');
     roster={...roster,slots:[...roster.slots,slot]};
    }else{
     const index=roster.slots.findIndex(s=>s.id===command.id),previous=roster.slots[index];
     if(!previous)return fail('missing');
     if(previous.revision!==command.expectedRevision)return fail('stale');
     if(command.type==='delete')roster={...roster,slots:roster.slots.filter(s=>s.id!==command.id)};
     else if (command.type === 'updateExpedition') {
      if (previous.needsSkillRespec || previous.revision === Number.MAX_SAFE_INTEGER) return fail('invalid');
      const updated = changeExpedition(previous.expedition, previous.shared, command.action, previous.expeditionOffers);
      if (!updated) return fail('invalid');
      slot = { ...previous, ...updated, revision: previous.revision + 1 };
      const adventure = projectAdventure(slot);
      if (adventure && previous.adventure) slot = withAdventure(slot, clampConsumableCaps(adventure), previous.adventure.status);
      const saved = slot;
      roster = { ...roster, slots: roster.slots.map((entry, i) => i === index ? saved : entry) };
     }
     else{
      if(previous.revision===Number.MAX_SAFE_INTEGER)return fail('invalid');
      let checkpoint:Checkpoint;
      const savedAdventure = projectAdventure(previous);
      let status = previous.adventure?.status ?? 'active';
      if (command.type === 'newAdventure') {
       if (savedAdventure || previous.needsSkillRespec) return fail('invalid');
       checkpoint = startAdventure(previous.shared);
      } else {
       if (!savedAdventure) return fail('invalid');
       if(command.type==='respecSkills'){
        if(!previous.needsSkillRespec||!isStartingAllocation(command.skills))return fail('invalid');
        checkpoint={...savedAdventure,character:{...savedAdventure.character,skills:command.skills}};
        const feature=checkpoint.mapFeatures;
        if(feature&&!feature.trapDetected&&!feature.trapSpent){
         checkpoint=discoverMapTrap({...checkpoint,mapFeatures:{...feature,checkedPairs:[]}});
        }
       }else if(previous.needsSkillRespec)return fail('invalid');
       else if(command.type==='restart'){
        checkpoint=restartCheckpoint(savedAdventure,dependencies.newAdventureRandom);
        status='active';
       }else{
        if(status==='defeated')return fail('invalid');
        if(command.type==='findMoreMonsters'||command.type==='findAndSpawnBoss'){
         if(command.type==='findAndSpawnBoss'&&!dependencies.allowEarlyBiome)return fail('invalid');
         if(command.type==='findMoreMonsters'&&command.early&&(!dependencies.allowEarlyBiome||savedAdventure.wave<2))return fail('invalid');
         checkpoint=command.type==='findAndSpawnBoss'
          ? findAndSpawnBoss(savedAdventure,dependencies.newWaveRandom)
          : findMoreMonsters(savedAdventure,dependencies.newWaveRandom,command.early);
         if(checkpoint===savedAdventure)return fail('invalid');
        }else if(command.type==='useItem'){
         const used=applyExplorationItem(savedAdventure,command.item);
         if(!used)return fail('invalid');
         checkpoint=discoverMapTrap(used);
        }else if(command.type==='stepOnTrap'||command.type==='openChest'){
         const outcome=resolveMapFeature(savedAdventure,command);
         if(!outcome)return fail('invalid');
         featureOutcome=outcome;
         checkpoint=outcome.checkpoint;
         status=outcome.status;
        }else if(command.type==='buyGear'||command.type==='sellGear'||command.type==='buyConsumable'||command.type==='sellConsumable'){
         const traded=applyShopTrade(savedAdventure,command);
         if(!traded)return fail('invalid');
         checkpoint=traded;
        }else if(command.type==='equip'){
         const {equipment, inventory} = savedAdventure;
         const swapped = swapGear(equipment, inventory, command.loadout);
         if (!swapped) return fail('invalid');
         checkpoint = discoverMapTrap(clampConsumableCaps({ ...savedAdventure, ...swapped }));
        }else if(command.type==='spendPoint'){
         const progression=spendPoint(savedAdventure.progression,command.rating);
         if(progression===savedAdventure.progression||!hasSupportedCombatPools(effectiveCharacter(savedAdventure.character,progression)))return fail('invalid');
         checkpoint=discoverMapTrap({...savedAdventure,progression});
        }else{
        const parsed=parseCheckpoint(JSON.stringify(command.checkpoint));
        if(!parsed||!validUpdate(savedAdventure,parsed,command.awards,command.status,command.settlements))return fail('invalid');
        checkpoint=command.settlements?.length ? discoverAfterCombat(savedAdventure,parsed,command.settlements) : parsed;
        status=command.status;
        }
       }
      }
      slot = withAdventure({ ...previous, revision: previous.revision + 1 }, checkpoint, status);
      slot.expedition = clampSavedExpedition(slot.expedition, slot.shared);
      if(command.type==='respecSkills')delete slot.needsSkillRespec;
      roster={...roster,slots:roster.slots.map((s,i)=>i===index?slot!:s)};
     }
    }
   }
   if(!writeRoster(storage,roster!,key))return fail('write-failed');
   return {kind:'saved',roster:structuredClone(roster!),slot:slot?structuredClone(slot):null,...(featureOutcome?{featureOutcome}: {})};
  });
 }};
}

function validUpdate(previous: Checkpoint, next: Checkpoint, awards: readonly VictoryAward[], status: 'active' | 'defeated', settlements?: readonly EncounterSettlement[]): boolean {
 const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
 if (previous.wave !== next.wave || previous.waveRules !== next.waveRules || previous.bossShortcutFromWave !== next.bossShortcutFromWave
   || !same(previous.character, next.character) || !same(previous.world, next.world)
   || !same(previous.initialWorld, next.initialWorld) || !same(previous.biomeRotation, next.biomeRotation)
   || !same(previous.equipment, next.equipment) || !same(previous.shops, next.shops)
   || !same(previous.mapFeatures, next.mapFeatures) || previous.initialChestOpened !== next.initialChestOpened
   || !canEnterBossRoom(previous, next.position) || isUnspentFloorTrapAt(previous,next.position)
   || previous.earlyBlackMarketWave !== next.earlyBlackMarketWave) return false;
 const count = previous.completedEncounterIds.length;
 if (!same(previous.completedEncounterIds, next.completedEncounterIds.slice(0, count))) return false;
 const defeated = next.completedEncounterIds.slice(count);
 if (!Array.isArray(awards) || awards.length !== defeated.length) return false;
 if (!validateSettlements(previous, next, defeated, status, settlements)) return false;

 let expected = previous;
 let xp = 0;
 for (const [i, id] of defeated.entries()) {
   const award = awards[i];
   if (award?.encounterId !== id) return false;
   if (id === 'boss') {
     const room = previous.world.bossRoom;
     if (!room || getBossRoomState(previous) !== 'open') return false;
     const threat = bossStats(room.bossId, previous.wave).xp;
     if (!isValidBossVictoryLoot(award.loot, previous.wave, threat, room.bossId)) return false;
     xp += threat;
   } else {
     const encounter = previous.world.encounters.find(entry => entry.id === id);
     if (!encounter || !isValidVictoryLoot(award.loot, previous.wave, monsterThreat(encounter), encounter.rarity)) return false;
     xp += monsterStats(encounter, previous.wave, previous.waveRules).xp;
   }
   expected = applyVictoryLoot(expected, award.loot);
 }
 return same(awardXp(previous.progression, xp), next.progression)
   && expected.gold === next.gold
   && same(Object.entries(expected.inventory).sort(), Object.entries(next.inventory).sort());
}
