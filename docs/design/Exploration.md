# Simple RPG Exploration design

**Status.** The design of the first playable slice is approved and ready for implementation planning. The Exploration Overview, Fernwood Trail flow, and Expedition Summary are the approved design references.

## Purpose and scope

Exploration gives players a reason to invest in Evasion, Willpower, and dedicated gear. A region is explored through a compact chain of discoveries. The route presents choices about which encounters are worth facing. Entering an encounter opens an overworld map for that encounter.

The first version uses one character as expedition leader. That character handles scouting and exploration defense and fights on encounter maps using the existing movement and combat rules. A future party can specialize for Exploration. Party selection and contributions from other characters are deferred, along with a continuous world map, Crafting, Negotiation, and playable quest chains.

In future combat design, Evasion will be the skill used to defend against area-of-effect attacks. This is a roadmap role. The first Exploration version uses Evasion for opposed scouting and preserves the existing combat defense rules.

## Game modes

After choosing a character, the player chooses **New Adventure** or **Resume Adventure**, as appropriate for that character's saved Adventure, or **Explore**. Adventure is the existing Waves mode. Explore opens the Exploration Overview for the selected character. An expedition does not require an Adventure in progress.

Adventure and Exploration advance the same character. Level, XP, skill investments, gold, and gear ownership are shared. Rewards earned in either mode are available to that character in the other mode, subject to item use. For example, an Exploration kit belongs to the character and provides Fortitude when equipped for Exploration. Future Crafting and Negotiation modes will also contribute to the same character's progression.

Adventure and Exploration each track the character's current Health and Resources separately. Damage, healing, Resource gains, and Resource spending apply only to the active mode. Resuming a mode uses that mode's saved values. Fortitude belongs to the expedition.

Every new expedition starts the leader at full Health and the character class's normal starting Resources, including when the previous expedition ended in defeat.

## Approved rules

| Element | Role |
| --- | --- |
| Cunning + Evasion | The leader's scouting attack, opposed by the encounter's Defense. A winning margin reduces the encounter's Health and helps the leader get past encounters they would rather skip. |
| Resistance + Willpower | The leader's exploration defense against encounter pressure. Pressure that gets through reduces Fortitude. |
| Scouting roll order | The encounter rolls first, then the player rolls. Evaluate the result after both sides roll so reducing both pools to zero in the same exchange remains a player win. |
| Unresolved scouting | Resolve one opposed exchange per action. If both pools remain above zero, the player can scout again. When neither pool changes, show that result and leave **Scout again** and **Retreat** available. |
| Fortitude | A pool carried across the expedition. The equipped Exploration kit provides its base and the leader's Willpower adds a modest bonus. Resistance contributes to the defense roll. |
| Encounter Health reaches zero before Fortitude or in the same exchange | The leader wins the scouting exchange and can bypass the encounter or choose to enter it. Inspection previews the opportunity or reward. Bypassed encounters remain inspectable. Bypassing yields no loot. |
| Fortitude reaches zero while the encounter still has Health | This becomes the final encounter in the chain. It opens one required overworld map populated with monsters. The leader earns the encounter reward by clearing the map. |

### Revisits and the final node

The player can enter an earlier bypassed node while the expedition is active and the leader has Fortitude remaining. Clearing a revisited map returns the player to the same point on the route with the leader's resulting Health and Resources and the expedition's current Fortitude. Earlier nodes become unavailable once the expedition ends.

When the final node is eligible for bypass under the scouting rules, warn the player before committing that bypassing it will end the expedition and close earlier nodes. Confirming the bypass opens the Expedition Summary. Clearing the final node also ends the expedition, so any earlier visits must happen first.

## Exploration Overview

Open on the Exploration Overview before starting a route. Show the expedition leader, equipped kit, and starting Fortitude once. List Easy, Medium, and Hard with the biome and maximum number of encounters for each. Display the count as **Up to N encounters** because Fortitude can run out before the route reaches its maximum.

