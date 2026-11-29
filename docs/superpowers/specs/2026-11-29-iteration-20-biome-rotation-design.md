# Iteration 20 biome rotation

## Player experience

Wave 1 is the tutorial. New Game and Restart open in Forest with three Slimes. Once the player clears that wave, **Find more monsters** takes them to the first biome in their adventure’s shuffled rotation.

| Waves | Tileset |
|---|---|
| 1 | Forest tutorial |
| 2–4 | First biome in the rotation |
| 5–7 | Second biome in the rotation |
| 8–10 | Third biome in the rotation |
| 11 onward | Advance the rotation every three waves |

Shuffle Forest, Swamp, Grass, Desert, Badlands, Cave, Dungeon, and Crypt once per adventure. The first block after the tutorial uses a biome other than Forest. Forest can appear later in the same cycle. Use each biome once before looping through the same order. Reload and Restart keep the adventure’s order. Characters have independent rotations.

Each Find still generates a different walkable layout and moves the hero to its spawn. Each map uses one tileset throughout. The switch changes overworld terrain. Current wave budgets, monster families, combat rules, and rewards apply across all biomes.

## Acceptance shortcut

From Wave 2 onward, the acceptance build offers **Find in next biome** alongside **Find more monsters** once the current wave is cleared and another wave is available. It generates the next wave in the next biome in the adventure’s shuffled order. That wave starts a new three-wave block. At a normal boundary, either button advances to the same biome. An imported Forest adventure without an assigned rotation can use the shortcut to start its rotation early.

The shortcut advances exactly one wave with the standard encounter budget and save rules. It commits the map and adjusted rotation together. Reload keeps that state, and Restart restores the tutorial and starts the regular three-wave schedule from Wave 2 using the saved order. Gate the control and its command on the acceptance build configuration. Production uses the regular schedule.

## Terrain

Use one generator and one validation path for all eight biomes. Keep the 16×16 tiles, independently sized 20–40 tile axes, 10×10 view, and three-tile sight buffer. Every walkable tile and encounter is reachable from the spawn. Empty terminal branches are at most four steps long. The original encounter placement continues to validate a longer branch after its monster is defeated.

Retain the Forest artwork. Add seven original pixel-art atlases with the same eight frame roles. Codes 0–1 are walkable ground, 2–3 are walkable trails, and 4–7 are blockers. Use shape and contrast to distinguish blockers from walkable tiles. Swamp can use marsh banks and dark water, Grass can use meadow and hedges, Desert can use sand and boulders, Badlands can use clay and mesas, Cave can use stone and chasms, Dungeon can use masonry and walls, and Crypt can use flagstones and tombs. These motifs are starting points for the art pass. Review small hero and monster markers against each palette on phone-sized screens.

## Saves and existing adventures

Persist the active map, original Forest tutorial map, and rotation together. A successful Find saves the new layout, spawn, wave, roster, and any gear unlock in one transaction. Failed writes leave the current map and rotation intact. Concurrent Find requests can commit only one advance.

Carry Iteration 19 rosters forward through a versioned upgrade with separate production and acceptance save keys. Keep the existing durable roster readable until the new copy is written successfully. Older clients continue writing their own versioned keys. Retain the original bytes and preserve each slot’s build, progress, equipment, resources, defeat status, current layout, and starting map.

An imported adventure already past Wave 1 keeps its current Forest map and uses Forest for the rest of its current three-wave block. It uses the first entry of its shuffled order at the next block boundary. For example, a Wave 7 save uses entry 1 at Wave 8 and entry 2 at Wave 11. The first entry uses a biome other than Forest. Save the order and its starting wave when that Find commits. If the player Restarts before the rotation exists, the first post-tutorial Find assigns it. If the player Restarts after it exists, Wave 2 begins from the first entry of the saved order. An imported Wave 1 adventure follows the new schedule from Wave 2.

## Approaches

A fixed order makes playtests easier to compare. A per-adventure shuffle adds variety across characters while keeping the route stable through reloads and Restart. Use the shuffled order. Giving each biome its own generator would create greater layout variety and require separate validation and tuning. Share the proven generator for this iteration.

## Acceptance

- Verify Forest and the three Slimes on Wave 1. Verify Wave 2 opens in another biome and Waves 2–4, 5–7, and 8–10 each share a tileset with fresh layouts.
- Exercise all eight biomes through the entire rotation and its wrap. Verify maps stay reachable, blocker codes match artwork, and marker silhouettes read on walkable terrain in portrait and landscape.
- Reload within a block and across a boundary. Restart and verify the exact original Forest map and the same post-tutorial order.
- Load Iteration 19 saves from Wave 1, mid-block, and the last wave of a block. Verify that adoption occurs on the intended wave and that the source saves and the other site’s saves remain intact.
- Simulate a failed or concurrent Find at a biome boundary. Verify the durable map and rotation change together exactly once.
- Verify the shortcut appears on acceptance after clearing Wave 2, advances one wave into the next biome, and can cycle through the shuffled order. Check reload, Restart, and failure handling after an early switch. Verify production neither renders nor accepts the shortcut and that regular Find follows the normal schedule on both builds.
