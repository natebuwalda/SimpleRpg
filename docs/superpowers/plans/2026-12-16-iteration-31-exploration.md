# Iteration 31 Exploration Expansion Implementation Plan

> **For agentic workers:** Use superpowers:subagent-driven-development or superpowers:executing-plans after the plan is approved. Check off each verified step.

**Goal.** Make Medium and Hard expeditions playable, let players equip owned kits before and during expeditions, and display the two future Crafting skills as unused.

**Architecture.** Give each difficulty a route definition and each offered node its own clear reward. Keep offers, the active expedition, and the selected kit under the existing per-character roster lock and revision. Use the same route screens, overworld, combat, and settlement across difficulties.

**Tech stack.** Existing Node 24, TypeScript, Phaser, Vite, Vitest, and Playwright.

**Spec.** [Exploration design](../../design/Exploration.md#iteration-31-expansion).

## Scope and defaults

- Keep Easy exactly as released. Medium is Reedwater Reach in the Swamp, with 2–3 nodes and a Tier 3 kit. Hard is Redstone Pass in the Badlands, with 2–4 nodes and a Tier 4 kit. Material tiers are 2 and 3 respectively. Use the reward odds in the spec for the first playtest.
- Navigation still sets the planned final Effective Wave, and the existing scouting formulas still apply. Keep Adventure and Exploration vitals, temporary effects, and checkpoints separate.
- Use the established keyboard, touch, and responsive layouts. Keep the roster’s Beta and Acceptance namespaces isolated.

## Task 1 — Route definitions and authored maps

**Files.** Add `src/game/expedition-routes.ts`. Update `src/game/expedition.ts` and `expedition-maps.ts`. Extend `tests/expedition.test.ts` and `tests/expedition-session.test.ts`.

- [ ] Write tests for fixed Easy offers, both Medium lengths, all three Hard lengths, and ordered intermediate nodes. Assert fixed endpoints, first Effective Wave 2, final Wave derived from Navigation, and the existing weighted curve. Assert the first material and final kit are generated in the correct tier. Cover both sides of each intermediate material probability.
- [ ] Write authored map tests for each node. Assert the correct biome, unique and reachable encounter tiles, stable generation per saved seed, and supported encounter counts at low and high Effective Waves. Assert a known Fernwood seed still makes the same map.
- [ ] Run `npx vitest run tests/expedition.test.ts tests/expedition-session.test.ts` and observe the missing cases fail.
- [ ] Define `ExpeditionDifficulty = 'easy' | 'medium' | 'hard'` and make `createOffer(hero, rng, difficulty)` default to Easy for existing callers. Store each node’s clear reward as separate nullable kit and material fields. Use explicit authored node IDs and map definitions. Short routes take the first and final node with the number of intervening nodes selected by the roll. Preserve the existing RNG sequence for Easy. Reuse `selectWaveMonsters` with the node’s Effective Wave and the existing biome tilesets.
- [ ] Run the focused unit suite and `npm run typecheck`. Commit the route definitions and maps together with any save adapter required for existing tests.

## Task 2 — Stable offers, reward settlement, and save migration

**Files.** Update `src/game/roster.ts`, `save.ts`, `save-keys.ts`, `expedition-save.ts`, `expedition-transactions.ts`, and `roster-store.ts`. Extend `tests/expedition-save.test.ts`, `tests/roster-store.test.ts`, and save namespace tests.

- [ ] Write transaction tests that preview Easy, Medium, and Hard, reopen them after reload, and start one of the stored IDs. Assert each difficulty retains its original offer and that starting one clears the other offers. Cover an offer write failure and cross-tab stale results.
- [ ] Persist preview offers per difficulty in the roster slot and keep one active or ended expedition. Bump the roster envelope to v29 and retain previous-version fallbacks in all namespaces. Normalize v28’s single pending Easy offer into the Easy preview entry. Normalize v28 Easy rewards into their existing per-node promises, including the older material-free variants. Preserve v27 and earlier migration, pending fight seeds, completed encounters, and Adventure progress. Verify the old save bytes stay intact.
- [ ] Write settlement tests where zero Fortitude makes an earlier Medium or Hard map required. Assert that map grants exactly its own clear rewards, while clearing the scheduled finale grants the correct Tier 3 or Tier 4 kit. Cover a failed last-victory write and competing submissions to prove material stock and kit grants remain atomic. Reload offerings, active maps, and completed summaries from v29 fixtures.
- [ ] Make final settlement read rewards exclusively from the saved node, and validate claims against those promises. Reject duplicate clear claims and preserve existing per-monster XP, gold, and loot. Extend validation to check offered route structure, ordered node IDs, biome, Effective Waves and reward tier without rerolling during restore.
- [ ] Run `npx vitest run tests/expedition-save.test.ts tests/roster-store.test.ts tests/save-keys.test.ts`, `npm run typecheck`, and `git apply --check .github/patches/beta-saves.patch`. Commit the persistence changes.

## Task 3 — Route selection and kit equipment

**Files.** Update `src/main.ts`, `src/game/types.ts`, `src/view/expedition.ts`, and kit transaction handling. Extend `e2e/expedition.spec.ts` and the save tests.

- [ ] Test all three difficulty buttons, actual route lengths and promised rewards, a reused preview after switching difficulty, and a resumed Medium and Hard map. Verify the same route works at 320 × 568, 640 × 360, and 1280 × 720.
- [ ] Add kit tests for a character with no active route, a saved offer, and an active route. Verify only owned kits equip, an active upgrade never refills current Fortitude, downgrading caps it, and a new expedition starts at the equipped maximum. Preserve ended summaries when the next kit is selected. Confirm an unresolved combat or final bypass warning blocks kit changes.
- [ ] Make the Overview launch a preview for each difficulty and have the route screen and map title use the saved route name. Reuse the kit disclosure on the Overview, preview, and route. Save Overview kit selection on the character even when no expedition exists. Use the saved earned kit in the summary and show the new kit in the next Overview.
- [ ] Run `npm run test:e2e -- e2e/expedition.spec.ts` and the focused kit transaction tests. Commit the route and kit controls.

## Task 4 — Unused skills and release verification

**Files.** Update `src/game/skills.ts` for display metadata, `src/view/character-creation.ts`, `src/view/ui.ts`, `src/view/roster.ts`, and `scripts/verify-deployment.mjs` for the edition. Extend creation and roster browser tests.

- [ ] Check that Craft is visible under Combat and Technique under Subterfuge in grouped skill displays. Check that both say Unused, expose no rating or allocation input, and appear in character skill inspection. Verify character creation and advancement still use the same point totals and that neither placeholder appears in saved ratings.
- [ ] Add presentation metadata outside the active skill keys and use it wherever skills are shown. Set the header to `ITERATION 31` and recognize it in the deployment smoke script.
- [ ] Run type checking, the full unit and Playwright suites, production and Acceptance builds, and the Beta patch check. Confirm released Fernwood saves and kit/material rewards still work.
- [ ] Open one PR for the expansion. Verify a disposable older save and both new difficulty flows on the exact approved Acceptance build before a separately authorized Beta promotion.
