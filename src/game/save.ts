import { parseBiomeRotation } from './biome-rotation';
import type {Checkpoint} from './types';
import {decodeRecord,parsePlacedProgress,parseInitialWorld} from './save-validation';
import {deriveStats,isValidCharacter} from './character';
import { parseEquipment } from './equipment';
import {CURRENT_ROSTER_VERSION, getSaveKeys, previousSaveKeys, type PreviousRosterVersion} from './save-keys';
import {MAX_CHARACTERS,type RosterSave,type RosterObservation} from './roster';
import {effectiveCharacter,hasSupportedCombatPools,parseProgression} from './progression';
import { isWave, isValidWaveRoster } from './waves';
export const ROSTER_KEY=getSaveKeys(import.meta.env.BASE_URL).current;
export function parseCheckpoint(raw: string | null): Checkpoint | null {
  return parseVersionedCheckpoint(raw, false);
}

function parseVersionedCheckpoint(raw: string | null, previous: boolean): Checkpoint | null {
  const v = decodeRecord(raw);
  if (!v || v.version !== (previous ? 15 : 16) || !isValidCharacter(v.character)) return null;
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
  const biomeRotation = parseBiomeRotation(previous ? null : v.biomeRotation, wave, progress.world.tileset);
  return initialWorld && biomeRotation !== undefined ? {
    ...progress, version: 16, equipment, character, progression, initialWorld, wave, waveRules, biomeRotation,
    ...resources,
  } : null;
}

export function parseRoster(raw:string|null):RosterSave|null{
  return parseVersionedRoster(raw, CURRENT_ROSTER_VERSION);
}

function parseVersionedRoster(raw: string | null, version: typeof CURRENT_ROSTER_VERSION | PreviousRosterVersion): RosterSave | null {
  const value=decodeRecord(raw);
  if(!value||value.version!==version||!Array.isArray(value.slots)||value.slots.length>MAX_CHARACTERS)return null;
  const ids=new Set<string>(),slots:RosterSave['slots']=[];
  for(const item of value.slots){
    if(!item||typeof item!=='object'||typeof item.id!=='string'||! /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(item.id)||ids.has(item.id)
      ||!Number.isSafeInteger(item.revision)||item.revision<1||!['active','defeated'].includes(item.status))return null;
    const checkpoint=parseVersionedCheckpoint(JSON.stringify(item.checkpoint), version === 16);if(!checkpoint)return null;
    ids.add(item.id);slots.push({id:item.id,revision:item.revision,status:item.status,checkpoint});
  }
  return {version: CURRENT_ROSTER_VERSION,slots};
}
export function loadRoster(storage:Pick<Storage,'getItem'>,key=ROSTER_KEY):RosterObservation{
  try {
    const raw = storage.getItem(key);
    if (raw !== null) {
      const roster = parseRoster(raw);
      return { status: roster ? 'ready' : 'invalid', raw, roster };
    }
    for (const { key: previousKey, version } of previousSaveKeys(key)) {
      const previous = storage.getItem(previousKey);
      if (previous !== null) {
        const roster = parseVersionedRoster(previous, version);
        return { status: roster ? 'ready' : 'invalid', raw: previous, source: version, roster };
      }
    }
    return { status: 'empty', raw, roster: { version: CURRENT_ROSTER_VERSION, slots: [] } };
  }catch{return {status:'unavailable',raw:null,roster:null};}
}
export function writeRoster(storage:Pick<Storage,'setItem'>,save:RosterSave,key=ROSTER_KEY):boolean{
  try{const canonical=parseRoster(JSON.stringify(save));if(!canonical)return false;storage.setItem(key,JSON.stringify(canonical));return true;}catch{return false;}
}