The player chooses the expedition difficulty here. Each difficulty defines a range of route lengths with at least two nodes. Randomly choose the route length within that range. Very Hard and Nightmare can use the same structure when added later.

| Difficulty | Biome | Example max encounters in the mockup | Kit reward tier |
| --- | --- | --- | --- |
| Easy | Forest | 2 | Tier 2 |
| Medium | Swamp | 3 | Tier 3 |
| Hard | Badlands | 4 | Tier 4 |

### First playable slice

Easy opens Fernwood Trail as a two-node route and supports the full flow from route discovery to the Expedition Summary. The summary returns to the Exploration Overview. Medium and Hard appear as previews in this slice. Their biome assignments and encounter caps are illustrative values for review.

### Iteration 31 expansion

| Difficulty | Route | Biome | Encounters | Finished kit |
| --- | --- | --- | --- | --- |
| Easy | Fernwood Trail | Forest | 2 | Tier 2 at Moss Hollow |
| Medium | Reedwater Reach | Swamp | 2–3 | Tier 3 at the planned final node |
| Hard | Redstone Pass | Badlands | 2–4 | Tier 4 at the planned final node |

Medium and Hard use authored maps in their respective biomes and the existing scouting rules and Effective Wave curve. Choose the route length uniformly from its range. Keep the first and final nodes fixed within each route. Shorter draws omit intermediate nodes. Navigation still determines the planned final Wave. If Fortitude runs out early, the required encounter keeps its advertised reward. An early required map does not inherit the kit from the planned final node.

Start playtesting with one guaranteed material on the first Medium or Hard map. Give each intermediate map an independent 50% chance to offer one material. Draw the family with equal odds and use Tier 2 on Medium and Tier 3 on Hard. The planned final map awards the finished kit. Preview rewards before commitment and grant them on a full map clear. Easy retains the released Fernwood rewards and existing saved offers retain their original promises. Quest leads remain placeholders.

Keep each difficulty’s preview stable when the player backs out, switches difficulty, or reloads. Starting any expedition clears the other outstanding previews and establishes one active route for the character. Returning after a partial run resumes that route.

List owned kits and their Fortitude on the Overview, route preview, and active route. The player can equip any owned kit from these screens when no fight or final bypass confirmation is pending. A new expedition starts at the equipped kit’s full Fortitude. During an expedition, changing kits recalculates the maximum and caps current Fortitude at the new maximum. An upgrade leaves current Fortitude unchanged, and zero Fortitude stays zero.

Display **Craft** under Combat and **Technique** under Subterfuge. Give both the **Unused** label wherever skills are shown. Treat them as display-only until Crafting has a playable recipe. They carry no rating or allocation control and use none of the skill point budget.

Set the game header to **Iteration 31**. Keep Very Hard, Nightmare, Fortitude potions, playable quest chains, Crafting, and party mechanics deferred.

## Discovery and Effective Wave

Roll **Cunning + Navigation** once when generating a route. The number of successes sets the planned final node's **Effective Wave**, subject to the minimum needed for the route curve. Navigation is an investable Lore skill and has no gameplay effect in Adventure in the first version. Describe it during character creation and advancement as **Exploration: helps discover higher-Wave expeditions.** Evasion is used in the later scouting exchanges.

Existing characters start with **0 Navigation** and keep their current skill allocations. Navigation gives Lore five skills while Combat and Subterfuge have four each.

Show the generated route length and planned final Effective Wave before the player commits. Backing out of the preview preserves the generated offer, so reopening it shows the same route.

### Effective Wave curve

