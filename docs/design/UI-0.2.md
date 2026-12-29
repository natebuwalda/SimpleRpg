# Simple RPG 0.2 UI design specification

**Status:** Design approved on December 9, 2026. Implementation requires separate authorization.

**Baseline:** Simple RPG 0.1, with its existing game rules, character roster, and browser-local saves.

## Purpose and scope

**8-bit discipline. 16-bit presentation. Modern usability.**

Make Simple RPG feel like a lost 16-bit RPG designed with thirty years of hindsight. Give the world, characters, and monsters the strongest visual emphasis. Keep frequent actions direct, make the consequences of rules readable, and let players open supporting details when they need them.

0.2 is a presentation and interaction pass over the existing single-hero game. Preserve combat rules, progression, balance, map and encounter generation, shops, inventory, and save behavior. Existing gameplay remains available by touch, mouse, and keyboard. The [Exploration design](Exploration.md) covers the future expedition mode. The roadmap also includes four-character parties, objective-led quests across chains of maps, Crafting, and Negotiation. Quest entry through a separate interface remains a working hypothesis. The party formation study is the only party-related design work carried into this specification.

Defer new transition effects and animations. Use immediate visual and text feedback for scene changes, combat outcomes, map updates, and save status. Preserve focus and state when the screen changes.

