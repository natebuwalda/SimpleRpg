import { Progression } from './progression';
import {
  AFFIX_COUNT,
  GEAR_AFFIXES,
  isGearAffix,
  type GearActionTiers,
  type GearAffix,
  type GearRarity,
} from './affixes';
import type { CharacterData, CharacterRatings } from './character';
import type { ClassId } from './combat-actions';
import type { Checkpoint } from './types';
import { MAX_WAVE } from './waves';

export const GEAR_SLOTS = ['weapon', 'armor'] as const;
export const GEAR_VARIANTS = [
  'prowess',
  'cunning',
  'resistance',
  'prowess-cunning',
  'prowess-resistance',
  'cunning-resistance',
] as const;
export type GearSlot = (typeof GEAR_SLOTS)[number];
export type GearVariant = (typeof GEAR_VARIANTS)[number];
export const WEAPON_TYPES = ['melee', 'magic', 'ranged'] as const;
export type WeaponType = (typeof WEAPON_TYPES)[number];
type BaseGearId = `armor:${GearVariant}:${number}` | `weapon:${WeaponType}:${GearVariant}:${number}`;
export type GearId =
  BaseGearId | `${BaseGearId}:rare:${GearAffix}` | `${BaseGearId}:epic:${GearAffix},${GearAffix}`;
export type GearLoadout = Record<GearSlot, GearId | null>;
export type GearInventory = Partial<Record<GearId, number>>;
export const baseGearTier = (wave: number) => Math.ceil(wave / 4);
export const MAX_GEAR_TIER = baseGearTier(MAX_WAVE) + 2;

const starterVariants = {
  warrior: 'prowess-resistance',
  wizard: 'prowess-resistance',
  rogue: 'prowess-cunning',
  cleric: 'cunning-resistance',
} as const satisfies Record<ClassId, GearVariant>;

export function starterGear(classId: ClassId): GearLoadout {
  const variant = starterVariants[classId];
  return { weapon: `weapon:${starterWeaponType(classId)}:${variant}:1`, armor: `armor:${variant}:1` };
}

function starterWeaponType(classId: ClassId): WeaponType {
  return classId === 'wizard' ? 'magic' : 'melee';
}

type GearItem = {
  id: GearId;
  variant: GearVariant;
  tier: number;
  rarity: GearRarity;
  affixes: GearAffix[];
} & ({ slot: 'weapon'; weaponType: WeaponType } | { slot: 'armor'; weaponType?: never });

function parseAffixes(rawAffixes: string | undefined, rarity: GearRarity): GearAffix[] | null {
  const affixes = rawAffixes?.split(',') ?? [];
  if (
    affixes.length !== AFFIX_COUNT[rarity] ||
    !affixes.every(isGearAffix) ||
    affixes.some(
      (affix, index) => index > 0 && GEAR_AFFIXES.indexOf(affixes[index - 1]) >= GEAR_AFFIXES.indexOf(affix),
    )
  )
    return null;
  return affixes;
}

export function readGear(id: unknown): GearItem | null {
  if (typeof id !== 'string') return null;
  const [slot, ...parts] = id.split(':');
  const weaponType = slot === 'weapon' ? (parts.shift() as WeaponType) : undefined;
  if (slot === 'weapon' && !WEAPON_TYPES.includes(weaponType!)) return null;
  const [variant, rawTier, suffix, rawAffixes, extra] = parts;
  if (
    extra !== undefined ||
    !GEAR_SLOTS.includes(slot as GearSlot) ||
    !GEAR_VARIANTS.includes(variant as GearVariant) ||
    !rawTier ||
    !/^[1-9][0-9]*$/.test(rawTier)
  )
    return null;
  const tier = Number(rawTier);
  if (tier > MAX_GEAR_TIER) return null;
  if (suffix !== undefined && suffix !== 'rare' && suffix !== 'epic') return null;
  const rarity: GearRarity = suffix ?? 'common';
  const affixes = parseAffixes(rawAffixes, rarity);
  if (!affixes) return null;
  const data = { id: id as GearId, variant: variant as GearVariant, tier, rarity, affixes };
  return slot === 'weapon' ? { ...data, slot, weaponType: weaponType! } : { ...data, slot: 'armor' };
}

