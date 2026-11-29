# Iteration 19 Forest Map Pilot

Give each wave a fresh map with routes worth exploring. Forest is the first tileset and covers the entire map during the pilot.

## Terrain

Use a shared 16×16 tile format. The Forest set has walkable forest floor and dirt trails, with a small number of variants for visual variety. Trees and rocks are visibly impassable. The same terrain grid drives drawing, collision, and encounter placement. Keep the current 20–40 tile range on each axis, the 10×10 view, and the three-tile sight buffer.

Generate a connected trail and clearing network with tree clusters, rock outcrops, and some loops. Forest floor should stay quiet enough to read the Easy green monster markers on grass and trails. During acceptance, check the Warg and Thug markers against the new ground in particular.

## Waves

New Game generates a Forest map with three Slimes. After the player clears a wave, **Find more monsters** generates a different layout, places the next wave’s three monsters, and moves the hero to the new spawn. The Forest tileset is reused throughout the pilot. Frame the view around the new spawn. Save the map, spawn, wave roster, and any equipment unlock together. If Find fails to save, keep the current map and wave playable. Concurrent Find attempts commit one replacement.

Keep the existing monster budgets and advancement rules. Tile rules and art selection are separate from wave difficulty. After the pilot, add Swamp, Grass, Desert, Badlands, Cave, Dungeon, and Crypt. Each map will use one tileset, and every new wave will use a different tileset from the immediately preceding wave. Choose the tileset selection order when that content is ready.

## Reachability and dead ends

- Check connectivity using the same four cardinal moves as the player. Every walkable tile and every encounter must be reachable from the spawn. The three monsters occupy distinct walkable tiles away from the spawn.
- A dead-end branch runs from its last junction to a walkable tile with one exit. Count the movement steps from the junction to the tip. An empty branch can be up to four steps long.
- A longer branch can remain if it contains a monster. Shorten or reconnect longer branches without a monster. Evaluate that requirement using the wave’s original monster placements, so the map stays valid after the monster is defeated.
- Use bounded generation with a known-valid fallback. A rejected layout must never leave a player stuck or prevent a valid Find.

## Saves and Restart

Store the active map and the full original wave 1 map independently. Reload resumes the active map exactly, including its terrain, hero position, and defeated encounters. Restart restores the original Forest map, spawn, and three Slime placements. Keep the existing Health, Resources, XP, and equipment behavior on Restart.

Iteration 19 starts a fresh roster. Give its save format new production and acceptance keys. Older characters and adventures are incompatible with the new format. Leave older save files in browser storage so loading Iteration 19 never erases them. Show an empty roster on first launch unless an Iteration 19 save already exists.

## Approaches

Use a Forest-only procedural pilot with shared terrain roles. Art applied to the existing layout would prove sprite readability alone. Adding eight tilesets before testing one generator would leave more layouts to tune and more visual rules to reconcile at once.

## Acceptance

- Generate a broad deterministic seed set, including minimum and maximum rectangular sizes. Check reachability, placement, and the dead-end rule for every result. Include fixtures with disconnected terrain, four-step empty branches, five-step empty branches, and long branches containing an encounter.
- Clear a wave and Find a fresh Forest layout. Verify the hero spawns on a safe tile and can reach all three encounters. Reload, Run, and Restart should preserve or restore the appropriate terrain and placements.
- Check that a failed write or simultaneous Find does not replace a durable map twice or advance its award state independently.
- Start with older roster data present. Verify each URL opens a fresh roster, keeps older browser data intact, and reads and writes only its own Iteration 19 save.
- Review ground, trail, trees, rocks, and marker readability on phone portrait and landscape.
