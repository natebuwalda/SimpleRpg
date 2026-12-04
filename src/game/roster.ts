import type { PreviousRosterVersion } from './save-keys';
import type {Checkpoint} from './types';
export const MAX_CHARACTERS=10;
export type RosterSlot={id:string;revision:number;status:'active'|'defeated';checkpoint:Checkpoint;needsSkillRespec?:true};
export type RosterSave={version:26;slots:RosterSlot[]};
export type RosterObservation={status:'ready'|'empty'|'invalid'|'unavailable';raw:string|null;source?:PreviousRosterVersion;roster:RosterSave|null};
