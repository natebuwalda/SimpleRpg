# Iteration 26 Chests and Traps Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal** — Reward side-path exploration with chests and make Cunning and Subterfuge useful to every class through trap detection.

**Architecture** — Generate chest and trap placements with the existing trail and merchant placement code. Store immutable placements in the world and mutable discovery and claim state in the checkpoint. Resolve a step onto a trap or a chest opening as a locked roster transaction, using the stored feature seeds to reproduce a result if the save must be retried.

**Tech Stack** — TypeScript, Phaser, Vite, Vitest, and Playwright.

**Spec** — [Approved Iteration 26 design](../specs/2026-12-02-iteration-26-chests-and-traps-design.md)

## Global constraints

- Wave 1 has three Slimes and one untrapped chest. From Wave 2 onward each new map has one chest and one trap. The trap is on the chest 25% of the time and on the main trail 75% of the time. Chests occupy side-path ends.
- Trap tiers unlock on Waves 2, 4, and 7. The tier is its threat allowance in addition to the existing monster budget. Monster selection, scaling, and XP use their existing rules.
- Each chest yields one item. 80% yield a consumable at the wave's base gear tier, with Health Potion, Resource Potion, and Attribute Elixir equally likely. Elixirs choose an Attribute uniformly. Use the existing wave rarity odds. 20% yield guaranteed monster-style gear, including the normal tier upgrades. Chests award zero gold and zero XP.
- Detection succeeds when effective Cunning + Subterfuge produces strictly more successes than trap tier. Check on map entry and on each new pair of effective Cunning and Subterfuge while hidden. Remember checked pairs and discovery across reloads. A revealed floor trap still fires on entry. Opening a trapped chest resolves the trap before awarding loot, and lethal damage prevents collection.
- Traps use 7, 12, or 16 base attack dice, plus the existing late-wave monster stat bonus, subject to the normal pool cap. One opposed roll uses effective Defense. Traps award zero XP and zero class Resources, advance zero victory timers, and resolve on the map.
- Restart restores the original tutorial map and retains the tutorial chest claim. Existing saves retain their maps and gain these features when generating new maps. Keep production and acceptance saves isolated.

## File structure

| Area | Files and responsibility |
| --- | --- |
| Rules | `src/game/map-features.ts` holds placement and progress types, chest reward rolls, detection, and opposed trap resolution. `waves.ts` supplies the trap allowance and current late-wave scaling. `loot.ts` exposes the existing gear roll. |
| Generation | `forest.ts` supplies original main-trail tiles and side-path ends. `side-paths.ts` guarantees the required number of ends. `world.ts` places and initializes features before monsters and restores the tutorial claim on Restart. |
| Persistence | `map-feature-save.ts` validates persisted placements and progress. `save.ts`, `save-validation.ts`, `save-keys.ts`, and `roster.ts` migrate and serialize checkpoints. `roster-store.ts` resolves feature actions and applies detection checks at locked mutation boundaries. |
| Player flow | `src/main.ts` routes feature interactions through the store. `src/view/GameScene.ts` draws map markers. `src/view/ui.ts` and `src/style.css` show nearby actions, detection warnings, outcomes, and save retries. |

## Review focus

- A minimum-size map with a Black Market and an unlucky random source still provides two distinct side-path ends and three reachable monsters. Task 2 exercises fallback generation.
- Equipment swaps that restore an earlier Cunning value cannot reroll a previously checked pair. Two different pairs with the same total each get their own check. Task 1 exercises both.
- Combat can change Cunning and then remove the bonus before returning to the map. Both eligible pairs must be considered in order. Task 3 covers elixir consumption and expiry during one battle.
- A blocked write or a race between tabs must preserve a single chest reward and the same trap outcome on retry. Task 3 exercises both normal and lethal attempts.
- A hidden trap must never be exposed in map accessibility text or as an Open warning before detection. A warning must remain actionable on a phone after it is revealed. Task 4 covers both layouts.

## Task 1 — Define loot, threat, and trap resolution

**Files** — Create `src/game/map-features.ts` and `tests/map-features.test.ts`. Modify `src/game/waves.ts` and `src/game/loot.ts`.

