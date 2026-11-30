import type { ClassId } from './combat-actions';
import { readGear, starterGear, type GearLoadout, type GearSlot } from './gear';

export function migrateEquipment(value: unknown, wave: number, classId: ClassId): GearLoadout | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  const { unlockedTier, weapon, armor } = value as Record<string, unknown>;
  if (unlockedTier !== 1 && unlockedTier !== 2 && unlockedTier !== 3) return null;
  if (unlockedTier < (wave >= 8 ? 3 : wave >= 4 ? 2 : 1)) return null;
  const tierLimit = unlockedTier;
  const starters = starterGear(classId);
  function convert(id: unknown, slot: GearSlot) {
    if (id === null) return starters[slot];
    if (typeof id !== 'string') return undefined;
    const match = /^t([123])-(weapon|armor)-[12]$/.exec(id);
    if (!match || match[0] !== id || match[2] !== slot || Number(match[1]) > tierLimit) return undefined;
    const variant = readGear(starters[slot])!.variant;
    return `${slot}:${variant}:${Number(match[1])}` as const;
  }
  const nextWeapon = convert(weapon, 'weapon');
  const nextArmor = convert(armor, 'armor');
  return nextWeapon && nextArmor ? { weapon: nextWeapon, armor: nextArmor } : null;
}