Anchor the first node at Wave 2 and set the final node to the discovery successes, floored at Wave 2. For `N` nodes and a final Wave `W`, distribute the `W − 2` Wave points across the gaps. Working backward from the final node, weight the gaps `1, 2, …, N − 1`. A gap's exact share is `(W − 2) × weight ÷ [N × (N − 1) / 2]`. Round each share down and assign leftover points to gaps with the largest fractional remainders, breaking ties toward the start of the route. Subtract these gaps in order from the final Wave to get each previous node. This keeps the backward decreases nondecreasing after rounding. Small Wave ranges can produce repeated values.

For example, eight successes and four nodes give backward gaps of 1, 2, and 3, producing **Wave 2 → Wave 5 → Wave 7 → Wave 8**. Four successes and four nodes give **Wave 2 → Wave 3 → Wave 4 → Wave 4**.

Each node keeps its assigned Effective Wave for monster content and ordinary rewards. If Fortitude runs out at the Wave 5 node in the example, that node becomes the required finale with its Wave 5 content and rewards. Kit reward tiers still come from the selected expedition difficulty.

## Fernwood Trail walkthrough

1. **Choose Easy on the Overview.** Start Fernwood Trail with Gerrin as leader and Kit (Tier 1) equipped. The example starts at 3 / 3 Fortitude from 2 kit Fortitude and 1 from Willpower.
2. **Scout Moss Hollow.** The encounter rolls first. The leader's defense lets 2 pressure through, leaving 1 / 3 Fortitude. The Exploration roll wins 4 to 1, reducing encounter Health from 3 to 0. Show both results and make the bypass available.
3. **Inspect, then bypass.** Inspect previews Kit (Tier 2) as the reward for clearing Moss Hollow. The player may enter to pursue it or bypass and continue. The approved walkthrough bypasses the encounter, keeps it inspectable on the route, and carries 1 / 3 Fortitude forward.
4. **Scout Briar Crossing.** The leader loses the remaining 1 Fortitude and reduces encounter Health from 5 to 4. Mark Briar Crossing as the final, required encounter and give the player an explicit action to enter its map.
5. **Clear the map and show rewards.** Gerrin defeats both monsters in the sample map. Pay out after the full clear. The mockup shows 12 gold, Trailguard Armor, Ironwood as a material placeholder, and Missing Courier as a quest lead placeholder.

The walkthrough's rolls, names, stats, map layout, monster roster, and loot are illustrative. The mockup's direct defeat buttons stand in for ordinary map movement and combat. **Back to Overview** resets the mockup for another walkthrough.

## Rewards

Award XP, gold, and normal drops as each monster is defeated, using the node's Effective Wave. Kits and other map-clear rewards are earned only after all monsters on that encounter map are defeated. The Expedition Summary includes both sources of earned rewards. Materials and quest leads are display-only placeholders in the first version. Materials could eventually feed Crafting for kits, weapons, and armor. Quest leads could eventually open an objective-led chain of maps.

Name Exploration equipment **Kit (Tier N)**. Each character starts with **Kit (Tier 1)**. Kit rewards from Easy, Medium, and Hard expeditions are Tier 2, 3, and 4 respectively. A kit grants **2 × tier** base Fortitude, matching the single-Attribute weapon and armor curve. Tiers 1–4 grant 2, 4, 6, and 8 base Fortitude before Willpower. Kits have no Rare or Epic variants in this version.

The player can equip a newly earned kit from the Exploration stage during an expedition. Use the same rule as Health when equipping Resistance gear. Recalculate maximum Fortitude and cap current Fortitude at the new maximum. Raising the maximum leaves current Fortitude unchanged. For example, upgrading at 1 / 3 to a kit with a maximum of 5 gives 1 / 5. Swapping at zero leaves Fortitude at zero and preserves any required final encounter.

Defeat ends the expedition. The player keeps all loot earned up to the point of defeat. Any pending map-clear reward still requires clearing the map.

### Crafting foundations

The next Exploration iteration gives characters materials they can gather and keep for future Crafting. Finished kits remain eligible as Exploration drops. Moss Hollow still awards **Kit (Tier 2)** for a full clear.

