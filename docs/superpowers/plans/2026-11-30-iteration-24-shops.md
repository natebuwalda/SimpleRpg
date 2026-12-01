# Iteration 24 Shops Implementation Plan

> **For agentic workers:** Use superpowers:executing-plans for native implementation and track progress with the checkboxes.

**Goal** — Put three discoverable shops on the overworld and let players trade gear for gold in a dedicated phone-friendly screen.

**Architecture** — Generate shop locations using terrain features, then persist their placement, stock, and the early Black Market schedule in the adventure checkpoint. Validate buys and sells through the existing locked roster store and use the same gear parser and affix descriptions as equipment and loot.

**Tech stack** — TypeScript, Phaser, Vite, Vitest, and Playwright.

**Spec** — [Iteration 24 shops design](../specs/2026-11-30-iteration-24-shops-design.md)

## Global constraints

- Wave 1 has three Slimes and no shops. The General Store appears in the starting room on the first map of each biome block, including the acceptance shortcut.
- The Traveling Salesperson appears near a trail intersection on an independent 20% roll from Wave 2. The Black Market appears at the end of a side path exactly once from Wave 2 through Wave 5 and on independent 5% rolls after that. Different shop types can coexist.
- Stock is one copy per offer and all pieces use the wave's base tier. The General Store has four Common pieces, one single-Attribute option and one hybrid in each slot. The Traveling Salesperson has three pieces rolled using wave rarity odds and one discounted offer. The Black Market has three affixed pieces, with a 25% Epic chance on the third.
- Per-tier sell prices are 2, 4, and 6 gold for Common, Rare, and Epic. Regular buys are 6, 12, and 18. Round the 25% discount down and enforce a minimum of sell price plus 1.
- Only bag items can be sold. Sold copies disappear. Purchases go into the bag. Reload preserves the map and stock. Consumables are for the following iteration.

## Review focus

- The guaranteed Black Market still appears on the smallest valid map when the normal side-path pass yields no viable end. Shop footprints stay off the spawn and monster tiles.
- General Store placement tracks actual biome blocks. A Forest block after a full rotation or an early acceptance switch gets the same behavior.
- Discounted prices stay above resale at every valid tier and rarity. Buy and sell validate authoritative prices and counts, including concurrent clicks, stale tabs, failed writes, and balances beyond safe integer precision.
- Older saved terrain and stock stay stable during read, failed migration, and retry. The early Black Market schedule is chosen once and survives reload.
- The full-width item preview, prices, confirmation controls, and Back remain reachable in phone portrait and landscape with keyboard and touch.

## Task 1 — Define stock, gold pricing, and the appearance schedule

**Files** — Add `src/game/shops.ts` and `tests/shops.test.ts`. Extract affix selection for reuse in `src/game/loot.ts` or `src/game/affixes.ts`. Extend `tests/loot.test.ts` if needed to pin the unchanged victory draw sequence.

**Interfaces** — Define `ShopKind = 'general' | 'traveling' | 'black-market'`, `ShopOffer = { item: GearId; sold: boolean }`, and `Shop = { kind: ShopKind; position: Position; offers: ShopOffer[]; discountIndex: number | null }`. Offer index identifies stock within a saved shop. Export `sellPrice(item: GearId): number`, `buyPrice(shop: Shop, offerIndex: number): number`, `stockShop(kind: ShopKind, position: Position, wave: number, rng: RandomSource): Shop`, and `shopsForWave(wave: number, startsBiomeBlock: boolean, earlyBlackMarketWave: number | null, rng: RandomSource): ShopKind[]`. Choose the scheduled wave uniformly with `chooseEarlyBlackMarketWave(afterWave: number, rng: RandomSource): number | null`.

- [ ] Test Wave 1, regular and early biome changes, 0.20 and 0.05 roll boundaries, coexisting shops, and exactly one eligible Black Market in Waves 2–5. Test selection from the remaining early-wave window for a migrated run.
- [ ] Test stock size, slot/variant coverage for the General Store, wave rarity odds for the Traveling Salesperson, and the Black Market's exclusive third-slot Epic chance. Assert exactly one discounted offer for a Traveling Salesperson and that all stock is at the base tier.
- [ ] Test normal and discounted prices at Tier 1 and at the highest valid tier, all rarities, and every possible discount slot. Assert that buy price exceeds sell price for every item offered across shops. Keep victory drop tests green after extracting shared item generation.
- [ ] Run `npx vitest run tests/shops.test.ts tests/loot.test.ts` and confirm the new expectations fail. Implement the pure stock, pricing, and appearance rules. Rerun the focused tests and `npm run typecheck`, then commit.

## Task 2 — Place merchants using generated map features

**Files** — Update `src/game/forest.ts`, `src/game/side-paths.ts`, `src/game/trail-layouts.ts`, and `src/game/world.ts`. Add `src/game/shop-placement.ts` and `tests/shop-placement.test.ts`. Extend terrain and side-path fixtures to cover all three trail families.

**Interfaces** — Expose terrain-generation metadata for the spawn clearing, trail junction candidates, and side-path terminal coordinates. For a side path with a room, record the room center as the terminal. Pass shop types into the placement step before monster placement and retain the current terrain-only callers. Export `canReachShop(position: Position, shop: Pick<Shop, 'position'>): boolean` using Manhattan distance of at most one.

