# Iteration 19 Forest Map Pilot Implementation Plan

> **For agentic workers:** Use superpowers:executing-plans for native implementation. Track progress with the checkboxes.

**Goal** — Generate a fresh, reachable Forest map for each wave and restore both the active map and original wave 1 map through the appropriate save paths.

**Architecture** — Store the actual Forest tile rows and spawn in each world. Share terrain roles between collision, encounter placement, validation, and Phaser. Commit Find as one roster transaction containing the new map, spawn, encounters, and equipment unlocks.

**Tech stack** — TypeScript, Phaser, Vite, Vitest, and Playwright.

**Spec** — [Approved Forest map design](../specs/2026-11-29-iteration-19-forest-maps-design.md)

## Global constraints

- Use Forest throughout the pilot. Keep 16×16 tiles, map axes of 20–40 tiles, a 10×10 viewport, and three tiles of sight buffer.
- A generated wave uses three distinct encounter tiles and a separate spawn. Wave 1 is three Slimes. Preserve the current species pools, XP curves, equipment tiers, and class behavior.
- Every walkable tile is reachable from the spawn with cardinal movement. An empty terminal branch may be at most four steps long. Monster placement counts for this rule after the encounter is defeated.
- Use a new roster v16, checkpoint v15, and world v4. Production reads and writes `simple-rpg.save.v16`. Acceptance uses `simple-rpg.acceptance.save.v16`. Leave pre-pilot browser data in place.

## Review focus

- Branch length follows degree-two tiles from each tip up to the first junction, counting moves and excluding the junction from the monster check. Loops are valid. Include both a bend and a straight corridor in fixtures.
- Bounded generation with repeated random draws still selects a map whose walkable mask or dimensions differ from the previous wave.
- Defeating a monster in a long branch never invalidates a save. World and original world are immutable during ordinary gameplay updates.
- Failed Find retains the current durable map. Simultaneous Find requests advance one wave and award no extra XP.
- Find and Restart frame the new spawn. Run, victory return, and Reload show the saved layout and its correct markers after scrolling.

## Task 1 — Define and generate Forest terrain

**Files** — Add `src/game/terrain.ts`, `src/game/forest.ts`, and `tests/forest.test.ts`. Update `src/game/types.ts`, `src/game/world.ts`, and terrain fixtures as the interfaces replace inferred geometry.

**Interfaces** — `WorldGeometry` holds `tileset: 'forest'`, independently selected `width` and `height`, `spawn: Position`, and `tiles: string[]` with one row per y coordinate. Tile codes `0–3` are walkable Forest floor and dirt trail variants. Codes `4–7` are tree and rock variants and block movement. Keep the existing `isWalkable` and `move` signatures. Expose `isValidLayout(world: WorldGeometry, encounterTiles: readonly Position[]): boolean` from terrain and `generateForest(rng: RandomSource, previous?: WorldGeometry): WorldGeometry` from forest. World v4 extends the geometry with the encounters.

- [x] Add failing geometry tests for unknown tile codes, bad row dimensions, a blocked spawn, out-of-bounds and diagonal-only access, a disconnected clearing, four-step and five-step empty branches, and a long branch that contains an encounter. Repeat the length test with a bend. Test collision for floor, trail, tree, and rock.
- [x] Share cardinal offsets between movement and traversal. Validate the spawn, border, and geometry, then flood the walkable grid. Trace terminal branches using cardinal neighbor counts and the original encounter tile set.
- [x] Add failing deterministic generator tests across a broad seed set and the 20×20, 20×40, 40×20, and 40×40 extremes. Assert valid layouts, safe monster placement, trail and clearing tiles, tree and rock features, and a loop. Test that a constant random source can still advance to a different collision layout.
- [x] Generate four clearings joined by a loop of dirt trails, with bounded variation in their positions, sizes, and obstructions. Place the spawn in the northwestern clearing. Add short side routes where they pass validation. Choose ground variants once and store them with the layout.
- [x] Reject invalid candidates and any repeat of the prior collision layout. Keep a bounded retry count and at least two known-valid fallback layouts so the generator can select a different map even if every random candidate is rejected.
- [x] Run the focused terrain and generation tests.

## Task 2 — Persist fresh wave maps and start a clean roster

**Files** — Update `src/game/world.ts`, `types.ts`, `save.ts`, `save-validation.ts`, `save-keys.ts`, `roster.ts`, `roster-store.ts`, `session.ts`, `src/main.ts`, and roster UI. Update current unit and browser save fixtures. Replace obsolete migration tests with pre-pilot isolation regressions.

**Interfaces** — Keep `generateWorld(random?)` and `findMoreMonsters(checkpoint, random?)`. Add `initialWorld: WorldDefinition` to the checkpoint in place of `initialEncounters`. New Game uses a copy of the full starting world. Find generates a new world, moves the player to its spawn, and clears the completion IDs. Restart copies the full initial world back. Persisted pilot waves use bestiary rules.

- [x] Add failing tests for new key isolation, independent active and initial worlds, rejection of malformed terrain and placements, fresh layouts across consecutive waves, and exact reload and Restart. Include a cleared monster in a long terminal branch when validating a saved map.
- [x] Make New Game, Find, and Restart use the new geometry. Place monsters only on reachable tiles and validate the final layout with its encounter placements. Preserve the existing stage transition, advancement, and Resources behavior.
- [x] Read only the appropriate v16 key. Validate and serialize both worlds independently. Remove the pre-pilot upgrade dispatch and roster copy. Preserve existing current-key corruption handling and the stable Web Lock namespace.
- [x] Test failed and concurrent Find, stale roster updates, and ordinary saves that try to alter either world. Verify the previous world and wave survive a failed write and that one successful replacement carries the gear unlock without changing XP.
- [x] Update retained gameplay fixtures to use explicit terrain rows and the current save format. Use valid bestiary rosters for higher-wave browser tests. Preserve the earlier direct combat tests through their existing pure combat fixtures. Run typecheck and all unit tests.

## Task 3 — Add Forest artwork and verify the phone flow

**Files** — Add `public/sprites/terrain/forest.png` and its art source under `docs/art/`. Update `src/view/GameScene.ts`, `src/view/ui.ts`, and `src/main.ts`. Add `e2e/forest-maps.spec.ts` and update `scripts/verify-deployment.mjs`.

- [x] Generate original Forest tiles using the existing 8-bit artwork as a style reference. Export a 64×32 atlas with eight 16×16 cells in row-major terrain-code order. Keep ground low-contrast, trails readable, and trees and rocks distinct from walkable tiles. Check all eight exports beside the Warg and Thug markers on representative terrain.
- [x] Add a failing browser test for rendered terrain matching saved tile codes, blocked movement at trees and rocks, and a route past those obstacles. Exercise both phone orientations and the three-tile sight buffer.
- [x] Preload the atlas relative to Vite’s base URL. Draw the visible saved terrain from its tile codes and keep class and monster sprites above it. On a successful Find, recenter the viewport and reset the hero’s map pose at the new spawn. Keep the previous view and map on a failed Find.
- [x] Verify Find starts a distinct world, Reload resumes the exact saved rows and defeated state, and Restart restores the original terrain and three Slimes. Include two-tab Find and pre-pilot saves on both site paths.
- [x] Label the release Iteration 19. Extend the deployment verifier to follow reachable routes from the saved grid for generated maps, using the existing checks for older production builds. Assert the Forest atlas loads at both base paths and the two save namespaces remain independent.
- [x] Run typecheck, all unit and browser tests, both local deployment smoke layouts, and a diff check. Get one independent branch review before acceptance handoff.
