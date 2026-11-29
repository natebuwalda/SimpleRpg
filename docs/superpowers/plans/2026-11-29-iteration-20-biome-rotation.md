# Iteration 20 Biome Rotation Implementation Plan

> **For agentic workers:** Use superpowers:executing-plans for native implementation. Track progress using the checkboxes.

**Goal** — Add seven overworld tilesets, a shuffled three-wave rotation, and an early biome switch on acceptance.

**Architecture** — Reuse the terrain grid and Forest generator. Keep biome rotation data in the checkpoint and advance it inside the same locked Find transaction as the new map. The renderer selects the atlas identified by the saved world.

**Tech stack** — TypeScript, Phaser, Vite, Vitest, Playwright, and original PNG tile atlases.

**Spec** — [Approved Iteration 20 design](../specs/2026-11-29-iteration-20-biome-rotation-design.md)

## Global constraints

- Wave 1 is Forest with three Slimes on New Game and Restart. Ordinary Find uses one tileset per three-wave block starting at Waves 2, 5, and 8, then every third wave.
- Every successful Find generates a different walkable layout and places the player at its spawn. Keep 16×16 tiles, axes of 20–40 tiles, a 10×10 view, and three tiles of sight buffer.
- All ground and encounters are reachable with cardinal movement. Empty terminal branches may be at most four steps. A defeated monster’s original tile still counts toward this rule.
- Preserve wave budgets, gear unlocks, combat, advancement and Resources. Keep the original Forest art and original tutorial map.
- Read Iteration 19 saves from the matching site’s v16 key and write only to its v17 key. Production and acceptance remain isolated.

## Review focus

- Tutorial and schedule endpoints use the exact same shuffled order after Restart, including after the final-to-first biome wrap.
- An imported Forest save at Wave 7 adopts the first shuffled entry at Wave 8 and advances to the second at Wave 11.
- A failed first v17 write leaves the v16 roster fully usable. A stale tab or corrupt current roster cannot replace a successful v17 write with older data.
- Find rejects a new world with the same collision mask even when the biome changes or the random source repeats.
- A synthetic shortcut command cannot advance a production save. Regular Find on acceptance still uses the three-wave cadence.

## Task 1 — Describe terrain and calculate the rotation

**Files** — Add `src/game/biomes.ts`, `src/game/biome-rotation.ts`, and `tests/biome-rotation.test.ts`. Update `src/game/types.ts`, `terrain.ts`, and `forest.ts`. Extend `tests/forest.test.ts`.

**Interfaces** — Export `BIOME_IDS`, `BiomeId`, and `isBiomeId(value: unknown): value is BiomeId` from `biomes.ts`. `BiomeRotation` contains `order: BiomeId[]`, `index: number`, and `blockStartWave: number`. Export `nextBiome(wave: number, rotation: BiomeRotation | null, rng: RandomSource, early?: boolean): { tileset: BiomeId; rotation: BiomeRotation | null }` and `restartBiomeRotation(rotation: BiomeRotation | null): BiomeRotation | null`. The input wave is the current wave. Expose `generateTerrain(tileset: BiomeId, rng: RandomSource, previous?: WorldGeometry): WorldGeometry` from the shared generator. Keep the Forest entry point while existing callers depend on it.

- [x] Add tests for Waves 2–4, 5–7, 8–10, all eight distinct entries, and the wrap from Wave 25 to 26. Assert the first entry is outside Forest even with a constant random source.
- [x] Test adoption from imported Waves 1, 3, and 7. Assert Wave 4 stays Forest for the Wave 3 import and Wave 8 starts the Wave 7 import at entry 1. Test early advance from Wave 2 to 3, regular Find through Wave 5, the next boundary at Wave 6, early advance on a normal boundary, and Restart reanchoring the order to Wave 2.
- [x] Run `npx vitest run tests/biome-rotation.test.ts tests/forest.test.ts`. Confirm the new behavior tests fail before implementation.
- [x] Implement selection with a Fisher–Yates shuffle of the eight IDs and move a non-Forest entry to the front if needed. Use a persisted index and block start so adoption, early advance, and Restart use the same rules. Assign the order on the first Find that enters the rotation.
- [x] Accept all known tilesets in layout validation. Pass the selected ID through generation and retain the same collision and geometry rules. Test seeded rectangular maps for every biome and a fresh mask when moving between biomes with repeated draws.
- [x] Run the focused tests and `npm run typecheck`. Commit the rotation and shared terrain changes.

## Task 2 — Integrate Find and preserve Iteration 19 rosters

**Files** — Update `src/game/world.ts`, `types.ts`, `save.ts`, `save-validation.ts`, `save-keys.ts`, `roster.ts`, and `roster-store.ts`. Update roster defaults in `src/view/roster.ts` and `ui.ts`. Add `tests/biome-save.test.ts` and update the existing unit and browser fixtures.

