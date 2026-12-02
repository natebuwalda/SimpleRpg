# Iteration 25 Consumables Implementation Plan

> **For agentic workers:** Use superpowers:executing-plans for native implementation. Track progress with the checkboxes.

**Goal** — Add shop consumables for exploration and combat and carry end-of-fight Health forward.

**Architecture** — Keep consumable inventory and effects in the adventure checkpoint. Resolve combat use in the existing turn loop and carry a record of completed item uses into the same locked save as the encounter outcome and rewards. Extend the existing shop stock and screens for consumables.

**Tech stack** — TypeScript, Phaser, Vite, Vitest, and Playwright.

**Spec** — [Approved Iteration 25 consumables design](../specs/2026-12-02-iteration-25-consumables-design.md)

## Global constraints

- Common, Rare, and Epic have rarity bonuses of 1, 2, and 3. Shop consumables use tier ceil(wave / 4). Monsters keep their current loot.
- Health Potions heal tier plus rarity bonus. Resource Potions grant tier Resources and apply Overextended for 4 minus rarity bonus victories. Elixirs grant the rarity bonus to one Attribute for 1 plus tier victories. One elixir is active at a time.
- Overextended blocks Resource Potions only. A potion that restores zero keeps the item and uses no player action. Combat use resolves on the player's turn after scheduled Aid and Growth.
- Victory and Run keep Health left in combat. Restart restores full Health, keeps the bag, and clears temporary consumable effects. Give new characters and migrated Wave 1 adventures two Common Tier 1 Health Potions once.
- Common, Rare, and Epic consumables cost 3, 6, and 9 gold to buy at Tier 1 and sell for 1, 2, and 3. Multiply by tier and retain the existing gear stock and prices.

## Review focus

- A faster enemy can defeat the player before item use. If a faster hit fills a Warrior's Resources after selection, preserve the enemy's turn and let the player pick another action without spending the potion or repeating start-of-turn ticks.
- An elixir updates all affected stats, including enemy-facing Defense, class action formulas, and raw Initiative for the next round. It retains existing initiative successes, Stealth, Momentum, and Shield state, subject to the new caps.
- The victory where Elixir is used counts toward duration. The victory where a Resource Potion is used in combat does not count toward that potion's Overextended duration. Run advances neither. A Warrior's exploration charge is used on first entry.
- Save retries preserve all actually consumed items and timers across successive victories and escapes. Defeat records completed uses and clears Overextended. A stale tab cannot spend a copy again.
- A migrated Wave 1 save receives its starter allocation once. Current maps, merchant locations, gear offers, and original source bytes survive migration.

## Task 1 — Define consumable data, effects, and shop stock

**Files** — Add `src/game/consumables.ts` and `tests/consumables.test.ts`. Update `src/game/shops.ts` and `tests/shops.test.ts`.

**Interfaces** — Define `ConsumableKind = 'health-potion' | 'resource-potion' | 'prowess-elixir' | 'cunning-elixir' | 'resistance-elixir'`, `ConsumableId` as a canonical kind:rarity:tier string, and `ConsumableInventory` as positive safe counts keyed by ID. Export `readConsumable`, `parseConsumableInventory`, `starterConsumables`, `consumableBuyPrice`, and `consumableSellPrice`. Represent active elixir as its owned-item ID and remaining victories. Represent Overextended as a remaining victory count. Add `consumableOffers` to shops alongside existing gear offers. Use one offer per saleable copy.

- [ ] Test parsing, all rarity and tier formulas, malformed or noncanonical IDs, positive inventory counts, two new starter potions, and price floors.
- [ ] Test the General Store four offers, Traveling Salesperson two rarity rolls, and Black Market Rare potion and 25% Epic elixir roll. Verify wave tier, offer persistence, same gear rolls, and no consumable combat drops.
- [ ] Run `npx vitest run tests/consumables.test.ts tests/shops.test.ts tests/loot.test.ts` and confirm red. Implement the definitions, formulas, and shop stock. Rerun focused tests and typecheck, then commit.

## Task 2 — Apply items in exploration and combat

**Files** — Add `src/game/consumable-effects.ts` and `tests/consumable-battle.test.ts`. Update `src/game/types.ts`, `src/game/gear.ts`, `src/game/world.ts`, `src/game/battle.ts`, and `src/game/session.ts`. Update existing healing, battle, progression, and class tests for the new carried Health.

**Interfaces** — Add a tagged `{ type: 'useItem'; item: ConsumableId }` action. Reuse the existing turn resolver with an item payload while preserving the existing string-command entry points. Export one pure item-availability helper for combat and an exploration-use helper returning a new checkpoint only if an owned item applies. Provide an effective-character calculation that layers the active elixir onto gear and Skill progression while retaining the existing base-build checks for advancement.

