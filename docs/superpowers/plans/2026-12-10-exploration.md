# Simple RPG Exploration Implementation Plan

> **For agentic workers:** Use superpowers:subagent-driven-development or superpowers:executing-plans, following the execution approach agreed with the user. Steps use checkboxes for tracking.

**Goal.** Ship the Easy Fernwood Trail expedition from character selection through the Expedition Summary, with durable rewards shared with Adventure.

**Architecture.** Store permanent character progress once per roster slot and keep separate Adventure and Exploration checkpoints. Project the selected mode into the existing movement, battle, and presentation code. Use the existing roster lock and revision checks to commit each durable mode transition and reward together.

**Tech stack.** Existing Node 24, TypeScript, Phaser, Vite, Vitest, and Playwright.

**Spec.** [Exploration design](../../design/Exploration.md) and [0.2 UI design](../../design/UI-0.2.md).

## Scope and starting values

- Easy is a two-node authored Forest route. Medium and Hard are Overview previews. Use the approved Wave curve and the existing success rules, monster scaling, and ordinary loot tables. All four existing classes are playable.
- Use one selected character across modes. Share base ratings, level, XP, skill investments, gold, weapon and armor ownership and loadout, and consumable stock. Keep Health, Resources, temporary effects, position, and encounter progress mode-local. Kit ownership and equipped kit belong to the character and are used in Exploration. Baseline consumable stock is granted on character creation once.
- First-slice balance assumptions for review. Set the Willpower bonus to `floor(effective Willpower / 2)`. For a node at Effective Wave `W`, start encounter Health at `W + 1`, Defense at `W + 1` dice, and pressure at `W + 2` dice. Bound dice pools with `MAX_COMBAT_POOL` and the generated final Wave with the supported `MAX_WAVE`. Test the resulting defaults in Acceptance before calling them tuned.
- Place the guaranteed Easy **Kit (Tier 2)** reward on Moss Hollow's full clear, as in the study. The authored Briar Crossing map has a separate map-clear reward definition for material and quest-lead display placeholders. Derive monster XP, gold, and normal drops from defeated monsters. Placeholders create no inventory or quest records.
- Follow the 0.2 visual language and shared portrait, compact landscape, and desktop components. Party mechanics, Fortitude potions, AoE defense changes, and the Crafting and Negotiation modes remain outside this slice.
- Execute from an approved feature checkout based on `main`. This plan was drafted on `codex/short-phone-combat` with separate uncommitted combat changes. Carry the design and plan into the feature checkout and leave those combat changes in place. Before Task 1, verify the new checkout with `npm run typecheck`, `npm test`, and `npm run test:e2e`. Ensure the Playwright server serves that checkout's build on port 4180.

## PRs and release gate

1. **PR 1 · Shared character state and save migration.** Complete Task 1 and review it independently. Verify old saves resume their Adventure with the same Wave progress, gear, and skill allocations. Run the full regression suite, including existing Adventure and roster flows. Keep the current Adventure entry flow usable at this checkpoint.
2. **PR 2 · Fernwood Trail.** Build Tasks 2–6 on PR 1. Test PR 2's full combined revision in Acceptance, including a migrated Adventure save, shared rewards across modes, and Expedition Summary outcomes.

Keep Beta pinned to the current release throughout PR 1 review and PR 2 development. **Beta promotion requires PR 2 to pass Acceptance.** Promotion still requires release authorization.

## Review focus

| Failure to guard against | Verification |
| --- | --- |
| An existing character opens the new roster and loses a Wave, a skill allocation, or an older save. | Task 1 migration fixtures and Task 6 Adventure smoke. |
| Leaving the preview, reloading, or retrying a failed scouting save rerolls a favorable result. | Tasks 2 and 4 fixed RNG and retry tests. |
| A scouting tie is treated as a forced map or a bypassed map can be entered after the route has ended. | Task 2 transition tests and Task 5 browser flow. |
| A second tab or a failed write duplicates XP, gold, a drop, or the map-clear kit. | Task 4 transaction tests and Task 6 browser recovery. |
| Switching modes carries damage, Resources, or temporary effects into the other mode. | Tasks 1 and 3 domain tests and Task 6 cross-mode smoke. |