export function readLegacyGear(id: unknown, classId: ClassId): GearItem | null {
  return readGear(
    typeof id === 'string' && id.startsWith('weapon:')
      ? `weapon:${starterWeaponType(classId)}:${id.slice(7)}`
      : id,
  );
}

function fitsSlot(slot: GearSlot, id: unknown, item: GearItem | null): boolean {
  return id === null || item?.slot === slot;
}

export function parseGearLoadout(
  value: unknown,
  allowAffixes = true,
  legacyClass?: ClassId,
): GearLoadout | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  const input = value as Record<GearSlot, unknown>;
  const weapon = legacyClass ? readLegacyGear(input.weapon, legacyClass) : readGear(input.weapon);
  const armor = readGear(input.armor);
  if (!fitsSlot('weapon', input.weapon, weapon) || !fitsSlot('armor', input.armor, armor)) return null;
  if (!allowAffixes && (weapon?.affixes.length || armor?.affixes.length)) return null;
  return { weapon: weapon?.id ?? null, armor: armor?.id ?? null };
}

export function parseGearInventory(
  value: unknown,
  allowAffixes = true,
  legacyClass?: ClassId,
): GearInventory | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  const inventory: GearInventory = {};
  for (const [id, count] of Object.entries(value)) {
    const item = legacyClass ? readLegacyGear(id, legacyClass) : readGear(id);
    if (
      !item ||
      (!allowAffixes && item.rarity !== 'common') ||
      typeof count !== 'number' ||
      !Number.isSafeInteger(count) ||
      count <= 0
    )
      return null;
    inventory[item.id] = count;
  }
  return inventory;
}

export function gearBonuses({ variant, tier }: NonNullable<ReturnType<typeof readGear>>) {
  const keys = variant.split('-') as (keyof CharacterRatings['attributes'])[];
  return keys.map((key) => ({ key, amount: keys.length === 1 ? 2 * tier : tier }));
}

export class Equipment {
  constructor(private readonly loadout: Readonly<GearLoadout>) {}
  get offense(): WeaponType {
    return readGear(this.loadout.weapon)?.weaponType ?? 'melee';
  }

  get actionTiers(): GearActionTiers {
    const tiers: GearActionTiers = {};
    for (const slot of GEAR_SLOTS) {
      const item = readGear(this.loadout[slot]);
      if (item) for (const affix of item.affixes) tiers[affix] = Math.max(tiers[affix] ?? 0, item.tier);
    }
    return tiers;
  }

  applyTo(character: CharacterData): CharacterData {
    const attributes = { ...character.attributes };
    for (const slot of GEAR_SLOTS) {
      const item = readGear(this.loadout[slot]);
      if (item) for (const { key, amount } of gearBonuses(item)) attributes[key] += amount;
    }
    return { ...character, attributes };
  }

  swap(inventory: Readonly<GearInventory>, proposal: GearLoadout) {
    const equipment = parseGearLoadout(proposal);
    if (!equipment) return null;
    const changed = GEAR_SLOTS.filter((slot) => this.loadout[slot] !== equipment[slot]);
    if (changed.length === 0) return null;
    const bag = { ...inventory };
    for (const slot of changed) {
      const incoming = equipment[slot];
      if (incoming) {
        const count = bag[incoming] ?? 0;
        if (count <= 0) return null;
        if (count === 1) delete bag[incoming];
        else bag[incoming] = count - 1;
      }
      const outgoing = this.loadout[slot];
      if (outgoing) {
        const count = (bag[outgoing] ?? 0) + 1;
        if (!Number.isSafeInteger(count)) return null;
        bag[outgoing] = count;
      }
    }
    return { equipment, inventory: bag };
  }
}

export function equippedCharacter(
  checkpoint: Pick<Checkpoint, 'character' | 'progression' | 'equipment'>,
): CharacterData {
  return new Equipment(checkpoint.equipment).applyTo(
    new Progression(checkpoint.progression).applyTo(checkpoint.character),
  );
}
