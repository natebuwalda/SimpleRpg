# Iteration 21 exploration side paths

This design extends the [interior trail layouts](./2026-11-29-iteration-21-interior-trails-design.md) already on acceptance. The cross, offset loop, and spiral remain the starting layouts.

## Exploration

After planning the main trails, choose a target of one to three side paths. Pick attachment points along existing trails and carve each path into unoccupied terrain. Paths can run straight or turn. Aim for three to nine steps where space allows, with distinctly longer paths appearing on some maps. Use bounded attempts and keep the number that fits. Leave the blocking border intact.

A side path may end in a small 3×3 room if there is space. Give each side path and its room a single connection to the existing network. Keep new branches clear of other walkable tiles so they do not accidentally create extra doors or cut through another trail. If a room does not fit, keep the trail when it is valid on its own.

The same three monsters can spawn on any walkable ground, including side paths and rooms. Some rooms can be empty. Keep all three Slimes in the Wave 1 tutorial and use the existing wave budgets and rewards elsewhere.

## Validation and saves

Build and validate the main trail network first. Apply the existing empty-dead-end rule to that network. Side paths can end empty after more than four steps. Validate the completed map for cardinal reachability, safe spawn and monster placement, the blocking border, and a different collision mask from the preceding map. Keep the main through-trail and alternative routes intact. Use existing floor, path, and blocker tile codes for the added terrain.

Save the exact carved map using the existing world and checkpoint formats. Loading a map checks connectivity and valid placement. The main-trail dead-end rule is checked during generation, before optional carving. An older client would reject some new empty branches, so write a new v18 roster key on each site. Read the first available roster in v18, v17, then v16 order. If that roster is unreadable, use the existing recovery flow. Reset confirmation applies to the exact save key and bytes the player reviewed. Copy forward through the existing save lock on a successful write and preserve the older source bytes. Resume and Restart restore their existing saved maps exactly. New Game and either Find can generate optional paths.

## Approaches

Carve side paths after generating the main network. This preserves the tested path families and gives side paths their own length rules. Integrating branches into each family separately would repeat space checks and tie exploration variation to the main shape. Storing branch metadata would let the loader enforce the main-trail length rule on saved maps and would add a second representation of the carved terrain. Keep the saved tile rows as the map’s source of truth.

## Acceptance

- Across seeds and all three trail families, check varied branch counts, lengths, turns, and optional rooms. Verify narrow maps and repeated random draws finish, and each successful branch has one attachment.
- Find a branch longer than four steps with no monster. Walk to its end and back, reload while on the branch, and verify the exact map and position survive. Verify paths and rooms can both receive one of the existing monsters.
- Verify saved Iteration 20 and 21 maps continue to load, both sites keep their own roster, and a failed first save leaves the previous roster usable. Confirm Restart restores the original tutorial map.
