import type { ExpeditionOffers, ExpeditionProgress } from './expedition-save';
import type { PreviousRosterVersion } from './save-keys';
import type { Checkpoint } from './types';
import { starterConsumables } from './consumables';
import { starterGear } from './gear';
import { createProgression } from './progression';
import type { MaterialInventory } from './materials';
import type { CURRENT_ROSTER_VERSION } from './save-keys';
import type { CharacterData } from './character';

export const MAX_CHARACTERS = 10;
const kitTiers = [1, 2, 3, 4] as const;
export type KitTier = (typeof kitTiers)[number];
export function isKitTier(value: unknown): value is KitTier {
  return kitTiers.some((tier) => tier === value);
}

type SharedFields = Pick<
  Checkpoint,
  'character' | 'progression' | 'gold' | 'equipment' | 'inventory' | 'consumables'
>;
export type SharedCharacterState = SharedFields & {
  ownedKitTiers: KitTier[];
  equippedKitTier: KitTier;
  materials: MaterialInventory;
};
export type AdventureStatus = 'active' | 'defeated';
type AdventureSave = { status: AdventureStatus; checkpoint: Omit<Checkpoint, keyof SharedFields> };
export type CharacterId = ReturnType<typeof crypto.randomUUID>;
export type RosterSlot = {
  playtest?: true;
  id: CharacterId;
  revision: number;
  shared: SharedCharacterState;
  adventure: AdventureSave | null;
  expedition: ExpeditionProgress | null;
  expeditionOffers: ExpeditionOffers;
  needsSkillRespec?: true;
};
export type Vault = Pick<
  SharedCharacterState,
  'gold' | 'inventory' | 'consumables' | 'materials' | 'ownedKitTiers'
>;
export type RosterSave = { version: typeof CURRENT_ROSTER_VERSION; slots: RosterSlot[]; vault: Vault };
export type RosterObservation = {
  status: 'ready' | 'empty' | 'invalid' | 'unavailable';
  raw: string | null;
  source?: PreviousRosterVersion;
  roster: RosterSave | null;
};

export function createSharedCharacter(character: CharacterData): SharedCharacterState {
  return {
    character: structuredClone(character),
    progression: createProgression(),
    gold: '0',
    equipment: starterGear(character.classId),
    inventory: {},
    consumables: starterConsumables(),
    ownedKitTiers: [1],
    equippedKitTier: 1,
    materials: {},
  };
}

export function adventureFields(shared: SharedCharacterState): SharedFields {
  const { character, progression, gold, equipment, inventory, consumables } = shared;
  return { character, progression, gold, equipment, inventory, consumables };
}

export function projectAdventure(slot: RosterSlot): Checkpoint | null {
  return slot.adventure ? { ...slot.adventure.checkpoint, ...adventureFields(slot.shared) } : null;
}

export function withAdventure(slot: RosterSlot, checkpoint: Checkpoint, status: AdventureStatus): RosterSlot {
  const { character, progression, gold, equipment, inventory, consumables, ...local } = checkpoint;
  return {
    ...slot,
    shared: { ...slot.shared, character, progression, gold, equipment, inventory, consumables },
    adventure: { status, checkpoint: local },
  };
}