- [ ] Test that the General Store is inside the actual starting clearing, the Traveling Salesperson is on or adjacent to a trail junction, and the Black Market is at a spur terminal. Test a terminal room and a branch without a room. Reject diagonal interaction.
- [ ] Test the guaranteed Black Market against a no-spur terrain candidate. Carve a short, single-entry branch inside the border when necessary. Keep the base layout checks and validate complete reachability after placement. If a candidate cannot satisfy the scheduled shops, retry the terrain candidate. Exercise the deterministic fallback at the minimum rectangle size.
- [ ] Generate seeded maps across all biomes and trail families. Assert shops, spawn, and three monsters occupy distinct walkable tiles, and merchant markers never block movement. Test the regular block boundary, wrapped biome rotation, acceptance shortcut, and the unmodified tutorial.
- [ ] Run `npx vitest run tests/shop-placement.test.ts tests/world.test.ts tests/side-paths.test.ts` and confirm red before adding metadata and placement. Rerun the focused tests and `npm run typecheck`, then commit.

## Task 3 — Save shops and perform locked trades

**Files** — Update `src/game/types.ts`, `src/game/world.ts`, `src/game/save.ts`, `src/game/save-keys.ts`, `src/game/roster.ts`, and `src/game/roster-store.ts`. Add `tests/shop-save.test.ts` and update the versioned fixtures.

**Interfaces** — Use roster v21, checkpoint v19, and existing world v4. Add `shops: Shop[]` and `earlyBlackMarketWave: number | null` to the checkpoint. A null schedule in an older run starting before Wave 5 is resolved by its first successful Find. Keep old maps and migrate with an empty current shop list. Add locked store commands `buyGear` with shop kind and offer index, and `sellGear` with shop kind and item ID. Both include character ID and expected revision. Derive prices, current position, and ownership from the durable checkpoint.

- [ ] Test buy success, insufficient funds, sold-out offers, a wrong shop, distance, replayed clicks, and simultaneous last-copy purchases. Test removing exactly one bag copy, rejection with only an equipped copy, and the absence of sold items in merchant stock.
- [ ] Test the same operations above Number.MAX_SAFE_INTEGER gold, with an injected failed write followed by a retry. Assert all gold, bag, stock, and revision changes happen together. Test that ordinary autosave cannot rewrite shop placements, availability, or the schedule.
- [ ] Test v20 migration on Waves 1, 4, 5, and later. Preserve exact worlds, equipment, bag, gold, Resources, and progress. Draw a schedule only on the next Find for a migrated run with remaining eligible waves. Verify corrupt-key precedence, older fallbacks, current stock validation, and exact preservation of source bytes.
- [ ] Test new adventure and Restart scheduling. Restart retains gold and gear, clears current shops, and returns to the original tutorial map. Find commits map, merchants, stock, and schedule together.
- [ ] Run `npx vitest run tests/shop-save.test.ts tests/roster-store.test.ts tests/loot-save.test.ts` and confirm red. Implement the new parser, migrations, and locked commands. Rerun `npm run typecheck` and `npm test`, then commit.

## Task 4 — Add overworld markers and the shop screen

**Files** — Create `public/sprites/shops/{general,traveling,black-market}.png`, `src/view/shop.ts`, and `e2e/shops.spec.ts`. Update `src/view/GameScene.ts`, `src/view/ui.ts`, `src/view/equipment.ts`, `src/style.css`, `src/main.ts`, and `src/game/types.ts`. Reuse `src/view/gear-actions.ts` descriptions for preview text.

**Interfaces** — Open and close a dedicated shop view from exploration via a transient shop state backed by the same checkpoint. Pass the saved shop kind and offer or item ID to store commands. Gate trades on a clean, mutable active slot. The viewport freezes while the shop is open and restores the same player tile and camera on exit.

- [ ] Test marker rendering only within the visible map, control labeling by shop type, adjacency, distinct markers, and fallback rendering if a marker asset is missing. Produce transparent 16 × 16 pixel-art markers with an awning, a pack cart, and a hooded stall silhouette. Inspect actual-size markers on light and dark biome tiles.
- [ ] Test opening and leaving each shop, Buy/Sell navigation, full-width item details including affix costs and duration, exact prices, and sold-out states. Test a failed write, retry, reload, keyboard focus, and touch targets in portrait and landscape. Verify no walk or combat commands run while trading.
- [ ] Run the new Playwright scenarios against the prior UI and confirm red. Render the markers and dedicated shop screen, wire store results and focus, and rerun the focused browser tests.
- [ ] Label the release Iteration 24. Update `README.md` and `scripts/verify-deployment.mjs` to check v20 migration, one real buy and sale, persisted stock, and save isolation. Retain Iteration 23 verification for the unchanged production half of acceptance deployments.
- [ ] Run `npm run typecheck`, `npm test`, `npm run test:e2e`, `npm run build`, and `git diff --check`. Run local Pages smoke checks with Iteration 23 production and Iteration 24 acceptance, then Iteration 24 on both. Request an independent whole-branch review before acceptance deployment.
