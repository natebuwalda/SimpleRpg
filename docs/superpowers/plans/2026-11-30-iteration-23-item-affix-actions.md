# Iteration 23 Item Rarity and Affix Actions Implementation Plan

> **For agentic workers:** Use superpowers:executing-plans for native implementation and track progress with the checkboxes.

**Goal** — Add Rare and Epic gear that grants combat actions and preserve existing adventures and item ownership.

**Architecture** — Store affixes in a canonical item ID and roll them through the existing victory reward path. Derive granted actions from equipped items at battle entry. Resolve timed effects inside the existing round and keep the normal victory, Run, and defeat paths.

**Tech stack** — TypeScript, Phaser, Vite, Vitest, and Playwright.

**Spec** — [Iteration 23 item rarity and affix actions](../specs/2026-11-30-iteration-23-item-affix-actions-design.md)

## Global constraints

- Gear drops on 50% of victories. Keep base tier at ceil(wave / 4) and the nested +1 and +2 tier upgrades. Rarity and tier are independent.
- Common grants 0 affixes, Rare 1, and Epic 2 distinct affixes. Common/Rare/Epic odds are 70/25/5 in Waves 1–3, 60/32/8 in Waves 4–7, and 50/38/12 from Wave 8.
- Starting and migrated gear are Common. Keep tier-based Attribute bonuses, current XP and wave rules, and separate acceptance and production saves.
- Use the higher equipped tier for duplicate actions. Tick effects before the scheduled action or Stealth check and clear them on encounter exit. Monster affixes are out of scope.

## Review focus

- Different affix sets remain distinct throughout drop, comparison, equip, and reload. Identical pairs stack regardless of the order rolled.
- Growth can fund an action on the turn it ticks. Resource caps account for Wizard reservations and full Devotion for Cleric Smite.
- A lethal Harm tick bypasses the target action and uses the existing victory path exactly once.
- Bind lasts one round and composes with Prepare without changing the underlying enemy roll.
- Migration preserves v19 gold, quantities, empty slots, and source bytes. Failed writes and stale tabs cannot reroll or duplicate an award.

## Task 1 — Define rarity, item identity, and drop rolls

**Files** — Add `src/game/affixes.ts`. Update `src/game/gear.ts`, `src/game/loot.ts`, `tests/equipment.test.ts`, and `tests/loot.test.ts`.

**Interfaces** — Define `GearAffix = 'aid' | 'harm' | 'growth' | 'bind'`, `GearRarity = 'common' | 'rare' | 'epic'`, and `GearActionTiers = Partial<Record<GearAffix, number>>`. Extend `readGear` to return rarity and affixes. Export `getGearActionTiers(loadout: GearLoadout): GearActionTiers` and `gearRarityForWave(wave: number, draw: number): GearRarity`. Keep Common IDs in the existing `slot:variant:tier` format. Rare and Epic IDs add rarity and a comma-separated affix list sorted by catalog order.

- [ ] Add parser tests for all rarities, invalid rarity counts, duplicate or unknown affixes, wrong slots, and distinct item identity. Test granted actions from both slots and a duplicate action at differing tiers.
- [ ] Add RNG tests for rarity boundaries at all three wave bands, a tutorial Epic, no rarity draw on a miss, and equal-weight picks without replacement. Keep the existing gold, drop, tier, slot, and variant draw order, then draw rarity and the required number of affixes.
- [ ] Run `npx vitest run tests/equipment.test.ts tests/loot.test.ts` and confirm the new expectations fail.
- [ ] Implement the catalog, ID parsing, action lookups and one rarity odds table. Validate loot IDs through the same parser and retain the existing tier checks.
- [ ] Rerun the focused tests and `npm run typecheck`. Commit the item and roll rules.

## Task 2 — Resolve affix actions in battle

**Files** — Update `src/game/combat-actions.ts`, `src/game/types.ts`, `src/game/battle.ts`, and `src/game/session.ts`. Add `tests/affix-battle.test.ts` and extend session and initiative coverage.

