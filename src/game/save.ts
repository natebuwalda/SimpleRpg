import type {Checkpoint} from './types';
import {decodeRecord,parsePlacedProgress,parseInitialWorld} from './save-validation';
import {deriveStats,isValidCharacter} from './character';
import { parseEquipment } from './equipment';
import {getSaveKeys} from './save-keys';
import {MAX_CHARACTERS,type RosterSave,type RosterObservation} from './roster';
import {effectiveCharacter,hasSupportedCombatPools,parseProgression} from './progression';
import { isWave, isValidWaveRoster } from './waves';
export const ROSTER_KEY=getSaveKeys(import.meta.env.BASE_URL).current;
export function parseCheckpoint(raw: string | null): Checkpoint | null {
  const v = decodeRecord(raw);
  if (!v || v.version !== 15 || !isValidCharacter(v.character)) return null;
  const {name,classId,attributes:a,skills:s}=v.character;
  const character={name,classId,attributes:{prowess:a.prowess,cunning:a.cunning,resistance:a.resistance},skills:{combat:s.combat,subterfuge:s.subterfuge,lore:s.lore}};
  const progression = parseProgression(v.progression);
  const { wave, waveRules } = v;
  if (!progression || !isWave(wave) || waveRules !== 'bestiary') return null;
  const equipment = parseEquipment(v.equipment, wave);
  if (!equipment) return null;
  const hero = effectiveCharacter(character, progression);
  if (!hasSupportedCombatPools(hero)) return null;
  const { maxHp, resourceCapacity } = deriveStats(hero);
  const currentResources = v.currentResources;
  let resources: Pick<Checkpoint, 'currentResources'> = {};
  if (classId === 'cleric' || classId === 'rogue') {
    if (typeof currentResources !== 'number' || !Number.isSafeInteger(currentResources) || currentResources < 0 || currentResources > resourceCapacity) return null;
    resources = { currentResources };
  } else if (currentResources !== undefined) return null;
  const progress = parsePlacedProgress(v, maxHp);
  if (!progress || !isValidWaveRoster(progress.world.encounters.map(encounter => encounter.species), wave, waveRules)) return null;
  const initialWorld = parseInitialWorld(v.initialWorld);
  return initialWorld ? {
    ...progress, version: 15, equipment, character, progression, initialWorld, wave, waveRules,
    ...resources,
  } : null;
}

export function parseRoster(raw:string|null):RosterSave|null{
  const value=decodeRecord(raw);
  if(!value||value.version!==16||!Array.isArray(value.slots)||value.slots.length>MAX_CHARACTERS)return null;
  const ids=new Set<string>(),slots:RosterSave['slots']=[];
  for(const item of value.slots){
    if(!item||typeof item!=='object'||typeof item.id!=='string'||! /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(item.id)||ids.has(item.id)
      ||!Number.isSafeInteger(item.revision)||item.revision<1||!['active','defeated'].includes(item.status))return null;
    const checkpoint=parseCheckpoint(JSON.stringify(item.checkpoint));if(!checkpoint)return null;
    ids.add(item.id);slots.push({id:item.id,revision:item.revision,status:item.status,checkpoint});
  }
  return {version: 16,slots};
}
export function loadRoster(storage:Pick<Storage,'getItem'>,key=ROSTER_KEY):RosterObservation{
  try {
    const raw = storage.getItem(key);
    if (raw !== null) {
      const roster = parseRoster(raw);
      return { status: roster ? 'ready' : 'invalid', raw, roster };
    }
    return { status: 'empty', raw, roster: { version: 16, slots: [] } };
  }catch{return {status:'unavailable',raw:null,roster:null};}
}
export function writeRoster(storage:Pick<Storage,'setItem'>,save:RosterSave,key=ROSTER_KEY):boolean{
  try{const canonical=parseRoster(JSON.stringify(save));if(!canonical)return false;storage.setItem(key,JSON.stringify(canonical));return true;}catch{return false;}
}