**Interfaces** — Define `TrapTier = 1 | 2 | 3`, `DetectionPair = { cunning: number; subterfuge: number }`, and `MapFeatureLayout` with a chest `{ position: Position; seed: number }` and an optional trap `{ kind: 'floor' | 'chest'; position: Position; tier: TrapTier; seed: number }`. Define `MapFeatureProgress` with `chestOpened`, `trapSpent`, `trapDetected`, and `checkedPairs: DetectionPair[]`. Export `trapTierForWave(wave: number): TrapTier | null`, `totalWaveThreatBudget(wave: number): number`, `monsterScalingBonus(wave: number): number`, and `trapAttackPool(wave: number, tier: TrapTier): number`. Export `rollMonsterGear(wave: number, rng: RandomSource): GearId` and `rollChestLoot(wave: number, rng: RandomSource): ChestReward`, where `ChestReward` is a tagged gear or consumable ID. Export `checkTrapDetection(layout: MapFeatureLayout, progress: MapFeatureProgress, pair: DetectionPair, rng?: RandomSource): MapFeatureProgress` and `resolveTrapAttack(trap: NonNullable<MapFeatureLayout['trap']>, wave: number, hero: Character, rng?: RandomSource): ReturnType<typeof rollOpposed>`.

- [ ] Add deterministic tests for `trapTierForWave` at Waves 1, 2, 3, 4, 6, and 7. Assert Wave 7's total budget is 8, trap attack pools are 7/12/16 at their unlock waves, and the attack at Wave 13 adds only the existing one-die scaling bonus. Assert `.799` selects the consumable branch and `.8` guarantees gear. Exercise all consumable kinds and gear tier upgrades.
- [ ] Add tests for a Tier 2 trap at exactly two successes and above two successes, a different pair with the same dice total, revisiting a pair with an RNG that would now succeed, and discovery surviving a later stat change. Assert opposed rolls use the current hero's Defense and a tie deals zero damage.
- [ ] Run `npm test -- tests/map-features.test.ts tests/loot.test.ts`. Expect the new interfaces or assertions to fail before implementation.
- [ ] Extract `rollMonsterGear` from the successful branch of `rollVictoryLoot` with the same draw order. Implement the trap rules with existing dice, rarity, and item constructors. Use independent unsigned 32-bit seeds for chest contents and trap attack. Derive detection RNG from the trap seed and exact stat pair so retries and duplicate checks have a stable result. Keep the optional injected RNG for scripted unit tests.
- [ ] Rerun the focused tests and `npm run typecheck`. Commit the rules and test coverage.

## Task 2 — Place features on generated maps

**Files** — Modify `src/game/forest.ts`, `src/game/side-paths.ts`, `src/game/world.ts`, and `src/game/types.ts`. Create `tests/map-feature-placement.test.ts`.

**Interfaces** — Add optional `features?: MapFeatureLayout` to `WorldDefinition`. Add `mapFeatures: MapFeatureProgress | null` and `initialChestOpened: boolean` to `Checkpoint`. Add `generateTerrainWithFeatures(tileset: BiomeId, rng: RandomSource, kinds: readonly ShopKind[], request: { floorTrap: boolean }, previous?: WorldGeometry)` returning `{ world: WorldGeometry; shops: Partial<Record<ShopKind, Position>>; chest: Position; floorTrap: Position | null }`. Keep existing terrain exports for callers that request terrain alone.

- [ ] Write generation tests at Waves 1, 2, 4, 7, and 13, across the biome set and with deterministic fallback draws. Assert one chest, the expected trap count and tier, three reachable monsters, distinct occupied tiles, main-trail provenance for floor traps, and separate chest and Black Market ends. Cover both attachment branches and a cramped map with a Black Market.
- [ ] Run `npm test -- tests/map-feature-placement.test.ts`. Expect the new world fields or placement assertions to fail.
- [ ] Capture the original trail coordinates before side paths are carved. Grow the bounded required-corridor fallback to supply one terminal for the chest and another when a Black Market needs it. Place merchants first and reserve their coordinates, then place the chest and floor trap, then exclude those coordinates before placing monsters. Select the trap attachment once before candidate generation. Preserve the existing reachability, nonrepeating layout, and three-monster checks.
- [ ] On creation and Find, initialize feature progress and check detection with the arriving hero's effective stats. On Restart initialize the restored world from `initialChestOpened`. Keep worlds passed by older fixtures or migrations without placements valid.
- [ ] Run `npm test -- tests/map-feature-placement.test.ts tests/forest.test.ts tests/side-paths.test.ts tests/shop-placement.test.ts tests/world.test.ts` and `npm run typecheck`. Commit the placement work.

## Task 3 — Resolve interactions and save them atomically

**Files** — Create `src/game/map-feature-save.ts` and `tests/map-feature-save.test.ts`. Modify `src/game/map-features.ts`, `src/game/types.ts`, `src/game/save-validation.ts`, `src/game/save.ts`, `src/game/save-keys.ts`, `src/game/roster.ts`, `src/game/roster-store.ts`, and the versioned test fixtures.