## File and state boundaries

| Area | Files and responsibility |
| --- | --- |
| Character and persistence | `src/game/roster.ts`, `roster-store.ts`, `save.ts`, `save-keys.ts`, `skills.ts`, `character.ts`, and `progression.ts`. Own mode checkpoints, migration, loadout, and shared reward settlement. |
| Expedition rules and content | Add `src/game/expedition.ts`, `expedition-maps.ts`, and `expedition-save.ts`. Own the route, scouting and kit rules, authored maps, and validation. |
| Encounter play | Extend `src/game/session.ts`, `types.ts`, and `world.ts` at the map and combat adapters. Reuse `battle.ts`, `waves.ts`, `loot.ts`, and `consumable-effects.ts`. |
| Presentation | `src/main.ts`, `src/view/roster.ts`, `ui.ts`, `GameScene.ts`, and `src/style.css`. Add `src/view/expedition.ts` for Overview, offer, route controls, and summary. Keep one canvas and reuse the shared combat view. |
| Verification | Add `tests/expedition.test.ts`, `expedition-save.test.ts`, `expedition-session.test.ts`, and `e2e/expedition.spec.ts`. Extend existing roster, save, creation, and browser fixture coverage where their contracts change. |

### Task 1 — Shared character record, migration, and mode creation

**Interfaces.** In `roster.ts`, define `SharedCharacterState` with `character`, `progression`, `gold`, `equipment`, `inventory`, `consumables`, `ownedKitTiers`, and `equippedKitTier`. Make `RosterSlot` hold `shared`, `adventure` and `expedition` alongside its ID, revision, and existing respec flag. `adventure` is either null or `{ status, checkpoint }`, with the shared fields excluded from the persisted checkpoint. `projectAdventure(slot: RosterSlot): Checkpoint | null` composes a runtime checkpoint. `createCharacter` saves the character with an unstarted Adventure. Add `newAdventure` as a revisioned store command that initializes an absent checkpoint from the shared record.

- [ ] In `tests/roster-store.test.ts` and `tests/skill-respec-save.test.ts`, add migration coverage for a v26 character with a nontrivial inventory, spent skill points, and a partly cleared Wave. Assert `Navigation === 0` in base and investment ratings, original points and map state preserved, Tier 1 kit equipped, no expedition created, and the old storage entry intact. Cover an older pending-respec slot. Also assert that a new character can exist without an Adventure and that initializing Adventure later preserves already-earned shared balances.
- [ ] Run `npx vitest run tests/roster-store.test.ts tests/skill-respec-save.test.ts`. Confirm the new slot and migration assertions fail against v26.
- [ ] Add Navigation under Lore with the approved description. Preserve the current point budget. Add roster v27 with v26 fallback in each existing save namespace. Normalize missing Navigation only in legacy readers before strict current validation. Keep the Adventure runtime checkpoint contract and separate its version from the roster envelope version. Preserve older import and recovery paths. Adapt view and controller consumers of `slot.checkpoint`, and move hardcoded fixture keys behind test helpers. Keep fixtures meant to exercise migration on their original versions. Until Task 5 adds the mode chooser, keep the existing **Begin adventure** action atomic through the `create` command, which saves the character and first Adventure together.
- [ ] Run `npm run typecheck` and `npx vitest run tests/roster-store.test.ts tests/skill-respec-save.test.ts tests/progression-save.test.ts tests/allocated-save.test.ts tests/session.test.ts`. Verify current round trips and old migration fixtures both pass. Commit this checkpoint as `feat: separate shared character progression from mode saves`.

### Task 2 — Discovery, scouting, route transitions, and kits

