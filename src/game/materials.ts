import type { RandomSource } from './dice';

const families = ['weapon', 'armor', 'kit', 'item'] as const;
export type MaterialFamily = (typeof families)[number];
export type MaterialId = `${MaterialFamily}:${number}`;
export type MaterialInventory = Partial<Record<MaterialId, number>>;

const labels: Record<MaterialFamily, string> = { weapon: 'Weapon', armor: 'Armor', kit: 'Kit', item: 'Item' };

export function isMaterialId(value: unknown): value is MaterialId {
  if (typeof value !== 'string') return false;
  const [family, tier, extra] = value.split(':');
  return (
    extra === undefined &&
    Object.hasOwn(labels, family) &&
    /^[1-9]\d*$/.test(tier) &&
    Number.isSafeInteger(Number(tier))
  );
}

export function materialLabel(id: MaterialId): string {
  const [family, tier] = id.split(':');
  return `${labels[family as MaterialFamily]} Material (Tier ${tier})`;
}

export function rollMaterial(rng: RandomSource, tier = 1): MaterialId {
  return `${families[Math.floor(rng() * families.length)]}:${tier}`;
}

export function parseMaterialInventory(value: unknown): MaterialInventory | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  const materials: MaterialInventory = {};
  for (const [id, count] of Object.entries(value)) {
    if (!isMaterialId(id) || typeof count !== 'number' || !Number.isSafeInteger(count) || count < 0)
      return null;
    if (count) materials[id] = count;
  }
  return materials;
}
