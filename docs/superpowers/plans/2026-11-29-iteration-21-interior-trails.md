# Iteration 21 Interior Trails Implementation Plan

> **For agentic workers:** Use superpowers:executing-plans for native implementation. Track progress with the checkboxes.

**Goal** — Generate cross, offset-loop, and spiral layouts with a real trail through the middle of every new overworld map.

**Architecture** — Define clearings and axis-aligned trail routes separately, then carve them into the existing tile rows. Validate new candidates for a central through-route using the same cardinal geometry as movement. Preserve the save parser and both Find entry points.

**Tech stack** — TypeScript, Phaser, Vite, Vitest, and Playwright.

**Spec** — [Approved Iteration 21 design](../specs/2026-11-29-iteration-21-interior-trails-design.md)

## Global constraints

- Keep 16×16 tiles, independently chosen 20–40 tile axes, the 10×10 view, and the three-tile blocking border and sight buffer.
- Every new map has a trail that connects two distinct points outside the central third of the playable area by way of that region. All three families work in every biome.
- All walkable tiles and encounters are cardinally reachable. An empty terminal branch can be at most four steps. The rule still counts defeated monsters at their original tile.
- Each Find changes the collision mask or dimensions, even with repeated random draws. Keep generation bounded and preserve the existing wave/biome transaction.
- Keep roster v17, checkpoint v16, world v4, and both storage keys. Preserve current and initial maps in saved adventures. All clearings are ordinary exploration and encounters.

## Review focus

- On 20×20 maps, spiral runs retain blocking separation and a second exit after the grid is carved.
- A central spur or a clearing without a through-trail cannot satisfy the central-route condition.
- The offset loop’s interior connection shortens a trip on the final walkable grid, even with the clearing tiles present.
- Repeated draws cannot force an unchanged mask or leave a fallback outside the usual validation.
- An Iteration 20 saved perimeter map loads exactly. Find uses the new generator, and Restart still restores the older tutorial.

## Task 1 — Define and verify the trail shapes

**Files** — Add `src/game/trail-layouts.ts` and `tests/trail-layouts.test.ts`. Use the existing `Position` and `MAP_BORDER` definitions.

**Interfaces** — Export `TRAIL_FAMILIES = ['cross', 'offset-loop', 'spiral']` and `TrailFamily`. Export `TrailLayout` with `spawn: Position`, `clearings: { center: Position; radiusX: number; radiusY: number }[]`, and `trails: Position[][]`, with each trail expressed as axis-aligned waypoints. For the offset loop and spiral, put the interior shortcut or reconnect last so shape tests can compare routes with and without it. Export `planTrails(family: TrailFamily, width: number, height: number, rng: RandomSource): TrailLayout`. Export `trailTiles(waypoints: readonly Position[]): Position[]` to rasterize inclusive cardinal segments and `hasInteriorThroughTrail(world: WorldGeometry): boolean` for generated terrain checks.

- [x] Add tests for all three family plans on 20×20, 20×40, 40×20, and 40×40 maps with low and high fixed draws. Assert the spawn belongs to a clearing, every waypoint and clearing stays inside the border, every segment is cardinal, and identical consecutive waypoints are skipped by the rasterizer. Assert an invalid diagonal segment is rejected.
- [x] Add tests that carve the planned paths into a grid and check their defining routes. A cross has a four-way meeting at an interior clearing. The offset loop has a bend before its closing leg, and its marked interior trail shortens a trip between the same two perimeter junctions. The spiral turns inward around a clearing and its reconnect supplies a second path from the inner area to the outer network. Check minimum-size spiral runs for unintended cross-connections between parallel arms.
- [x] Add positive and negative tests for the central predicate. Define the central third from the width and height inside the blocking border. Require a connected component of trail codes 2–3 inside that region with two distinct trail entrances from outside. Include negative fixtures with a lone spur and a walkable clearing without trail codes.
- [x] Run `npx vitest run tests/trail-layouts.test.ts` and confirm the new tests fail before implementation.
- [x] Implement the waypoint plans with jittered anchors constrained by map size. For crosses, use a central meeting with four outward routes. For offset loops, join two separated outer junctions through the middle. For spirals, nest cardinal runs with a blocked gap and join the inner end to a different trail. Keep coherent room entrances by planning clearings separately and placing the spawn in one of them.
- [x] Re-run the focused tests and typecheck. Commit the trail planning and shape tests.

## Task 2 — Generate varied maps through the existing wave flow

**Files** — Update `src/game/forest.ts` and its existing world callers if needed. Extend `tests/forest.test.ts`, `tests/biome-rotation.test.ts`, and `tests/forest-save.test.ts`.

**Interfaces** — Keep `generateTerrain(tileset: BiomeId, rng: RandomSource, previous?: WorldGeometry): WorldGeometry` and the existing `generateForest` wrapper. Keep family selection internal and keep waypoint metadata out of the checkpoint. Generate tile codes 0–1 for clearings, 2–3 for trails, and 4–7 for blockers.

- [ ] Add tests for seeded generation in every biome, with controllable draws that choose each family. Check the actual carved masks, central trail, stable sight buffer, spawn and three distinct reachable monsters. Drive the real generator across a wide seed set and verify layout and junction positions vary within a family as well as across families. Preserve the existing tests for a four-step empty branch and a longer occupied branch.
- [ ] Add a repeated-draw test for consecutive Finds in the same biome and across a biome boundary, including a prior layout matching the first deterministic fallback. Both the attempted and fallback candidates must pass the same interior and layout checks. Confirm the existing generator fails the new central-trail tests.
- [ ] Choose the family independently of biome and wave, carve clearings before the trails, and keep visual variation independent of traversability. Use the existing validation before placement. Prefer candidates that are already valid without monsters, while retaining the existing save and encounter validation for occupied long branches. Keep retries bounded and supply at least two geometrically distinct validated fallbacks for every supported size.
- [ ] Add a saved Iteration 20 perimeter fixture with no interior trail. Assert parsing and Resume leave its active map untouched. Both regular Find and the acceptance shortcut create new layouts. Restart restores the original geometry and starting encounters. Leave `parseCheckpoint`, the format versions, and save-key selection intact.
- [ ] Run `npm run typecheck` and `npm test`. Commit the generator and save-flow coverage.

## Task 3 — Verify exploration and both deployment paths

**Files** — Add `e2e/interior-trails.spec.ts`. Update `src/view/ui.ts`, `README.md`, and `scripts/verify-deployment.mjs`. Adjust earlier browser fixtures only where they assume the old generated spawn or encounter coordinates.

- [ ] Add a browser test that loads a valid Iteration 20 save, follows a new central trail after Find, and verifies Reload and Restart through the UI. Use the saved tile rows to compute movement or target fixture waypoints. Verify the camera still leaves three visible tiles ahead and the direction buttons remain usable in portrait and landscape.
- [ ] Label the release Iteration 21 and document the new layouts. Update the deployment verifier to recognize Iteration 20 on production during acceptance rollout. On Iteration 21, assert new regular and early Finds contain a through-trail, both sites keep their separate saves, and an old perimeter checkpoint still loads and Restarts. Exercise actual walks through the middle for the new generator on an integrated build.
- [ ] Run `npm run typecheck`, `npm test`, `npm run test:e2e`, `npm run build`, and `git diff --check`. Serve and verify Iteration 20 production with Iteration 21 acceptance, then Iteration 21 on both paths.
- [ ] Commit the browser coverage and release updates. Request one independent whole-branch review and resolve actionable findings before handing off for acceptance.
