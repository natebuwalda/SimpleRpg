import type {Checkpoint} from './types';
export const MAX_CHARACTERS=10;
export type RosterSlot={id:string;revision:number;status:'active'|'defeated';checkpoint:Checkpoint};
export type RosterSave={version:15;slots:RosterSlot[]};
export type LegacyRosterVersion = 6 | 7 | 8 | 9 | 10 | 11 | 12 | 13 | 14;
export type RosterObservation={status:'ready'|'empty'|'invalid'|'unavailable';raw:string|null;roster:RosterSave|null;legacy?:LegacyRosterVersion};
