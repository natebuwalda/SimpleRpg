import { deriveStats, type Character } from './character';
import { getCombatPools, offenseFor } from './combat-actions';
import { MAX_COMBAT_POOL } from './dice';

export type EquipmentSlot = 'weapon' | 'armor';
export type EquipmentTier = 1 | 2 | 3;
type EquipmentBonuses = Partial<{ attack: number; defense: number; initiative: number }>;

export const EQUIPMENT_UNLOCK_WAVE = { 1: 1, 2: 4, 3: 8 } as const;
export const EQUIPMENT_CATALOG = {
  't1-weapon-1': { label: 'Tier 1 Weapon 1', slot: 'weapon', tier: 1, bonuses: { attack: 1 } },
  't1-weapon-2': { label: 'Tier 1 Weapon 2', slot: 'weapon', tier: 1, bonuses: { defense: 1 } },
  't1-armor-1': { label: 'Tier 1 Armor 1', slot: 'armor', tier: 1, bonuses: { initiative: 1 } },
  't1-armor-2': { label: 'Tier 1 Armor 2', slot: 'armor', tier: 1, bonuses: { defense: 1 } },
  't2-weapon-1': { label: 'Tier 2 Weapon 1', slot: 'weapon', tier: 2, bonuses: { initiative: 2 } },
  't2-weapon-2': { label: 'Tier 2 Weapon 2', slot: 'weapon', tier: 2, bonuses: { attack: 1, initiative: 1 } },
  't2-armor-1': { label: 'Tier 2 Armor 1', slot: 'armor', tier: 2, bonuses: { defense: 2 } },
  't2-armor-2': { label: 'Tier 2 Armor 2', slot: 'armor', tier: 2, bonuses: { defense: 1, initiative: 1 } },
  't3-weapon-1': { label: 'Tier 3 Weapon 1', slot: 'weapon', tier: 3, bonuses: { attack: 2 } },
  't3-weapon-2': { label: 'Tier 3 Weapon 2', slot: 'weapon', tier: 3, bonuses: { defense: 2 } },
  't3-armor-1': { label: 'Tier 3 Armor 1', slot: 'armor', tier: 3, bonuses: { initiative: 2, defense: 1 } },
  't3-armor-2': { label: 'Tier 3 Armor 2', slot: 'armor', tier: 3, bonuses: { defense: 3 } },
} as const satisfies Record<string, { label: string; slot: EquipmentSlot; tier: EquipmentTier; bonuses: EquipmentBonuses }>;

export type EquipmentItemId = keyof typeof EQUIPMENT_CATALOG;
export type Loadout = Record<EquipmentSlot, EquipmentItemId | null>;
export type EquipmentState = Loadout & { unlockedTier: EquipmentTier };

export function tierForWave(wave: number): EquipmentTier {
  if (wave >= EQUIPMENT_UNLOCK_WAVE[3]) return 3;
  return wave >= EQUIPMENT_UNLOCK_WAVE[2] ? 2 : 1;
}

export function createEquipment(wave = 1): EquipmentState {
  return { unlockedTier: tierForWave(wave), weapon: null, armor: null };
}

function isEquippable(id: unknown, slot: EquipmentSlot, tier: EquipmentTier): id is EquipmentItemId | null {
  if (id === null) return true;
  if (typeof id !== 'string' || !Object.hasOwn(EQUIPMENT_CATALOG, id)) return false;
  const item = EQUIPMENT_CATALOG[id as EquipmentItemId];
  return item.slot === slot && item.tier <= tier;
}

export function parseEquipment(value: unknown, wave: number): EquipmentState | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  const { unlockedTier, weapon, armor } = value as Partial<EquipmentState>;
  if (unlockedTier !== 1 && unlockedTier !== 2 && unlockedTier !== 3) return null;
  if (unlockedTier < tierForWave(wave) || !isEquippable(weapon, 'weapon', unlockedTier)
    || !isEquippable(armor, 'armor', unlockedTier)) return null;
  return { unlockedTier, weapon, armor };
}

export function getEquippedCombatStats(character: Character, { weapon, armor }: Loadout) {
  const weaponBonuses: EquipmentBonuses = weapon ? EQUIPMENT_CATALOG[weapon].bonuses : {};
  const armorBonuses: EquipmentBonuses = armor ? EQUIPMENT_CATALOG[armor].bonuses : {};
  const bonus = (stat: keyof EquipmentBonuses) => (weaponBonuses[stat] ?? 0) + (armorBonuses[stat] ?? 0);
  const { attack, defense } = getCombatPools(character, offenseFor(character.classId));
  const rawInitiative = deriveStats(character).initiative + bonus('initiative');
  return {
    attack: Math.min(attack + bonus('attack'), MAX_COMBAT_POOL),
    defense: Math.min(defense + bonus('defense'), MAX_COMBAT_POOL),
    initiativeDice: Math.min(rawInitiative, MAX_COMBAT_POOL),
    rawInitiative,
  };
}