**Interfaces** — Add `biomeRotation: BiomeRotation | null` to the checkpoint. Save roster v17 and checkpoint v16. World v4 keeps its row format and accepts known biome IDs. `findMoreMonsters(checkpoint: Checkpoint, random?: RandomSource, early?: boolean): Checkpoint` remains a pure checkpoint transition. Use an optional `early` flag on the existing store Find command and a store dependency `allowEarlyBiome?: boolean` that defaults to false. `getSaveKeys(baseUrl)` exposes current and previous keys. Keep the existing stable lock name per site.

- [x] Add save regressions for exact v16-to-v17 roster conversion, including a defeated slot, partial progress, resources, and gear. Use fixtures for v16 Wave 1 and later Forest checkpoints. Assert v15 and older rosters remain excluded. Verify the migration source is site-specific.
- [x] Test that a failed first write leaves both source bytes and the old adventure usable. Retry successfully and confirm that a later v16 write cannot overwrite v17. An unreadable current roster must keep the existing reset flow and never load stale v16 data in its place. Compare both source and raw bytes when confirming a reset against changing data.
- [x] Add transaction tests that race two Find requests at a switch boundary. Assert one advances, the other is stale, and failures preserve the old map and rotation. Verify normal autosaves cannot mutate either map or the rotation. Reject unknown biome IDs, duplicate or missing rotation entries, and stored active tilesets that disagree with the saved rotation. Test that a forbidden early Find leaves the durable checkpoint unchanged.
- [x] Run `npx vitest run tests/biome-save.test.ts tests/forest-save.test.ts`. Confirm the new tests fail on the current save and Find behavior.
- [x] Integrate the rotation into New Game, Find, and Restart. Keep the initial map Forest. Validate current maps against their persisted rotation state. Older Forest checkpoints receive a null rotation and retain their full geometry. Read v16 only when v17 is absent, and migrate through the locked transaction on the first successful mutation. Preserve source bytes and existing read-only behavior.
- [x] Run `npm run typecheck` and `npm test`. Commit the compatible save and adventure behavior.

## Task 3 — Render seven new tilesets

**Files** — Add `public/sprites/terrain/{swamp,grass,desert,badlands,cave,dungeon,crypt}.png` and their sources under `docs/art/terrain/`. Update `docs/art/README.md` and `src/view/GameScene.ts`. Add `e2e/biome-maps.spec.ts`.

**Interfaces** — Load `sprites/terrain/<biome-id>.png` relative to Vite’s base URL. Each atlas is 64×32 pixels, eight opaque 16×16 frames in row-major code order. Derive texture selection from `world.tileset` using `BIOME_IDS`. Keep terrain below markers and use walkable and blocked fallback colors if an atlas fails to load.

- [x] Add a browser regression that seeds a non-Forest map, compares saved tile codes to the atlas at native pixel size, and verifies that traversable and blocked tiles behave accordingly. Run `npx playwright test biome-maps` against a fresh build and confirm the rendering assertion fails.
- [x] Generate original art using ImageGen and export the seven atlases. Keep ground subdued, trails readable, and blockers visually distinct. Verify all frame dimensions and review every palette alongside green monster markers in portrait and landscape.
- [x] Render the stored atlas on New Game, Find, Resume, and Restart. Verify the hero and monster markers remain above terrain and the battle stage retains its own background and sprites.
- [x] Run `npm run build` and `npx playwright test biome-maps forest-maps`. Commit the art and terrain rendering.

## Task 4 — Add the acceptance shortcut and verify both release paths

**Files** — Update `src/view/ui.ts`, `src/main.ts`, `src/game/types.ts`, `README.md`, and `scripts/verify-deployment.mjs`. Extend `e2e/biome-maps.spec.ts`.

**Interfaces** — Use the existing Vite acceptance base `/SimpleRpg/acceptance/` to set the build capability. The UI sends a `findInNextBiome` action. The main handler routes that action through the existing Find transaction with `early: true` and enables the store capability only for the acceptance build. Display **Find in next biome** after a clear at Wave 2 or later when another wave is available.

- [x] Add a production browser assertion that the shortcut is absent and an injected shortcut-shaped button cannot trigger the command. Add a combined-site smoke check for acceptance visibility, ordinary Find versus early Find, and disappearance during combat and uncleared waves.
- [x] Implement the button and shared Find result handling. Disable it during writes or when the checkpoint cannot change. After success reset focus and viewport as regular Find does. After failure keep the previous map and controls usable for retry.
- [x] Label the release Iteration 20. Extend the deployment verifier to exercise v16 save adoption, the normal cycle, and the acceptance-only early switch across local builds. Verify a normal boundary on both paths, reload and Restart, the full rotation and wrap through controlled fixtures, and distinct save keys. Retain the Iteration 19 production verification path for the first acceptance deployment.
- [x] Run `npm run typecheck`, `npm test`, `npm run test:e2e`, `npm run build`, and `git diff --check`. Serve and verify Iteration 19 production with Iteration 20 acceptance, then Iteration 20 on both paths. Commit the shortcut and request one independent whole-branch review before acceptance deployment.