**Interfaces** — Roster v23, checkpoint v21, world v4. Add `MapFeatureAction = { type: 'stepOnTrap'; direction: Direction } | { type: 'openChest' }`. Export `resolveMapFeature(checkpoint: Checkpoint, action: MapFeatureAction): MapFeatureOutcome | null`, with outcome fields `checkpoint`, `status: 'active' | 'defeated'`, `trapRoll: ReturnType<typeof rollOpposed> | null`, and `reward: ChestReward | null`. Add these actions to the locked store with `id` and `expectedRevision`. The successful result may include `featureOutcome: MapFeatureOutcome` for display.

- [ ] Write store tests for ordinary and blocked rolls, stepping on an undetected trap, wrong direction and out-of-range opens, lethal chest damage with no reward, duplicate claims from two tabs, and a failed write before retry. Assert retry preserves the same reward and damage, and gold, XP, Resources, and victory timers retain their values. Exercise v22 migration, startup and Restart from the tutorial, and later-wave reloads.
- [ ] Write detection integration tests for Skill spending, equipment, exploration elixir use, and a combat elixir replacement followed by victory expiry. Assert the same stat pair cannot reroll through storage retries and that the bonus dropping on victory can reveal a trap.
- [ ] Run `npm test -- tests/map-feature-save.test.ts`. Expect the migration or feature transactions to fail before implementation.
- [ ] Parse placements and dynamic state, validating walkability, occupancy, map and trap tiers, initial chest consistency, bounded seeds, and distinct checked pairs. When loading roster v22 and prior formats, initialize feature fields as empty and preserve the saved geometry and items. Keep the existing source-key and revision behavior.
- [ ] Resolve feature actions inside the lock from the saved checkpoint. Require adjacency or the same tile to open a chest. A floor trap triggers only on a valid move from the current tile. Account for zero damage and mark traps spent once triggered. On a lethal roll, keep the last safe position, follow the existing defeated-checkpoint convention for storing a positive Health value, and clear Overextended. Claim the chest only after awarding the reward to a survivor. Set `initialChestOpened` as part of a successful Wave 1 claim. Verify capacity before awarding an item. Reject ordinary autosave updates that attempt to change claim state, move onto an unspent floor trap, or inject loot.
- [ ] Check detection after committed changes to Cunning or Subterfuge in equip, Skill spending, and exploration-item commands. Reconstruct intermediate Cunning from the existing ordered combat consumable settlements, including expiry on victory, then use the final effective stats when returning to the map. Apply detection updates in the same locked save and return the resulting checkpoint to the caller. Resume and rendering only read it.
- [ ] Run `npm test -- tests/map-feature-save.test.ts tests/roster-store.test.ts tests/consumable-save.test.ts tests/shop-save.test.ts` and `npm run typecheck`. Commit the save changes.

## Task 4 — Show the features and verify the release

**Files** — Modify `src/main.ts`, `src/game/types.ts`, `src/view/GameScene.ts`, `src/view/ui.ts`, `src/style.css`, `README.md`, and `scripts/verify-deployment.mjs`. Create `e2e/map-features.spec.ts`. Update `e2e/helpers.ts` and affected fixtures to write the current schema.

- [ ] Write browser tests that navigate to the tutorial chest, claim a reward, reload, and confirm the claim. Add deterministic floor and chest-trap scenarios. Assert a detected warning and an explicit Open action at 320×568 and 844×390. Test a hidden trap without leaking the marker or warning, a trapped chest that applies damage before loot, a failed save followed by retry, and a lethal trap that reaches Restart.
- [ ] Run `npm run build && npx playwright test e2e/map-features.spec.ts`. Expect the new interactions to fail before wiring the view.
- [ ] Route a move into an unspent floor trap and an explicit Open action through the locked feature commands. A failed write leaves saved Health, items, and position unchanged. Hold the attempted action and its revision for Retry, and prevent further feature actions from replacing it. If ordinary combat or movement has unsaved changes, surface the existing Retry flow before performing a feature transaction. Render the checkpoint returned by the lock, including any combat-driven discovery.
- [ ] Draw distinct chest and detected floor trap markers in the existing viewport and accessible map summaries. Mark a detected trapped chest with a distinct symbol and warning text. Announce trap damage and chest rewards after a successful save and keep keyboard focus on a reachable control when Open disappears. Use the existing button, busy-state, and touch protections.
- [ ] Label the release Iteration 26. Extend the deployment verifier to exercise v22 migration, opening a chest exactly once, a trap roll, and save isolation, while retaining the Iteration 25 verification path.
- [ ] Run `npm run typecheck`, `npm test`, `npm run test:e2e`, `npm run build`, and `git diff --check`. Smoke-test Iteration 25 production with Iteration 26 acceptance, then Iteration 26 on both. Commit and get an independent whole-branch review before publishing.
