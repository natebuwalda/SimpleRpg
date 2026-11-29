# Class walk sprites

The enlarged ImageGen artwork is stored here. The game-size atlases are in `public/sprites/classes/` under the class IDs `warrior`, `wizard`, `rogue`, and `cleric`.

Each transparent PNG is 64×32 pixels with eight 16×16 frames. Phaser can slice it with a frame width and height of 16 and zero margin or spacing. Load the atlas from `sprites/classes/<class-id>.png` relative to the app’s base URL.

| Facing | Pose A | Pose B |
|---|---:|---:|
| Down | 0 | 4 |
| Left | 1 | 5 |
| Right | 2 | 6 |
| Up | 3 | 7 |

Center the frame horizontally within the tile. The last drawable row is one pixel above the bottom edge. Keep the frames at native size or use nearest-neighbor filtering when enlarging them.

The 32×32 battle sprites use the same class IDs followed by `-battle.png`. Each PNG is a single right-facing pose exported from the enlarged artwork. Center it at x=44 with the bottom edge at y=112 on the battle stage.

## Forest terrain

The enlarged Forest source is in `terrain/forest-source.png`. The game loads `sprites/terrain/forest.png` relative to its base URL. The 64×32 atlas holds eight opaque 16×16 cells with no margins or spacing. Codes follow row-major order.

| Codes | Terrain | Movement |
|---|---|---|
| 0–1 | Forest floor | Walkable |
| 2–3 | Dirt trail | Walkable |
| 4–5 | Trees | Blocked |
| 6–7 | Rocks | Blocked |

## Biome terrain

Swamp, Grass, Desert, Badlands, Cave, Dungeon, and Crypt use the same frame order and dimensions. Their opaque atlases are `public/sprites/terrain/<biome>.png`, and their enlarged ImageGen source sheets are `terrain/<biome>-source.png`.

The built-in image generator drew each atlas as a top-down 8-bit, four-column by two-row sheet. Each prompt asked for quiet flat ground, an easy-to-read trail, two pairs of blockers with distinct silhouettes, coarse shapes designed for 16×16 cells, and no spacing between frames. Swamp features dark water and reeds, Grass uses shrubs and hedges, Desert uses boulders and cactus, Badlands uses rock spires and cliffs, Cave uses chasms and formations, Dungeon uses walls and grates, and Crypt uses gravestones and sarcophagi. The exports use center sampling and a constrained palette.