| Material | Tentative use |
| --- | --- |
| Weapon Material (Tier N) | Craft weapons of the corresponding tier. A future recipe would specify the weapon type. |
| Armor Material (Tier N) | Craft armor of the corresponding tier. A future recipe would specify the attribute bonuses. |
| Kit Material (Tier N) | Craft Exploration kits of the corresponding tier. |
| Item Material (Tier N) | Craft items such as potions and elixirs. |

Assign Briar Crossing one Tier 1 material reward when generating the Fernwood offer, with equal odds across the four families. List owned quantities under Materials in the roster’s Character details so players can check their stock between runs. Save the type and tier with the offer so reopening the preview or reloading preserves the result. Show the reward beside **Enter encounter** and **Bypass** when those choices are available. Clearing the map guarantees the displayed reward. Include earned materials in the Expedition Summary and keep them after retreat or defeat. On longer routes, vary the materials across nodes and allow some nodes to offer none. A route can offer only a subset of the four families.

**Craft** belongs under Combat and **Technique** belongs under Subterfuge. Iteration 31 shows them as unused placeholders. Assign their effects and enable investment when Crafting has its first playable recipe. Their effects, recipe costs, later material tiers and drop weights, and ways to target specific materials remain open. Quest leads remain placeholders.

### Deferred Fortitude potions

Playtest Fernwood Trail with kits and Willpower first. If expeditions feel too brittle, try a potion that restores a small, fixed amount of Fortitude between scouting exchanges, up to the current maximum. Potion use would close when Fortitude reaches zero so it cannot undo a final encounter already set by depletion. The amount and source remain open.

## Encounter maps and recovery

Start with authored Forest encounter maps. **Run** exits the fight back to its encounter map, with the map clear still pending. **Retreat** on the Exploration stage ends the expedition immediately and opens the summary. The player keeps all earned loot. Adventure's Restart applies to Adventure. The player can start a fresh expedition through the Overview.

Resume from the last saved route or encounter-map state. If the player reloads during an unfinished fight, restore its pre-fight checkpoint and restart that fight. Persist the generated route, scouting results, defeated monsters, cleared encounter maps, and earned rewards. Save each reward with the monster defeat or map clear that awarded it so reloading cannot reroll the route or scouting results or lose or duplicate rewards.

## Expedition Summary

Use one summary screen for every expedition ending. Show why the expedition ended and list all loot gathered across the route, including rewards from earlier optional clears. Show an empty state if the leader gathered nothing. Inspected rewards and any unearned reward for the last map stay out of the total.

| Ending | When to show the summary |
| --- | --- |
| Last encounter map cleared | After the leader clears the final map and earns its reward, including a map made mandatory by Fortitude reaching zero. |
| Final node bypassed | After the player accepts the warning and confirms the bypass. |
| Fortitude reaches zero without a required map | When the player resolves their last choice. On a scouting tie, bypassing opens the summary. Choosing to enter opens the optional map first, with the summary after the clear or defeat. |
| Leader defeated on an encounter map | Show a defeat outcome and list all loot earned up to defeat, including any already-earned loot from the current map. |
| Player selects Retreat | End the expedition immediately. Show the retreat outcome and list the loot the player earned. |

## Interface

Keep the leader, kit, and current Fortitude easy to find. Show the route, discovered encounters, and their status so players can tell where they are and revisit an inspection. Put the current encounter's roll results, consequences, and available actions together. Use explicit text for **Bypassed**, **Required**, and **Cleared** so the state is readable without color. Keep the required map and its reward distinct steps. Reflow the same components for portrait, compact landscape, and desktop using the [0.2 UI design](UI-0.2.md) visual language and input conventions.

## Playtest tuning and future difficulty tiers

Tune the exact Willpower bonus, encounter stats and tier odds, and reward amounts once the first route is playable. Set biome assignments and route-length ranges for Medium and Hard when those tiers become playable.
