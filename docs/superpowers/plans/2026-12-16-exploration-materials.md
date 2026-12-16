# Exploration Materials Implementation Plan

> **For agentic workers:** Use superpowers:subagent-driven-development or superpowers:executing-plans to work through the checkboxes after the plan is approved.

**Goal.** Let characters find, earn, and review materials through the existing Fernwood Trail expedition.

**Architecture.** Roll the reward once during route generation and store it on the offer. Award it to shared character inventory in the same roster transaction that records the final monster victory and the map-clear claim.

**Tech stack.** Existing Node 24, TypeScript, Vite, Vitest, and Playwright.

**Spec.** [Exploration design](../../design/Exploration.md#crafting-foundations).

## Global constraints

- A new Fernwood offer assigns Briar Crossing one Tier 1 material. Give Weapon, Armor, Kit, and Item equal odds. Display the saved family and tier in the preview and beside the encounter decision.
- Clear Briar Crossing to earn the displayed material. Keep Moss Hollow’s finished Kit (Tier 2), ordinary monster rewards, and the quest-lead placeholder.
- Materials belong to the character. List earned materials in the Expedition Summary and list owned quantities in **Character details** on the roster’s character screen. Allow that inventory to be checked between expeditions.
- Keep the existing roster lock and revision checks, separate Beta and Acceptance save namespaces, and existing mode-specific checkpoints. Leave Crafting, recipes, Craft, and Technique out of the playable slice.

## Files and responsibilities

| Files | Responsibility |
| --- | --- |
| `src/game/materials.ts` | Define material IDs and labels, the one-reward roll, and inventory parsing. |
| `src/game/expedition.ts`, `expedition-save.ts`, `expedition-transactions.ts` | Carry the promised reward through the offer, validate it and its clear claim, and award it in settlement. |
| `src/game/roster.ts`, `save.ts`, `save-keys.ts` | Add the shared inventory field and migrate prior roster versions. |
| `src/view/expedition.ts`, `src/view/roster.ts` | Show the promised reward, the earned reward, and the character’s stock using the same material labels. |
| `tests/expedition.test.ts`, `tests/expedition-save.test.ts`, `tests/roster-store.test.ts`, `tests/save-keys.test.ts`, `e2e/expedition.spec.ts` | Cover generation, migration, settlement, and the player flow. |

## Review focus

| Case | Expected behavior |
| --- | --- |
| An offered, active, or ended v27 expedition loads after the update. | Keep the existing route, encounter progress, vitals, and claims. These offers and claims carry no material. Task 1. |
| The player reopens a preview or retries a failed offer save. | Use the same reward and discovery roll. Task 1. |
| Two tabs settle the same final encounter, or one retries after a failed write. | Award one material, one clear claim, and the existing monster rewards exactly once. Task 2. |
| The player defeats only part of a map, bypasses it, retreats, or loses. | Award no unearned material. Preserve stock from earlier expeditions. Task 2. |
| A player tries to find materials between expeditions. | Show owned quantities from the character screen after reload. Keep promised rewards out of the summary. Task 3. |

## Task 1 — Material definitions, offers, and save migration

**Interfaces.** Use `MaterialFamily = 'weapon' | 'armor' | 'kit' | 'item'`, `` MaterialId = `${MaterialFamily}:${number}` ``, and `MaterialInventory = Partial<Record<MaterialId, number>>`. Expose `materialLabel(id: MaterialId): string`, `rollFernwoodMaterial(rng: RandomSource): MaterialId`, and `parseMaterialInventory(value: unknown): MaterialInventory | null` in `src/game/materials.ts`. Add `SharedCharacterState.materials`, `ExpeditionOffer.materialReward: MaterialId | null`, and nullable `materialReward` on a saved clear claim. The offer’s reward is for Briar Crossing.

- [ ] Add failing cases for the four equal RNG intervals at 0, 0.25, 0.5, and 0.75 in that family order. Assert one Tier 1 material, the exact player-facing labels, and an unchanged discovery roll and Effective Wave for the same seed. Simulate a failed offer write and retry with the original command. Assert the stored offer matches a clean write of that seed. Assert unknown families, invalid tiers, and negative, fractional, or unsafe stock counts fail parsing.
- [ ] Add v27 migration fixtures for an offer, a pending fight, and an ended route. Assert that the prior save remains byte-for-byte intact, the normalized snapshot preserves existing state, and migration initializes empty stock and nullable material fields. Include a v26 Adventure fixture to guard the legacy parser branch and the three save namespaces.
- [ ] Run `npx vitest run tests/expedition.test.ts tests/expedition-save.test.ts tests/roster-store.test.ts tests/save-keys.test.ts` and confirm the new cases fail.
- [ ] Implement the model. Roll the material after the existing discovery roll by using the offer’s seeded RNG, then persist the result. Pass the stored reward explicitly into `offerFromDiscovery` when validating the offer. Update the version to 28 and route v27 through the split roster parser with migration defaults. Keep the flat roster reader for v26 and earlier, and keep the runtime checkpoint format. Update current test fixtures and storage key helpers while preserving explicit v26 and v27 fixtures.
- [ ] Run the focused unit suite and `npm run typecheck`. Verify `git apply --check .github/patches/beta-saves.patch` on the candidate source. Commit the model and migration.

## Task 2 — Award materials exactly once

**Interfaces.** Use `ExpeditionOffer.materialReward` and the existing map-clear reward entry. Update `SharedCharacterState.materials` inside `changeExpedition` during the existing final settlement. The settlement command needs no new reward input.

- [ ] In `tests/expedition-save.test.ts`, play a seeded Briar map to the last monster. Force a write failure, retry the same settlement, and submit it again from a stale revision. Assert the failed write leaves stock and claims untouched and the committed result increases the promised material by one, with one clear claim. Assert an earlier repeat expedition can increase the same stock entry and that a claim with a mismatched material fails validation.
- [ ] Add tests for partial clears, bypass, retreat, defeat, and Moss Hollow. Assert they grant no Briar material. Assert prior stock remains present, and Moss Hollow still grants the finished Tier 2 kit on a full clear.
- [ ] Run `npx vitest run tests/expedition-save.test.ts` and confirm the new settlement assertions fail.
- [ ] Update `settleFight` to derive the Briar reward from the saved offer only when the map first clears. Save the stock increment, reward entry, encounter progress, and existing rewards in the same roster write. Validate that a clear entry matches the node and promised material and that the stock covers the claim. Keep the existing stale-revision and duplicate-claim checks.
- [ ] Rerun the focused suite and type checking. Commit the settlement.

## Task 3 — Show the offer, summary, and character stock

- [ ] Extend `e2e/expedition.spec.ts` with a deterministic Fernwood run that previews a reward, backs out, sees the same offer after reload, then clears Briar Crossing to earn it. Check that the reward sits with the relevant actions, the summary lists one unit, and **Character details** shows the same quantity after reload. Include a bypass and a migrated offer to check the summary omits unearned materials and retains the appropriate quest-lead placeholder.
- [ ] Run `npm run test:e2e -- e2e/expedition.spec.ts` and confirm the new player-facing assertions fail.
- [ ] Use `materialLabel` to show the saved reward in the route preview and encounter actions, and to render earned quantities in the summary. Add a **Materials** section within the existing roster’s **Character details** disclosure, with an empty state and a stable family-and-tier order. Keep inspection text and the existing kit display in sync with the same reward definitions.
- [ ] Rerun the browser scenarios and check portrait, compact landscape, and desktop at 320 × 568, 640 × 360, and 1280 × 720 for readable text and keyboard access. Commit the interface.

## Release verification

- [ ] Run `npm run typecheck`, `npm test`, and `npm run test:e2e`. Build both `npm run build` and `npm run build -- --base=/SimpleRpg/acceptance/`. Confirm the Beta save patch applies to the feature revision using `git apply --check .github/patches/beta-saves.patch`.
- [ ] Package the feature as one PR based on current `main`. In separately authorized Acceptance testing, use a disposable prior-version save and verify migration, a stable preview, one Briar material, finished kits, and inventory after reload. Record the tested revision. Beta promotion follows Acceptance approval and explicit release authorization.
