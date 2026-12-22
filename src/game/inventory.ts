export function parseInventory<Id extends string>(
  value: unknown,
  parseId: (key: string) => Id | null,
  zeroCount: 'reject' | 'omit' = 'reject',
): Partial<Record<Id, number>> | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  const inventory: Partial<Record<Id, number>> = {};
  for (const [key, count] of Object.entries(value)) {
    const id = parseId(key);
    if (id === null || typeof count !== 'number' || !Number.isSafeInteger(count) || count < 0) return null;
    if (count === 0 && zeroCount === 'reject') return null;
    if (count > 0) inventory[id] = count;
  }
  return inventory;
}
