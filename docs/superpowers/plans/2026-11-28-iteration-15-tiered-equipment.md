# Iteration 15 Tiered Equipment Implementation Plan

> **For agentic workers:** Use superpowers:executing-plans for native execution. Track the work with the checkboxes below.

**Goal** — Give each character a saved weapon and armor loadout, with an entire tier unlocked at the start, wave 4, and wave 8.

**Architecture** — Keep the catalog and combat stat calculation in the game layer. Persist one equipment state on each checkpoint, apply loadout changes through the locked roster store, and share the combat stat calculation between battle and the equipment preview.

**Tech stack** — TypeScript, Vite, Phaser, Vitest, Playwright Chromium, and GitHub Pages.

**Spec** — [Approved equipment design and catalog](../specs/2026-11-28-iteration-15-tiered-equipment-design.md).

## Global constraints

- Use the twelve approved item names and bonuses. Every class can equip any unlocked item. One weapon setup and one armor piece can be equipped at a time, and either slot can be empty.
- Tier 1 is available from the start. Entering waves 4 and 8 unlocks all four items in the respective tier. Each character retains their own unlocked tiers and loadout on reload, Resume, and Restart.
- Equipment adds Attack, Defense, and Initiative after advancement. Use the existing 1,024-die limit per roll and gear-adjusted raw Initiative for ties. Keep XP, waves, Health, Resource rules, and class-action formulas as in Iteration 14.
- Save roster v14 and checkpoint v13. Preserve older saves for migration and keep production and acceptance storage separate.

## Review focus

- Apply the two bonuses once. Attack boosts the standard Melee or Magic pool, and a Warrior’s Momentum starts from the gear-adjusted pools. Check the dice ceiling and raw Initiative tiebreaker.
- A roster must accept a higher unlocked tier after Restart, reject impossible current-wave tiers and invalid item assignments, and preserve the loadout when saving battle results.
- Find, tier unlock, and new placements share one write. A failed or stale equipment write leaves the durable loadout and its bonuses intact.
- Preview uses the same stats that battle uses. Keyboard and touch can select, apply, and remove gear, and refreshes do not lose focus or overwrite an unapplied draft for the same adventure.
- The deployment verifier supports Iteration 14 on main with Iteration 15 on acceptance, and Iteration 15 on both paths after promotion.

## Task 1 — Model the catalog and apply bonuses in battle

**Files** — `src/game/equipment.ts`, `src/game/battle.ts`, `tests/equipment.test.ts`.

**Interfaces** — Export `EquipmentSlot = 'weapon' | 'armor'`, `EquipmentTier = 1 | 2 | 3`, and `EquipmentItemId` as the keys of `EQUIPMENT_CATALOG`. IDs follow `t1-weapon-1` through `t3-armor-2`. Catalog entries declare `label`, `slot`, `tier`, and bonuses for `attack`, `defense`, or `initiative`. Export `Loadout = Record<EquipmentSlot, EquipmentItemId | null>`, `EquipmentState = Loadout & { unlockedTier: EquipmentTier }`, `tierForWave(wave: number): EquipmentTier`, and `createEquipment(wave = 1): EquipmentState`. Export `getEquippedCombatStats(character: Character, loadout: Loadout): { attack: number; defense: number; initiativeDice: number; rawInitiative: number }`. `character` is already adjusted for advancement.

- [ ] Add catalog tests for the 12 exact entries in the approved spec and the full tier boundaries at waves 1, 3, 4, 7, and 8. A starter equipped with `t3-weapon-2` and `t3-armor-2` has 9 Defense dice instead of 4. Attack gear raises both a Warrior’s Melee and a Wizard’s Magic pool, with the Nuke and Cleric class values preserved.
- [ ] Add battle tests for a Warrior at wave 5. With dice all showing 1, raw Initiative 6 loses the tie to the slime’s 7, and `t3-armor-1` raises raw Initiative to 8 so the Warrior acts first. At the 1,024-die limit assert Attack, Defense, Initiative, and Momentum obey the roll cap while raw Initiative retains the gear bonus.
- [ ] Run `npx vitest run tests/equipment.test.ts` and observe the missing catalog and combat integration fail.
- [ ] Implement the catalog and shared calculation. Add a final optional `loadout?: Loadout` parameter to `createBattle(heroHp, character, slimeLevel?, rng?, currentResources?, loadout?)` so existing callers can still create unequipped battles. Use the equipped pools as the battle’s base pools and keep the existing post-gear Momentum calculation.
- [ ] Run the equipment, initiative, Momentum, and class Resources unit suites.

## Task 2 — Save loadouts and unlocks through normal adventure commands

**Files** — `src/game/equipment.ts`, `types.ts`, `world.ts`, `session.ts`, `save.ts`, `save-keys.ts`, `roster.ts`, `roster-store.ts`, and save fixtures under `tests/`.

