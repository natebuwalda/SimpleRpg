import { readConsumable } from './consumables';
import { baseGearTier, GEAR_SLOTS, readGear, readLegacyGear } from './gear';
import { isShopKind, type Shop, type ShopKind } from './shops';
import type { ClassId } from './combat-actions';
import { isWalkable } from './terrain';
import type { Position, WorldDefinition } from './types';

type Gear = NonNullable<ReturnType<typeof readGear>>;
type Consumable = NonNullable<ReturnType<typeof readConsumable>>;

interface StockPolicy {
  gearCount: number;
  consumableCount: number;
  gear: (item: Gear, index: number) => boolean;
  consumable: (item: Consumable, index: number) => boolean;
}

const generalSupplies = ['health-potion', 'health-potion', 'resource-potion', 'elixir'] as const;
const potionThenElixir = (item: Consumable, index: number) => (item.kind === 'elixir') === (index === 1);
const stockPolicies: Record<ShopKind, StockPolicy> = {
  general: {
    gearCount: GEAR_SLOTS.length * 2,
    consumableCount: generalSupplies.length,
    gear: (gear, index) =>
      gear.rarity === 'common' &&
      gear.slot === GEAR_SLOTS[Math.floor(index / 2)] &&
      gear.variant.includes('-') === (index % 2 === 1),
    consumable: (item, index) => item.rarity === 'common' && item.kind === generalSupplies[index],
  },
  traveling: {
    gearCount: 3,
    consumableCount: 2,
    gear: () => true,
    consumable: potionThenElixir,
  },
  'black-market': {
    gearCount: 3,
    consumableCount: 2,
    gear: (item, index) => item.rarity === 'rare' || (index === 2 && item.rarity === 'epic'),
    consumable: (item, index) =>
      potionThenElixir(item, index) && (item.rarity === 'rare' || (index === 1 && item.rarity === 'epic')),
  },
};

function parseOffers<T extends { id: string; tier: number }>(
  raw: unknown,
  count: number,
  tier: number,
  read: (id: unknown) => T | null,
  allowed: (item: T, index: number) => boolean,
): { item: T['id']; sold: boolean }[] | null {
  if (!Array.isArray(raw) || raw.length !== count) return null;
  const stock: { item: T['id']; sold: boolean }[] = [];
  for (const [index, offer] of raw.entries()) {
    const item = read(offer?.item);
    const sold: unknown = offer?.sold;
    if (!item || item.tier !== tier || typeof sold !== 'boolean' || !allowed(item, index)) return null;
    stock.push({ item: item.id, sold });
  }
  return stock;
}

function parseStock(
  candidate: Partial<Shop>,
  kind: ShopKind,
  tier: number,
  withConsumables: boolean,
  legacyClass?: ClassId,
) {
  const policy = stockPolicies[kind];
  const gearReader = legacyClass ? (id: unknown) => readLegacyGear(id, legacyClass) : readGear;
  const offers = parseOffers(candidate.offers, policy.gearCount, tier, gearReader, policy.gear);
  if (!offers) return null;
  // Older gear-only maps can still have an empty consumables list after migration.
  const items = withConsumables ? candidate.consumableOffers : [];
  if (Array.isArray(items) && items.length === 0) return { offers, consumableOffers: [] };
  const consumableOffers = parseOffers(
    items,
    policy.consumableCount,
    tier,
    readConsumable,
    policy.consumable,
  );
  return consumableOffers && { offers, consumableOffers };
}

function allowedShopKind(
  kind: ShopKind | undefined,
  kinds: Set<ShopKind>,
  startsBiomeBlock: boolean,
  wave: number,
  earlyBlackMarketWave: number | null,
): kind is ShopKind {
  return !(
    !isShopKind(kind) ||
    kinds.has(kind) ||
    (kind === 'general' && !startsBiomeBlock) ||
    (kind === 'black-market' && wave <= 5 && earlyBlackMarketWave !== wave)
  );
}

function validShopPosition(
  position: Position | undefined,
  world: WorldDefinition,
  reserved: Position[],
): position is Position {
  return !(
    !position ||
    typeof position !== 'object' ||
    !isWalkable(world, position) ||
    reserved.some((tile) => tile.x === position.x && tile.y === position.y)
  );
}
function validDiscount(
  kind: ShopKind,
  index: Shop['discountIndex'] | undefined,
): index is Shop['discountIndex'] {
  return kind === 'traveling' ? index === 0 || index === 1 || index === 2 : index === null;
}
export function parseShops(
  value: unknown,
  world: WorldDefinition,
  wave: number,
  startsBiomeBlock: boolean,
  earlyBlackMarketWave: number | null,
  withConsumables = false,
  legacyClass?: ClassId,
): Shop[] | null {
  if (!Array.isArray(value) || value.length > 3 || (wave === 1 && value.length)) return null;
  const shops: Shop[] = [];
  const reserved = [world.spawn, ...world.encounters.map((encounter) => encounter.position)];
  const kinds = new Set<ShopKind>();
  const tier = baseGearTier(wave);
  for (const candidate of value) {
    if (!candidate || typeof candidate !== 'object') return null;
    const { kind, position, discountIndex } = candidate as Partial<Shop>;
    if (!allowedShopKind(kind, kinds, startsBiomeBlock, wave, earlyBlackMarketWave)) return null;
    if (!validShopPosition(position, world, reserved)) return null;
    if (!validDiscount(kind, discountIndex)) return null;
    const stock = parseStock(candidate, kind, tier, withConsumables, legacyClass);
    if (!stock) return null;
    const tile: Position = { x: position.x, y: position.y };
    reserved.push(tile);
    kinds.add(kind);
    shops.push({ kind, position: tile, ...stock, discountIndex });
  }
  return wave === earlyBlackMarketWave && !kinds.has('black-market') ? null : shops;
}
