import { readConsumable, type ConsumableOffer } from './consumables';
import { baseGearTier, GEAR_SLOTS, readGear, readLegacyGear } from './gear';
import { SHOP_LABELS, type Shop, type ShopKind, type ShopOffer } from './shops';
import type { ClassId } from './combat-actions';
import { isWalkable } from './terrain';
import type { Position, WorldDefinition } from './types';

function parseStockedGear(
  offers: ShopOffer[],
  kind: ShopKind,
  tier: number,
  legacyClass?: ClassId,
): ShopOffer[] | null {
  const stock: ShopOffer[] = [];
  for (const [index, offer] of offers.entries()) {
    const gear = legacyClass ? readLegacyGear(offer?.item, legacyClass) : readGear(offer?.item);
    if (!gear || gear.tier !== tier || typeof offer.sold !== 'boolean') return null;
    if (
      kind === 'general' &&
      (gear.rarity !== 'common' ||
        gear.slot !== GEAR_SLOTS[Math.floor(index / 2)] ||
        gear.variant.includes('-') !== (index % 2 === 1))
    )
      return null;
    if (kind === 'black-market' && gear.rarity !== 'rare' && !(index === 2 && gear.rarity === 'epic'))
      return null;
    stock.push({ item: gear.id, sold: offer.sold });
  }
  return stock;
}

function allowedShopKind(
  kind: ShopKind | undefined,
  kinds: Set<ShopKind>,
  startsBiomeBlock: boolean,
  wave: number,
  earlyBlackMarketWave: number | null,
): kind is ShopKind {
  return !(
    typeof kind !== 'string' ||
    !Object.hasOwn(SHOP_LABELS, kind) ||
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
function validDiscount(kind: ShopKind, index: Shop['discountIndex'] | undefined) {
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
    const { kind, position, offers, discountIndex } = candidate as Partial<Shop>;
    if (!allowedShopKind(kind, kinds, startsBiomeBlock, wave, earlyBlackMarketWave)) return null;
    if (!validShopPosition(position, world, reserved)) return null;
    if (!Array.isArray(offers) || offers.length !== (kind === 'general' ? 4 : 3)) return null;
    if (!validDiscount(kind, discountIndex)) return null;
    const stock = parseStockedGear(offers, kind, tier, legacyClass);
    if (!stock) return null;
    const rawItems: unknown = withConsumables ? candidate.consumableOffers : [];
    const consumableOffers = parseStockedConsumables(rawItems, kind, tier);
    if (!consumableOffers) return null;
    const tile: Position = { x: position.x, y: position.y };
    reserved.push(tile);
    kinds.add(kind);
    shops.push({ kind, position: tile, offers: stock, consumableOffers, discountIndex: discountIndex! });
  }
  return wave === earlyBlackMarketWave && !kinds.has('black-market') ? null : shops;
}

function parseStockedConsumables(value: unknown, kind: ShopKind, tier: number): ConsumableOffer[] | null {
  if (!Array.isArray(value)) return null;
  if (value.length === 0) return []; // Carried forward from a gear-only map.
  if (value.length !== (kind === 'general' ? 4 : 2)) return null;
  const offers: ConsumableOffer[] = [];
  for (const [index, offer] of value.entries()) {
    const item = readConsumable(offer?.item);
    if (!item || item.tier !== tier) return null;
    const sold: unknown = offer.sold;
    if (typeof sold !== 'boolean') return null;
    if (kind === 'general') {
      const expected = index < 2 ? 'health-potion' : index === 2 ? 'resource-potion' : 'elixir';
      if (item.rarity !== 'common' || item.kind !== expected) return null;
    } else {
      if ((item.kind === 'elixir') !== (index === 1)) return null;
      if (kind === 'black-market' && item.rarity !== 'rare' && !(index === 1 && item.rarity === 'epic'))
        return null;
    }
    offers.push({ item: item.id, sold });
  }
  return offers;
}