**Interfaces** — Add the four `CombatCommand` values and `{ type: 'bind'; amount?: number }`. Extend `createBattle` with an optional final `GearActionTiers` input, supplied by session battle entry. Use the existing numeric command argument for Study and Bind. Expose `projectHeroStart(state: BattleState): { hp: number; currentResources: number }` and `previewBind(state: BattleState, amount: number): TurnOrder | null` for UI and validation. Share the same start-of-turn calculations and ranking logic with resolution.

- [ ] Test action ownership, costs, two Aid/Harm ticks at tier strength, caps, refresh, and Growth duration. Cover a Growth tick funding a selected spend, reserved Wizard Resources, and Smite becoming unavailable at full Devotion.
- [ ] Test Harm in both turn orders, before Stealth checks, and as lethal damage. Assert the normal victory path grants one award, and Run and defeat clear effects. Test actual Rogue and Cleric balances carried out of combat and Opening Prepare taking no timed ticks.
- [ ] Test Bind amount bounds, next-round ranking, zero floor, expiry, recasting, tiebreaks, and Prepare interacting with a bound round. Confirm rank changes use existing initiative successes and take no new dice.
- [ ] Run `npx vitest run tests/affix-battle.test.ts tests/session.test.ts tests/initiative.test.ts tests/rogue-stealth.test.ts` and confirm red.
- [ ] Resolve timed effects before each scheduled combatant action. Keep underlying initiative separate from the current round order. Queue Bind for the next round and expire the prior Bind when ranking it. Use normal victory cleanup for lethal Harm. Log casts, ticks, and expiry as structured entries.
- [ ] Rerun focused tests and `npm run typecheck`. Commit the battle rules.

## Task 3 — Persist rewards and migrate rosters

**Files** — Update `src/game/save-keys.ts`, `src/game/save.ts`, `src/game/roster.ts`, `src/game/types.ts`, `src/game/world.ts`, `src/game/roster-store.ts`, and `tests/loot-save.test.ts`. Update current save fixtures and key tests.

- [ ] Test v19 migration with an empty equipment slot, owned quantities, exact gold, nonfull Health and Resources, and partial wave progress. Check source bytes survive a failed write and retry. Retain v16–v18 migration and corrupt-key precedence coverage.
- [ ] Test a grouped failed-save retry with different affix sets and a duplicate, plus forged IDs, stale revisions, and gear swaps. Verify Find and Restart preserve owned and equipped affixed gear.
- [ ] Run the focused save tests and confirm red.
- [ ] Use roster v20, checkpoint v18, and world v4. Read v19 checkpoint v17 with its Common-only IDs. Apply the existing conversion for v16–v18. Preserve the first-present-key rule, site lock names, and exact reset confirmation. Validate proposed awards and swaps under the existing lock and keep timed effects in battle memory.
- [ ] Run `npm run typecheck` and `npm test`. Commit migration and transaction changes.

## Task 4 — Show gear actions and verify the release

**Files** — Update `src/view/equipment.ts`, `src/view/ui.ts`, `src/view/roster.ts`, `src/main.ts`, `src/style.css`, `README.md`, and `scripts/verify-deployment.mjs`. Add `e2e/affix-actions.spec.ts` and update browser save fixtures.

- [ ] Test earning a deterministic Epic, retrying its failed save, comparing and equipping it, using its actions, and restoring the item after reload. Test that two equipped items granting the same action show one button at the higher tier.
- [ ] Test visible costs, timed status, Growth resource projection, Bind amount and order preview, touch targets, keyboard focus, and access to class commands and Run in portrait and landscape with four gear actions equipped.
- [ ] Render text rarity, granted actions, effect ticks, and availability reasons. Preserve useful focus after rounds and saves. Announce damage, healing, Resource changes, and lethal Harm in the combat log.
- [ ] Label the release Iteration 23. Extend the verifier for v19 migration, an equipped action, exact reward persistence, and save isolation. Retain the Iteration 22 production verification path.
- [ ] Run `npm run typecheck`, `npm test`, `npm run test:e2e`, `npm run build`, and `git diff --check`. Smoke-test Iteration 22 production with Iteration 23 acceptance, then both on Iteration 23. Commit and request independent review before acceptance deployment.
