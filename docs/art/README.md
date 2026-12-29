# Class sprites

Runtime PNGs live in `public/sprites/classes/`. Use the specialization ID when chosen and the creation class ID otherwise. Champion and Berserker ship with Iteration 36. The [Spellsword and Guardian files](warrior-paths/) are references for Iterations 41 and 42 and stay outside the public build until those paths are playable.

| File | Format |
|---|---|
| `<id>-portrait.png` | 128×128 transparent portrait |
| `<id>.png` | 128×64 transparent atlas with eight 32×32 frames, no gutters |
| `<id>-battle.png` | Right-facing transparent sprite, 64×64 for the four original heroes, 128×128 for advanced paths |

Iteration 38 includes portraits, two-stride walking atlases and revision 2 combat sprites for Hierophant, Paladin, Priest and Cultist. The base Cleric retains its original artwork.

Iteration 39 adds Master Thief (`masterThief`), Archer (`archer`), Scout (`scout`) and Assassin (`assassin`) under `public/sprites/classes`. Each has a 128×64 walking atlas (`<id>.png`), a 128×128 portrait (`<id>-portrait.png`) and a 128×128 combat sprite (`<id>-battle.png`). The thirteenth asset, `scout-wolf-battle.png` (128×128), replaces only the Scout’s battle sprite in Wolf Form. The Scout keeps the human portrait and walking atlas. The base Rogue retains its original artwork.

Walking frames use this order in both rows.

| Facing | Pose A | Pose B |
|---|---:|---:|
| Down | 0 | 4 |
| Left | 1 | 5 |
| Right | 2 | 6 |
| Up | 3 | 7 |

Warrior path walk frames end on row 29, counting from zero. Combat art keeps the original 32×32 stage footprint. The original hero's foot line is 62 pixels from the top at 2× render scale. The new art uses 124 pixels at 4×. The battle camera doubles the render density for a path hero, while both Adventure and Explore draw their 32×32 map frames into 64×64 tiles on a 640×640 canvas. Map markers use a dark edge and a single solid rarity rim.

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