**Interfaces.** In `expedition.ts`, define persisted `ExpeditionState` with a run ID, generated offer, route cursor, node states, equipped-kit-derived Fortitude, mode-local vitals, an optional active map reference, and a reward ledger. Distinguish `offered`, `active`, and `ended`, with explicit end reasons. Expose `effectiveWaves(successes: number, nodes: number): number[]`, `createOffer(hero: Character, rng: RandomSource): ExpeditionOffer`, `resolveScouting(state: ExpeditionState, hero: Character, rng: RandomSource): ScoutingResult`, and `applyExpeditionAction(state: ExpeditionState, action: ExpeditionAction): ExpeditionState | null`. `ScoutingResult` carries both opposed rolls and the next state.

- [ ] In `tests/expedition.test.ts` assert Waves `[2,5,7,8]` for eight successes on four nodes, `[2,3,4,4]` for four successes, `[2,2]` for zero, and the supported upper bound. A fixed RNG must show pressure versus Resistance + Willpower before Cunning + Evasion versus node Defense. Assert both-zero yields bypass, Fortitude-only zero locks the current node as the finale at its original Wave, and unchanged pools permit another scout or Retreat. Test revisits before and after zero, warning cancellation and confirmation, an earned kit upgrade from `1/3` to `1/5`, a lower-cap swap, and a swap at zero.
- [ ] Run `npx vitest run tests/expedition.test.ts` to verify the new rules are missing. Implement the weighted integer gaps and transition guards, including final-node confirmation, revisiting only earlier bypassed nodes with Fortitude, immediate Retreat, and no rewards for inspection or bypass. Use the effective equipped character for scouting pools. Keep units of Fortitude spent as current balance and clamp on kit swaps.
- [ ] Rerun the task suite and `npm run typecheck`. Commit as `feat: model expedition discovery and scouting`.

### Task 3 — Authored encounter maps and existing combat

**Interfaces.** In `expedition-maps.ts`, implement `createEncounterMap(node: ExpeditionNode, rng: RandomSource): WorldDefinition` using two reachable authored Forest layouts and `selectWaveMonsters(node.effectiveWave, rng)`. Reserve at least `MAX_WAVE_MONSTERS` distinct reachable placement cells per layout. Add an Expedition adapter to run existing `transition`, `createBattle`, and settlement logic against the active map's runtime checkpoint. Exploration supplies explicit mode-local Resources for every class and takes the final combat balance back into its own checkpoint.

- [ ] In `tests/expedition-session.test.ts`, assert spawn and all placements are reachable and unique across representative low and high Waves, with no Adventure shop or boss progression. Exercise all class starting Resources using existing class defaults and full derived Health. Test walk, fight, Run back to the same map, per-monster completion, and revisited-map exit back to the same route cursor. Check Health, Resources, and temporary effects stay in the correct mode, including a shared item consumed during Exploration.
- [ ] Run `npx vitest run tests/expedition-session.test.ts tests/session.test.ts` and confirm the adapter tests fail. Implement the map and adapter. Reuse monster stats, normal loot rolls, class actions, consumable effects, and rendering inputs from the existing engine. Keep Adventure progression gates out of the authored expedition maps. A terminal combat outcome supplies a settlement to Task 4, with the map and monster IDs scoped to the run.
- [ ] Rerun both suites and `npm run typecheck`. Commit as `feat: play expedition encounter maps through existing combat`.

### Task 4 — Durable offers, progress, and exactly-once rewards

**Interfaces.** Add revisioned `updateExpedition` handling to `RosterCommand` and `createRosterStore.transact`. Each command identifies its run. Seeded offer, scouting, and map commands resolve under the roster lock. A battle starts from a saved pre-fight tile, direction, and initiative seed. The terminal settlement supplies the rolled loot and final vitals. The store validates the pending monster, calculates XP and clear rewards, and commits each claim with progress. `parseExpedition(value: unknown, shared: SharedCharacterState): ExpeditionSave | null` validates the saved offer or run, authored maps, balances, and ledger.