**Interfaces** — Add `equipment: EquipmentState` to `Checkpoint`, and `parseEquipment(value: unknown, wave: number): EquipmentState | null` to validate slot IDs, tier bounds, and the minimum tier for the current wave. Add `{ type: 'equip'; loadout: Loadout }` to `UiAction` and its equivalent with `id` and `expectedRevision` to `RosterCommand`. Roster v14 and checkpoint v13 store both slots and `unlockedTier`. Checkpoint v12 and earlier initialize empty slots from the saved wave.

- [ ] Add `tests/equipment-save.test.ts`. Migrate a v13 roster with a progressed character at wave 8 and a second at wave 3. Verify empty equipment with tiers 3 and 1 respectively, preserved source bytes, original XP curves, investments, Resources, positions, and revisions. Test rejection of missing state, unknown IDs, wrong-slot items, items above the unlocked tier, and a tier below the current wave. Accept a wave 1 checkpoint retaining Tier 3.
- [ ] Test Find at 3→4 and 7→8 in the locked store. Assert all four items in each tier become selectable together, attempted early equips fail, and an unavailable write leaves the prior wave, placements, and tier intact. Test a legal swap, replacing both items, choosing empty slots, stale revisions, failed write and retry, and independence of the other slot. Reject a normal autosave that changes gear or tier. Verify a legal victory updates XP and preserves gear. Verify Restart resets the wave and keeps Gear and XP.
- [ ] Run the equipment save tests and observe the missing persistence behavior fail.
- [ ] Implement the checkpoint defaults and serialized migration. Keep v14 first and v13–v6 as fallbacks only on absence, with the existing version-independent Web Lock. In `findMoreSlimes`, preserve the higher of the old unlocked tier and the new wave’s tier. In session entry, pass `checkpoint.equipment` to battle. In the store, validate the proposed loadout against the locked current tier and use the existing revision and write gates. Require unchanged equipment in `validUpdate`.
- [ ] Update current fixture keys, envelopes, and checkpoint versions. Keep representative older fixtures on their original keys and omit the equipment field. Run type checking and the unit suite, including the existing curve migration, class Resource, rollback, and concurrency tests.

## Task 3 — Add the exploration controls and roster summary

**Files** — `src/main.ts`, `src/view/equipment.ts`, `src/view/ui.ts`, `src/view/roster.ts`, `src/style.css`, `e2e/equipment.spec.ts`, and existing browser fixtures that hold current saves.

**Interaction** — Add an Equipment section inside the Character sheet with labeled `Weapon setup` and `Armor` selects, a `None` option in each, a live `Equipment preview` for both selections, and an `Apply equipment` button. Include catalog names and their bonuses, with locked choices showing their unlock wave. The preview uses the draft pair, the stat sheet uses the saved pair, and roster details show the equipped names and tier. Show the Initiative dice count and raw score separately when the cap makes them differ.

- [ ] Add failing Playwright cases for selecting both items without writing, then applying once and seeing the same pools in combat and after reload. Check the starter preview for Tier 1 Weapon 1 plus Tier 1 Armor 1 as Melee 6d10, Defense 4d10, Initiative 7d10. Assert equip and unequip work and the apply button is available only for a changed, legal draft. At wave 8 verify the Tier 3 defensive pair gives a starter 9d10 Defense, a Warrior can equip Tier 3 Armor 1, and a Restart retains the tier. Check keyboard, focus, and touch at 320×568, 390×844, and 844×390, failed writes with the draft still available, a stale tab with no write access, and the absence of equipment controls during combat.
- [ ] Run the new Playwright spec and observe the missing equipment UI fail.
- [ ] Route `equip` through the exploration-only, save-first branch in `main.ts` alongside Find and advancement. Reuse the existing save-status reporting, busy and revision checks. Disable applying while saving, dirty, stale, or read-only. Keep the draft and focus across a failed save for the same adventure, restore focus after apply, and clear draft state on adventure changes. Render the saved stat values and roster label from the shared equipment helpers.
- [ ] Update current browser save fixtures and run the focused equipment and roster browser suites.

## Task 4 — Verify the release paths

**Files** — `src/view/ui.ts`, `README.md`, `scripts/verify-deployment.mjs`.

- [ ] Set `ITERATION 15` and document the unlock waves, stat bonuses, and migration. Extend the verifier to require Iteration 15 at acceptance, retain Iteration 14 progression checks, and test Tier 1 preview, apply, and reload on Iteration 15. Preserve all existing combat and save-isolation checks.
- [ ] Run `npm run typecheck`, `npm test`, `npm run test:e2e`, and `git diff --check`. Smoke-test local Iteration 14/15 and 15/15 builds and stop the test servers. Run one independent whole-branch review, address material findings, and open a draft PR with verified final-head CI for acceptance handoff.