The [retro UI research conversation](https://chatgpt.com/share/6b14397a-d9c0-83ea-9949-6a7c99143d83) and the [palette and rarity sheets](https://chatgpt.com/s/m_6b1a0bad5cf081919c4f74b333de7ee9) inform the direction. Dragon Warrior and Final Fantasy I inform the information hierarchy, Mystic Quest and Shining Force II inform battle staging, and the computer RPG references inform desktop side panels. Use Simple RPG’s own artwork, layout, and terminology.

## Visual system

### Palette and typography

Use opaque Midnight panels, restrained pixel-inspired frames, parchment text, and Steel Blue accents. Give selected controls and primary actions a Deep Ocean fill with a light label and a visible focus treatment. Save gold for gold, XP, and reward emphasis. Use the brighter text variants below where the base accents are too dim at small sizes. These values describe the approved mockups and can be adjusted where production contrast tests require it.

| Role | Color |
|---|---|
| Midnight panel / raised surface | `#141B23` / `#202B37` |
| Charcoal divider / stronger control edge | `#2B3440` / `#526479` |
| Primary / secondary text | Parchment `#E8E3D3` / light slate `#A9B5C1` |
| Muted Slate | `#66707B` for nonessential decoration and edges |
| Standard accent / selected fill / focus | Steel Blue `#6F8FB8` / Deep Ocean `#3F5F8C` / light steel `#A8C0DB` |
| Damage and danger | `#D85656` accent, `#F19898` text on dark panels |
| Recovery and positive feedback | `#74C27A` |
| Gold and XP | `#D9B45B` |
| Forest environmental accent | Moss `#5F8A4A` |
| Class Resource accents | Warrior bronze `#C88A4A`, Rogue teal `#4CB3A5`, Wizard blue `#6F8DF0`, Cleric lilac `#B8A5E6` |

Use **Georgia Bold** for the wordmark, screen titles, and prominent headings, with `"Times New Roman", serif` as fallbacks. Georgia is the approved approximation of the palette sheet lettering. Use `system-ui, sans-serif` for body text, item descriptions, labels, controls, and stats. Compact numeric displays can use tabular figures. Keep the existing **Resources** vocabulary and class-specific actions intact; color and any future glyphs reinforce class identity without renaming the mechanic.

### Grade, rarity, and Anomalous

The sprite base and silhouette convey species grade. Identify graded monsters by written grade in encounter details. Keep the existing **Boss** label for bosses, which have no assigned grade or rarity in 0.1. Item frames and labels convey rarity. For graded monsters, use the aura and written rarity separately from the body.

| Monster grade | Sprite base | Release scope |
|---|---|---|
| Easy | Green | Existing |
| Medium | Blue | Existing |
| Hard | Red | Existing |
| Very Hard | Purple | Future |
| Nightmare | Black and red | Future |

| Rarity | Treatment | Release scope |
|---|---|---|
| Common | Neutral frame / no monster aura | Existing |
| Rare | Blue `#529BFF` frame or aura, written label | Existing |
| Epic | Purple `#9A63D8` frame or aura, written label; a distinct item-frame corner; light purple `#D4B1F2` for small text | Existing |
| Legendary | Warm orange `#E39A3B`, decorative corners and label | Future reference |
| Mythic | Red `#EF404B`, double frame, crest, and label | Future reference |

Anomalous is an independent property for altered rules. The approved future sample is a broken four-sided overlay with pale mint `#83E4C6`, spectral blue `#A9B8ED`, lavender `#D1B6EE`, and asymmetric corner fragments. It supplements the base frame; a Mythic Anomalous item reads as both. Use an explicit Anomalous label. Keep future examples as static design fixtures. Very Hard and Nightmare enemies, Legendary and Mythic drops, Anomalous mechanics, and party management are outside the 0.2 gameplay scope.

Keep a blue Medium sprite distinguishable from a Rare aura and a red Hard or black-and-red Nightmare sprite distinguishable from a Mythic aura. Separate health loss, danger, and rarity through placement, labels, and shapes. Match the approved item-type silhouettes: sword for weapons, shield for armor. Give selection and focus cues their own treatment, separate from item rarity.

## Responsive composition

Design the three compositions together. Keep shared UI regions and equivalent actions across layouts, with one game state. Select a composition by available space. Keep information accessible at all widths even when one layout can display it by default.

| Composition | Design target (CSS px) | Exploration | Combat |
|---|---:|---|---|
| Portrait | 360 × 640 | Hero status above the map; objective and nearby actions with thumb-accessible movement below | Status and encounter first, stage and current turn next, commands within easy reach |
| Compact landscape | 640 × 360 | Map on the left; status, objective, and movement on the right | Stage and current turn on the left; status and commands on the right |
| Desktop | 1280 × 720 | Character, world, and context in three regions | Character, battle stage and current turn, and commands/details in three regions |

Also test 320 px widths, 768 × 1024 tablets, and 1920 × 1080 desktop. Center and constrain large layouts. Derive breakpoints from fit and check split-screen, zoom, safe areas, short viewport heights, and mobile browser chrome. The mockup dimensions are test targets. Preserve map geometry and state, current combat resolution, drafts, selections, and focus across orientation changes.

**Exploration.** Keep the biome, wave, remaining encounters or next objective, nearby interaction, and hero Health visible by default. Preserve discrete directional control and existing arrow/WASD movement. Use the quieter Forest treatment with darker blocker tiles, warmer trails, and a small marker beneath encounter sprites. The map stays the dominant surface. Keep movement, boss gate and save status, and any immediate action reachable without opening Map details. Map Details uses the same disclosure marker and whole-row toggle as Items, Monsters, and Character, with a folded-map icon before the label. Expanded details can scroll; closing returns focus and view to the toggle.

**Combat.** Keep both combatants’ Health, applicable Resources, enemy identity, significant status effects, the upcoming boss tell, and available commands legible in the default view. Support the real command set, including gear and item actions, costs, amount inputs, and follow-up choices. Preserve readable reasons for unavailable actions. Keep the **current turn** visible in every layout. It reports what each side did, what changed, and why, such as attack successes less defense and Guarded absorption. Use actual engine values. Put individual dice under **Roll details** and the full current-encounter history under **Combat log**, including on desktop. Opening either disclosure leaves the current turn available. Use text and visible focus and keep inspection usable without hover. Favor immediate feedback for repeated fights.

**Stage and pixel art.** The existing map uses a 10 × 10 tile camera and 16 × 16 tiles. Hero battle art is 32 × 32, ordinary enemy battle art is 40 × 40, and bosses reach 64 × 64. Prefer nearest-neighbor, integer art scaling where practical, and fluid sizing for the DOM around the scene. The **192 × 112 logical pixel** battle-stage mockup fit four heroes and four ordinary monsters, or four heroes and a large boss with two ordinary monsters, at 1× in portrait and compact landscape and 2× on desktop. Treat that as the staging baseline. Test crops, sprite grounding, and grouping while preserving proportions. The stage-fit result authorizes no changes to combat participants or encounter rules.

## Approved interaction flows

| Area | Design decision |
|---|---|
| Equipment | Use the same rarity and item icons throughout. Show equipped and candidate items, slot, bonuses, and granted actions. Lead with actions gained or lost, then effective stat changes and drawbacks. Show “No stat changes” when appropriate and provide full before/after stats on demand. Preview stays separate from Equip. |
| Shop | Keep gold on hand, selected price, projected balance, and exact affordability shortfall visible. Label sold stock. Reuse the item frame, icon, and equipment comparison with “If equipped.” Purchases enter the bag and retain the equipped loadout. Sell applies to unequipped copies and reports proceeds. |
| Victory → map | Show the final turn and reward with **Return to map**. Resume at the pre-battle tile, with the new objective or boss gate state immediately clear. Keep gear changes and skill spending optional and available afterward. |
| Defeat and Restart | Offer **Restart adventure** and **Return to characters**. Explain that Restart returns the character to the original Wave 1 map and spawn with full Health and restored encounters, retaining earned level, XP, skill progression, gear, bag, and gold. The roster identifies a defeated character and offers Restart in place of Resume. |
| Save recovery | Keep the pending action and **Retry save** together. A pending victory may be taken back to the map with an explicit warning; a newly earned boss unlock stays sealed until the write succeeds. Retry commits the existing result once and preserves position. Preserve the current restrictions for transactional actions, stale saves, read-only sessions, and confirming departure with unsaved progress. |
| Roster and creation | Give each slot a class silhouette, name, level, and location or defeated state. Expose Resume or Restart directly for the selected character. Put additional stats and deletion under Character details; require explicit confirmation to delete. Keep the ten-slot roster, four existing classes, and Attributes → Skills → Review creation flow. The starting build updates during allocation and includes starter equipment when a class is selected. Back preserves the draft. Preserve existing allocation, class, and save requirements. |

Review labels in the **Palette in context** study correspond to the approved work: *Exploration and combat*, *Equipment*, *Shop*, *Victory and recovery*, *Character roster*, and *Four-hero stage*. Example monsters, loot, names, stats, and positions illustrate layout. Production uses actual game state.

## Implementation constraints

- Reuse the same hero HUD, character sheet, world viewport, battle stage, encounter details, command menu, turn result, item preview, and dialogs across the three compositions.
- Keep the rules and save transactions as the source of truth. The 0.1 DOM renderer in [ui.ts](../../src/view/ui.ts) replaces substantial markup when state changes. Use stable regions or explicitly restore focus, drafts, disclosures, and scroll when elements have to be replaced.
- The current [Phaser scene](../../src/view/GameScene.ts) shares a fixed square render surface between exploration and battle. Keep the world camera and battle-stage composition independent so new stage framing leaves the 0.1 world geometry intact. Preserve existing art assets and renderer responsibilities where they fit.
- [Battle state](../../src/game/types.ts) currently exposes the latest turn. A full log needs encounter history captured from resolved turn events. Keep UI history owned by the active encounter, outside the persistent save format unless a future design explicitly changes that contract.
- Use semantic controls and match focus order to the on-screen reading order. Aim for 44 × 44 CSS px on main touch controls, preserve visible focus, provide keyboard access and status announcements, and use readable contrast without relying on color alone.

## Open before implementation

| Decision | Recommended starting point |
|---|---|
| First implementation slice | Begin with shared visual tokens, responsive regions, and the Forest exploration/combat loop. Then carry the same components into shops, equipment, roster, and remaining 0.1 states. Confirm the slice before coding. |
| Combat history lifetime and grouping | Keep history in the active encounter and through its victory or defeat summary. Decide whether full history follows the player back to the map, including after Run, which has no victory or defeat summary. Decide how opening Prepare and a partial turn awaiting a follow-up appear in the log. Preserve the event order and record each outcome once. |
| Dense combat and responsive fit | Establish breakpoints and stage sizing from measured content. At the primary targets, test the current turn and next usable command in view together with details closed. Keep both available while inspecting optional details. At extreme widths, heights, or zoom, let the interface reflow or scroll without clipping controls. Confirm whether a reserved or pinned action area improves the busy short-landscape case before choosing it. |
| Art and polish budget | Use existing sprites and the approved Forest readability pass as the starting point. Confirm which additional static biome accents, battle backgrounds, portraits, or sprite redraws belong in the first release slice. |
| Input and icon coverage | Map details dismissal and directional movement are settled. Combat shortcuts, destination clicking, controller support, additional class glyphs, and the final inventory icon set still need decisions. Keep input additions separate from changes to movement or combat behavior. |
| Remaining states and regressions | Apply the approved vocabulary to long lists, empty and full inventories, trapped chests, level-up, legacy skill respec, unavailable storage, stale tabs, and the distinct deployment save environments. These are follow-through checks, including states outside the approved mockup scenarios. |

### Acceptance checks

1. Compare controlled fights and map actions with 0.1. Check ties, Guarded absorption, skipped actions, Resources, amount-based actions, reward attribution, and save retries without duplicate awards.
2. Use disposable saves to check compatible resume, defeat, restart, and legacy skill respec. Confirm the existing save protections and deployment separation.
3. Verify all three compositions at the target sizes and on real touch and keyboard input. Test orientation during combat, shop selection, and an open disclosure. Check that movement and the next combat action remain reachable, and that focus returns after closing details.
4. Verify sprite integrity, meaningful text and control contrast, rarity cues without color, readable build and purchase previews, and low-friction repeated play. Use static fixtures to test future grade and rarity combinations.

The mockups validate the design direction and selected prototype interactions. Production regression, accessibility, and real-device verification remain part of implementation.
