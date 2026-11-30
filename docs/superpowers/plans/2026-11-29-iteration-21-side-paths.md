# Iteration 21 Exploration Side Paths Implementation Plan

> **For agentic workers:** Use superpowers:executing-plans for native implementation. Track progress with the checkboxes.

**Goal** — Add optional branches and small rooms to the three interior trail patterns and keep existing adventures playable.

**Architecture** — Validate the main trail network before carving. Treat the finished grid as the saved map and validate it for reachability. Put newly written rosters under new keys so an older tab cannot replace a side-path save.

**Tech stack** — TypeScript, Phaser, Vite, Vitest and Playwright.

**Spec** — [Approved exploration side paths](../specs/2026-11-29-iteration-21-side-paths-design.md)

## Global constraints

- Keep the cross, offset loop and spiral as the main layouts. Make no changes to tile codes, wave budgets, biome cadence, or the three-tile sight buffer.
- Target one to three branches per layout. Side paths can turn and can end empty beyond four steps. Keep the existing empty-dead-end rule for the main network.
- Each new branch has exactly one attachment to the walkable map. A room uses a 3×3 walkable footprint when it fits and inherits the branch’s single entrance.
- Keep three distinct monsters on walkable cells away from spawn. Side trails and rooms are valid spawn locations. Wave 1 still has three Slimes.
- Preserve world v4 and checkpoint v16. Use separate v18 roster keys for production and acceptance. Read v18, then v17, then v16. The first present key is authoritative.

## Review focus

- Adding a branch or room must leave the original paths and their cross-connections intact.
- A room can appear to touch a route diagonally. Count contact edges only by cardinal movement and make sure exactly one corridor-to-room edge remains.
- The dead-end exception applies after validating the base layout. A connected long spur loads, while a disconnected region, blocked monster, or blocked spawn fails.
- Compare the final collision mask with the previous map after all optional carving. Repeated draws still terminate and produce a different final mask.
- A corrupt v17 roster takes precedence over v16. A reset dialog cannot carry over to a different source key with identical bytes.

## Task 1 — Carve optional side trails and rooms

**Files** — Add `src/game/side-paths.ts` and `tests/side-paths.test.ts`. Update `src/game/forest.ts`, `src/game/terrain.ts`, and `src/game/world.ts`. Extend `tests/forest.test.ts`.

**Interfaces** — Export `carveSidePaths(world: WorldGeometry, rng: RandomSource): WorldGeometry`. Export `isReachableLayout(world: WorldGeometry, encounterTiles: readonly Position[]): boolean` from `terrain.ts`. Keep `isValidLayout` as the strict base-layout check. Preserve `generateTerrain` and both Find entry points. No side-path metadata goes into saves.

- [x] Add tests that diff the base and carved grids. Check that original open cells and spawn remain intact. Group all newly open cells by cardinal connectivity and require exactly one contact edge to the base per branch. Check a deterministic long empty trail, a bend, and a 3×3 room whose only contact edge goes through its branch tip. Cover a room that does not fit, a narrow map with little free space, and repeated draws.
- [x] Add seeded tests across the three main families and representative sizes. Check for variation in count and length, rooms on some maps, a bounded number of branches, unchanged main routes, and reachable carved cells. Test `placeMonsters` with controlled picks in both a carved corridor and a room.
- [x] Run `npx vitest run tests/side-paths.test.ts tests/forest.test.ts` and confirm the new feature tests fail before implementation.
- [x] Pick branch roots from the original trail tiles. Select from a finite candidate list. Try paths of three to nine steps, admitting a new tile only if it is inside the border, previously blocked, and its only walkable neighbor is the previous tile. Stage each proposal so a rejected path leaves no partial change. Try a room beyond the ending direction on a separate roll. Its nine tiles must be blocked, inside the border, and have only one cardinal contact edge to the path tip. Keep the trail when the room fails.
- [x] Validate the main layout with its existing strict check and its through-trail before carving. Validate the resulting grid and placements with the shared reachability check. Compare the completed mask with the previous map and retain the validated deterministic base fallbacks when optional additions cannot produce a usable candidate.
- [x] Re-run focused tests and typecheck. Commit the generator and coverage.

## Task 2 — Save and reload exploration maps safely

**Files** — Update `src/game/save.ts`, `save-validation.ts`, `save-keys.ts`, `roster.ts`, `roster-store.ts`, `types.ts`, `src/main.ts`, and the roster defaults and reset handling in `src/view/roster.ts` and `ui.ts`. Add `tests/side-path-save.test.ts`. Update current unit and browser save fixtures.

**Interfaces** — Roster v18 contains checkpoint v16. Read v17 as checkpoint v16 and v16 as checkpoint v15 with `biomeRotation: null`. Expose the ordered fallback keys via `getSaveKeys`. Carry the precise older roster version in the existing reset observation and command. Keep the per-site Web Lock name.

- [ ] Add tests for loading and resuming on a six-step empty branch, loading a room after its encounter is defeated, and rejecting disconnected or malformed maps. Verify the original tutorial geometry survives Resume and Restart.
- [ ] Add tests for v17 and v16 conversion, malformed v17 with valid v16, malformed v18 with both older keys present, and separate site keys. Race two first writes. Assert a failed write leaves the source readable and unchanged and a stale confirmation from another key cannot reset matching bytes. Confirm late v16/v17 writes cannot overwrite v18.
- [ ] Run `npx vitest run tests/side-path-save.test.ts tests/forest-save.test.ts tests/biome-save.test.ts` and confirm the new failures.
- [ ] Read the first present key under the existing lock and write only canonical v18 data on a successful mutation. Keep old source bytes. Load current and original worlds using structural reachability and placement validation. Keep existing progression, class and gear checks. Update hard-coded current save fixtures and retain intentional older-version fixtures.
- [ ] Run `npm run typecheck` and `npm test`. Commit the save changes.

## Task 3 — Verify the exploration flow and release builds

**Files** — Add `e2e/side-paths.spec.ts`. Update `scripts/verify-deployment.mjs` and `README.md`. Retain the Iteration 21 edition label.

- [ ] Add a browser case that walks a long empty branch to its tip, reloads there, resumes the exact saved position and returns to its main trail. Use a valid generated or controlled map and leave a live monster available elsewhere.
- [ ] Update the release verifier so the new Iteration 21 build loads a v17 perimeter checkpoint, writes v18 on its first successful Find, leaves the source unchanged, and exercises both regular and early Find across the existing biome rotation. Use a controlled draw that yields at least one observable side branch in a new world.
- [ ] Run `npm run typecheck`, `npm test`, `npm run test:e2e`, `npm run build`, and `git diff --check`. Verify Iteration 20 production with the updated Iteration 21 acceptance build, then the updated Iteration 21 build on both paths.
- [ ] Commit the release checks and request one independent whole-branch review before the next acceptance deployment.