- [ ] Test exploration healing caps, a Warrior's one-encounter opening charge, Wizard reservation limits, carried Rogue and Cleric Resources, and zero-effect or blocked uses. Test combat use with enemy-first damage and defeat before the player acts. Cover a projected useful potion becoming unusable after a Warrior takes damage and gains their last available Resource.
- [ ] Test all three elixirs, replacement, stat-dependent rolls and actions, next-round Initiative with existing successes, nonrefilling maxima, and clamping when a bonus is replaced or expires. Include Shield reservation and Growth/Aid timing.
- [ ] Test end-of-fight Health on victory and Run. Check timers for each exit and for exploration versus combat application. Check use and expiry while entering the next wave. Restart must keep the bag and clear the temporary effects.
- [ ] Run `npx vitest run tests/consumable-battle.test.ts tests/session.test.ts tests/affix-battle.test.ts tests/initiative.test.ts` and confirm red.
- [ ] Integrate item effects into the scheduled player turn. When an enemy-first turn makes the selected Potion restore zero, leave the player action pending, apply the start-of-turn ticks once, and allow a new choice without resolving the enemy a second time. Emit a log entry only for an item that resolved. Keep pending and active combat state in memory. Rerun focused tests and typecheck, then commit.

## Task 3 — Save consumable use, encounter results, and trades

**Files** — Update `src/game/save-keys.ts`, `src/game/save.ts`, `src/game/shop-save.ts`, `src/game/shop-transactions.ts`, `src/game/roster.ts`, `src/game/roster-store.ts`, `src/game/world.ts`, `src/game/types.ts`, and `src/main.ts`. Add `tests/consumable-save.test.ts` and update versioned fixtures.

**Interfaces** — Use roster v22, checkpoint v20, and world v4. Persist consumable inventory, active elixir, Overextended, one-use Warrior charge, and merchant consumable stock. Add locked commands for exploration use and buy/sell by authoritative shop offer index or owned item ID. Extend autosave with ordered encounter settlements containing result, encounter ID, and IDs of consumables that resolved in that encounter. Retain the existing rolled victory awards in the same transaction.

- [ ] Test failed writes and exact retries for exploration use and shop trades, insufficient funds, ownership, sold-out offers, stale revisions, and no restock on reload. Exercise exact gold when a balance exceeds Number.MAX_SAFE_INTEGER.
- [ ] Test grouped failed saves containing several victories and escapes, with and without item use. Validate ordered settlements under the revision lock against the durable bag, timers, and completed encounters. Replay item consumption and cooldown bookkeeping to validate totals. Keep the existing reward validation for gold, gear, and XP. Defeat publishes consumed items with the defeat status and clears Overextended. Health and Resource amounts use the existing bounds checks and do not require replaying combat dice.
- [ ] Test v21 migration across Wave 1 and later waves. Preserve world, gear, gold, Health, and sold-out gear offers. Existing merchant stock starts without consumables and newly generated merchants gain them. Preserve older supported rosters, first-present key behavior, and source bytes. Test retries so a migration cannot grant additional starter potions.
- [ ] Run `npx vitest run tests/consumable-save.test.ts tests/shop-save.test.ts tests/loot-save.test.ts tests/roster-store.test.ts` and confirm red. Implement parsers and locked commands. Clear pending encounter settlements only after a successful write or explicit discard. Run `npm run typecheck` and `npm test`, then commit.

## Task 4 — Show items, verify shops, and exercise the release

**Files** — Add `src/view/items.ts` and `e2e/consumables.spec.ts`. Update `src/view/ui.ts`, `src/view/shop.ts`, `src/style.css`, `src/main.ts`, `README.md`, and `scripts/verify-deployment.mjs`.

- [ ] Test New Game receiving two potions, taking damage through a tutorial victory, using a potion on the map, buying and selling consumables, and using an item in a normal combat turn. Test blocked zero-effect items and active Overextended messaging. Verify sale and use persistence after reload and a simulated failed save. Keep cached shops and both site saves isolated.
- [ ] Test phone portrait and landscape. Check an elixir replacement preview, readable effect durations and quantities, disabled reasons, keyboard focus, and touch activation. Verify existing class and affix actions stay accessible while choosing an item.
- [ ] Run the focused Playwright tests before UI implementation. Add the Items panel, shop item details, sale/purchase totals, battle logging and the victory Health display. Retain the existing input gesture protections, busy state, and accessible focus.
- [ ] Label the release Iteration 25 and extend the verifier for v21 migration, retained damage, a consumable purchase and use, and save isolation. Keep Iteration 24 verification for the production half of acceptance deployments.
- [ ] Run `npm run typecheck`, `npm test`, `npm run test:e2e`, `npm run build`, and `git diff --check`. Smoke-test Iteration 24 production with Iteration 25 acceptance, then Iteration 25 on both. Commit and request an independent whole-branch review before acceptance deployment.