- [ ] In `tests/expedition-save.test.ts`, assert that backing out and reloading preserve the offer, opening an authored map twice does not reroll its roster, and reload between exchanges restores node Health and Fortitude. Simulate a write failure on a monster settlement and retry the same roll and loot. Simulate two commands at the same revision for the final monster. Assert one monster XP and loot settlement and one map-clear award. After one monster victory and a later defeat, assert that earned items remain and the pending map-clear award is absent. Open a pre-fight save and assert earlier defeated monsters stay defeated. Equip shared gear that lowers the suspended mode’s maximum Health or Resources and verify its checkpoint still loads with the lower cap. Raise the cap again and verify the old balance stays clamped. Reject malformed IDs, mismatched strengths, and invalid reward claims.
- [ ] Run `npx vitest run tests/expedition-save.test.ts tests/roster-store.test.ts` to see the new persistence assertions fail. Wire the codec and transaction. Save the pre-fight encounter checkpoint, commit consumed items and terminal results through the same store, and commit the last monster and map-clear rewards together. Use stable run, node, and monster keys. When a shared stats change lowers the suspended mode’s Health or Resource cap, clamp its stored balance in the same transaction. Raising a cap leaves its balance unchanged. Retry the same pending transaction after a write failure and surface stale outcomes through existing recovery behavior. A failed write does not advance the visible durable route or claim ledger.
- [ ] Rerun the task suites and `npm run typecheck`. Commit as `feat: persist expedition recovery and reward settlements`.

### Task 5 — Character mode choice and the responsive Expedition flow

**Interfaces.** Extend `UiAction`, `mountRoster`, and `mountUi` with mode selection and an expedition controller. `mountExpedition(root: HTMLElement, dispatch: (action: ExpeditionUiAction) => void)` renders from the saved expedition view model. Share existing confirmation, item, stage, map, combat, and announcement components.

- [ ] In `e2e/expedition.spec.ts`, write a deterministic Easy walkthrough that uses the mode menu, previews a route, scouts Moss Hollow, bypasses and revisits it, earns and equips Tier 2, and clears Briar Crossing. Verify current Fortitude is unchanged by the upgrade and a skill point earned on the route can be spent from the character controls between fights. Verify the optional final bypass warning and cancellation, immediate Retreat, defeat with retained monster loot, and a summary that returns to Overview. Check that one shared control tree works at 320 × 568, 640 × 360, and 1280 × 720 with keyboard access, visible focus, and no horizontal clipping. Assert the current turn and primary combat controls remain usable when rotating an active fight.
- [ ] Run `npm run test:e2e -- e2e/expedition.spec.ts` to establish the missing flow. Wire **New Adventure** or **Resume Adventure** and **Explore** after character selection. Show the leader, kit, current Fortitude, biome, available route length, and previewed final Effective Wave. Provide readable node and end states, outcome rolls, kit preview and equip, shared advancement controls between fights, final-bypass confirmation, immediate Retreat, and earned rewards in the summary. Keep disabled difficulty previews informative. Preserve the established Adventure restart and roster recovery paths.
- [ ] Rerun the expedition flow and `npm run typecheck`. Commit as `feat: add the Fernwood Trail expedition flow`.

### Task 6 — Cross-mode regression and release handoff

- [ ] Add the cross-mode test to `e2e/expedition.spec.ts`. Import a v26 Wave 1 character, record its Adventure map and vitals, earn XP, gold, and gear in Exploration, then resume Adventure at the saved tile. Assert shared gains appear and mode-local values are preserved. Repeat with two tabs and a forced failed final reward write. Verify a fresh run initializes full Health and class starting Resources after defeat, and that restarting Adventure preserves shared progression and an existing expedition.
- [ ] Run `npm run typecheck`, `npm test`, `npm run test:e2e`, `npm run build`, and `npm run build -- --base=/SimpleRpg/acceptance/`. Review migration and transaction changes alongside the Wave 1/Slymok Adventure smoke, Exploration endings, and short-phone layouts. Commit the regression coverage as `test: verify Adventure and Exploration coexist`.
- [ ] During separately authorized Acceptance testing, use disposable saves to check migration and reward recovery on PR 2's combined revision. Record that tested revision and its result. Verify release path isolation and the pinned Beta revision. The Acceptance result gates Beta promotion.
