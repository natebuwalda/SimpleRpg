# Iteration 24 shops

Give players somewhere to spend gold, sell spare gear, and find equipment worth using. Shops are discovered on the overworld. Each type has a recognizable location so players learn where to look.

## Appearances and placement

| Shop | When it appears | Where to find it |
| --- | --- | --- |
| General Store | First map of each biome block, starting on Wave 2. The acceptance shortcut counts as starting a biome block. | In the starting room, within a short walk of the spawn. |
| Traveling Salesperson | Independent 20% chance per map from Wave 2 onward. | At or near an intersection where trails meet. |
| Black Market | Exactly once on a uniformly chosen wave from 2 through 5, inclusive. Independent 5% chance per map from Wave 6 onward. | At the end of a side path. Use the terminal room when present. |

Wave 1 remains the Forest tutorial with three Slimes. One shop of each type can appear on a map, and different types can coexist. Choose and save the early Black Market wave once per adventure run. If a Black Market map has no suitable spur, carve a short connected side path for it. Reserve distinct, reachable tiles for merchants before placing monsters. Keep the main routes traversable. Show shop markers as the player explores and allow interaction from the shop tile or a neighboring tile.

## Stock and prices

| Shop | Stock per appearance |
| --- | --- |
| General Store | Four Common pieces. Each of the two slots gets one single-Attribute option and one hybrid. |
| Traveling Salesperson | Three pieces using the wave's existing rarity odds. One offer has a 25% discount. |
| Black Market | Three affixed pieces. Two are Rare. The third is Rare with a 25% chance of being Epic. |

Each offer has one copy. Stock rolls once when a map is generated. The selection, discounted offer, and sold-out state persist through reopening and reload. All offers use the wave's base item tier, ceil(wave / 4). Affix rules match loot, including unique affixes within an Epic. An exhausted shop still buys spare gear.

Multiply the following prices by item tier.

| Rarity | Sell price at Tier 1 | Regular buy price at Tier 1 |
| --- | ---: | ---: |
| Common | 2 gold | 6 gold |
| Rare | 4 gold | 12 gold |
| Epic | 6 gold | 18 gold |

Round the Traveling Salesperson discount down to whole gold. Every purchase price has a floor of the item's sell price plus 1 gold. Sell prices are identical across shops.

Purchases go into the character's bag. Shops buy unequipped gear only, one copy at a time. A sold copy disappears immediately and never becomes shop stock. Make gold, bag quantities, and remaining stock one save transaction. A failed write leaves the prior trade state available for retry. A stale tab cannot spend the same gold or sell the same copy again.

## Overworld art and shop scene

Use three distinct 16 × 16 pixel-art markers on the existing biome tiles. Give the General Store a striped awning, the Traveling Salesperson a pack cart, and the Black Market a hooded stall or shaded doorway. Distinguish the silhouettes so they remain recognizable across biomes. When a shop is within reach, name it in the interaction control.

Use a dedicated shop screen in the existing game shell. It has its own merchant heading and Buy and Sell views, with enough room for a full-width item preview on a phone. Return the player to the same overworld tile on exit. Left-facing shopkeeper sprites would be an option for a battle-stage presentation if we choose that direction.

## Shop interface

Open the shop from exploration beside its marker. Show the merchant type, current gold, a way to switch between selling and buying, and the price or proceeds for the selected item. Provide a full-width preview showing tier, rarity, Attribute bonuses, affix actions, costs, and durations. Show sold-out and unaffordable offers clearly. Leaving the shop returns to the same tile.

## Existing adventures and scope

Preserve saved maps, encounters, progression, gear, and gold. Existing maps gain shops when the player next generates a map. An existing run with a future eligible wave in the Wave 2–5 window receives one early Black Market schedule drawn from those remaining waves. An existing run past that window uses the Wave 6+ appearance rule on future eligible maps. Restart retains gold and gear, resets the tutorial map, and chooses a new early Black Market wave.

This iteration trades gear only. Consumables are for the following iteration, with an initial target of roughly half the corresponding gear buy and sell prices.
