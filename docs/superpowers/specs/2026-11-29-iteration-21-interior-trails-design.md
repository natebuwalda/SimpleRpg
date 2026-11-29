# Iteration 21 interior trail layouts

## Player experience

Generate maps with routes through the middle and noticeably different trail shapes. The current generator connects four corner clearings around a rectangular ring. Select from three families for new maps, with variation in the location of trails and clearings within each family.

| Family | What the player explores |
|---|---|
| Cross | Two trails meet at an interior clearing. Arms connect to other clearings, and longer routes serve an encounter or connect back into the network. |
| Offset loop | An outer loop bends or steps inward. A trail cuts across the interior and gives the player a shorter route between two points on the loop. |
| Spiral | An outer approach bends inward around a clearing. The inner end reconnects to a different trail, giving the player a way out without retracing the entire spiral. |

New maps always have a through-route that connects two points outside the central third of their playable area by way of that central region. The route’s position can vary. Use each family across all eight biomes. Layout selection is independent of the current biome and monster budget. Each Find generates a different walkable layout from the previous map, including within the same biome.

## Geometry and encounters

Keep the shared 16×16 tiles, independent 20–40 tile axes, 10×10 view, three-tile sight buffer, and blocking perimeter. Use the existing terrain codes for floor, trails, and blockers. Vary the positions of junctions, bends, and clearings, and let tighter rectangles use shorter versions of the same patterns.

Every walkable tile and monster must be reachable from the spawn by cardinal steps. Empty terminal branches remain at most four steps long. If a layout uses a longer terminal branch, give it a monster and count that original placement even after defeat. Keep generation bounded and provide validated fallback layouts that differ in their walkable geometry.

Keep clearing placement separate from trail routing so a future boss iteration can designate a clearing and its entrances. All clearings use ordinary exploration and encounters in this iteration.

## Saves and wave flow

Reuse the current save format. Resume restores the exact saved map. Restart restores the exact saved tutorial map that character began with. New characters start in a newly generated Forest with three Slimes. Find creates a map using the new layouts and uses the current three-wave biome rotation. The acceptance shortcut uses the same generator. Keep map, spawn, encounters, and biome rotation in the existing locked Find transaction.

## Approaches

Use a small set of trail patterns with randomized segments. Each family can be checked for a recognizable route and a useful interior connection on both square and rectangular maps. A free-form network of randomly connected clearings could yield more variation, with less control over the recognizable shapes in this iteration. Extending only the original perimeter ring with a central shortcut would improve traversal and offer limited variation from one map to the next.

## Acceptance

- Generate each family on 20×20, 20×40, 40×20, and 40×40 maps. Verify a connected route through the center and check that each family has its intended shape. For the offset loop, verify the interior route shortens a trip. For the spiral, verify the reconnect provides a second way out of its inner area.
- Across seeded waves and every biome, verify the generator uses all three families, varies their walkable masks, and preserves spawn, sight buffer, reachability, and the empty-branch limit. Repeated random draws still terminate and yield different consecutive masks.
- Follow a new route on the acceptance site. Clear or bypass a fight using another route where available, then test Find, reload, and Restart. Resume an Iteration 20 save and verify its current map survives while its next Find uses the new generator.
