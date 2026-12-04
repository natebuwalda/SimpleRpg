# Iteration 29 Biome bosses

Give each biome a boss that feels like the end of a chapter. The first visit should teach the player how that boss fights, and later visits can offer a different boss once the roster grows. The opening release has one boss per biome and an optional tutorial boss. Use the Dire Boar to prove the room, combat cues, and rewards in acceptance before building the other seven encounters.

## Where bosses appear

Wave 1 remains the Forest tutorial with three Common Slimes. Beginning with Wave 2, all three maps in each biome block get their ordinary Iteration 28 rosters. Clearing the third map opens a boss room on that same map. The normal rotation opens boss rooms on Waves 4, 7, 10, 13, and every third wave after that. Select the boss by the active biome. Any biome that can open the shuffled rotation should have a boss a fresh Wave 4 character can defeat. The current rotation places Forest later in the run, so use a test fixture to exercise the Dire Boar at both Wave 4 strength and its natural slot.

Generate the room and its entrance with the third map. Put the entrance on a short path off the main trail, seal it until the ordinary roster is defeated, and place one boss behind it. Clearing the last ordinary encounter opens the entrance without changing the rest of the map. Display **Boss room unlocked** and the entrance location near the movement controls. Entering the room remains a separate choice, so the player can visit a shop, use supplies, or adjust gear before engaging. Use the existing chest, shop, and trap rules. From Wave 13 onward, generate four Hard Epics as the ordinary roster on every wave, including waves with a boss room. Keep normal routes and reserved features reachable while the room is sealed. After it opens, the boss must be reachable through the entrance. We considered a dedicated boss-only map. Keeping the room on the third map gives the player a reason to clear the whole map and a chance to prepare before the boss.

Find becomes available after the boss is defeated and advances to the next biome when another wave is available. On the third map, show the ordinary monsters remaining and the boss room status separately. The acceptance-only early biome control can still help test tilesets on ordinary maps. After clearing a block's second map, hide that shortcut so the third map and its boss room remain in the sequence. After the boss, the normal Find button switches biomes. The maximum supported wave can fall partway through a biome block. In acceptance, an early transition from a block's first map deliberately starts a new block for testing.

## Acceptance boss shortcut

Show **Find and Spawn Boss** alongside **Find** on Acceptance when Find is available and the current biome has a playable boss. The shortcut advances the wave number by one, generates a new map in the current biome, and starts the character at the map's usual starting point. The map has an already-open boss room with the current biome's boss as its only encounter. Show the room entrance so the player can adjust gear or use supplies before entering. Use the new wave's boss scaling and normal boss rewards. Entering the map awards no XP, gold, or gear.

The shortcut map uses the normal checkpoint and boss reward rules. After defeating its boss, normal Find resumes the biome rotation from the previous regular map's place in the block. The tutorial remains the route to Slymok. The shortcut is available only in Acceptance. Test the normal third-map unlock and reload separately, and verify that reloading a shortcut map preserves the same open room and boss and that the reward can be collected once.

## Slymok, the optional tutorial boss

New Wave 1 Forest maps have a small sealed room for **Slymok**, an oversized Slime with a twig crown. The three Common Slimes are the ordinary tutorial roster. Their defeat opens the room and makes Find available at the same time. The player can fight Slymok or advance to Wave 2. Show that choice beside the entrance coordinates.

Start with 8 Health, 4 Attack dice, 3 Defense dice, and 3 Initiative. Slymok repeats Attack, **Puff Up**, and **Deflate**. Puff Up spends its turn and adds 2 Defense dice for the player's next action. Deflate spends its turn and lowers Defense by 2 for the player's next action. The two effects replace one another. The next-action cue and active Defense pool show the change. A skipped boss turn leaves the move queued, and a canceled player action does not spend the effect.

Slymok guarantees one Tier 1 Rare piece of gear, with the regular weapon and armor options and one affix. The proposed extra rewards are 1 XP and 1–3 gold. Clearing all four tutorial fights grants 4 XP total, leaving the first level-up for Wave 2 or later. Slymok uses the existing boss defeat and reward retry rules. Existing tutorial layouts carry forward. Restart restores Slymok only when the saved original tutorial has the room.

## Boss roster and proposed opening stats

The table gives each boss its Wave 4 Health, Attack dice, Defense dice, and raw Initiative. These are starting playtest values. Scale those four base stats by one for every complete three waves after Wave 4 through Wave 13, then by one per wave above Wave 13. Clamp dice rolls to the existing pool cap. Each boss uses its own listed mechanic, with no randomly assigned monster affixes. The mechanic's bonus or threshold stays fixed for the first pass.

| Biome | Boss | Health | Attack | Defense | Initiative | Signature |
| --- | --- | ---: | ---: | ---: | ---: | --- |
| Forest | Dire Boar | 16 | 7 | 5 | 5 | Charge |
| Swamp | Black Dragon | 17 | 6 | 5 | 6 | Murk |
| Grassland | Bandit Lord | 14 | 6 | 6 | 6 | Parry |
| Cave | Cave Bear | 17 | 6 | 4 | 4 | Maul |
| Desert | Toxic Scorpion | 14 | 6 | 5 | 7 | Venom |
| Badlands | Stone Basilisk | 15 | 6 | 6 | 5 | Petrifying Gaze |
| Crypt | Flesh Golem | 17 | 6 | 4 | 3 | Stitch Flesh |
| Dungeon | Ogre Hulk | 18 | 6 | 5 | 4 | Break Chains |

Grassland uses the existing Grass tileset. Give every boss a unique name, an overworld sprite, and a left-facing battle sprite in the game's current pixel-art style. Mark the room encounter with a boss indicator that reads separately from the blue Rare and purple Epic glows. Keep the written boss name and next action visible before the first player decision, including on a phone.

## Boss turns

Bosses use the existing initiative roll, turn order, dice, Defense, Stealth, and class action rules. Advance a boss's numbered action pattern on turns it actually takes. Display its next action before the player chooses, and log the effect when it resolves. A skipped boss action leaves its announced action queued for its next turn. Start the cycle and any phase effects fresh when reentering after Run, as with normal monsters. Existing gear ticks still resolve at the start of the owner's turn.

| Boss | Proposed timing and effect |
| --- | --- |
| Dire Boar | Repeats normal attack, wind-up, Charge. The wind-up spends its turn pawing the ground and announces the Charge. Charge is one normal opposed attack with +4 attack dice. |
| Black Dragon | Repeats normal attack, Murk, normal attack. Murk spends its turn creating fog. The fog lowers the player's basic attack pool by 2 for the next player action, to a minimum of zero. Direct damage and class abilities use their usual rules. |
| Bandit Lord | Repeats normal attack, Parry stance, normal attack. The stance replaces its attack and lasts through the player's next action. If the player chooses a basic weapon attack during it, resolve the attack, then counter with the Bandit Lord's normal attack pool if it survives. A class action or consumable spends the window without a counter. |
| Cave Bear | Alternates Maul and Recover, starting with Maul. Maul gets +3 attack dice. Recover spends its turn without attacking. The upcoming action is visible from the opening roll. |
| Toxic Scorpion | Its first attack that deals positive Health damage also applies Venom. Venom deals 1 damage at the start of each of the player's next two turns. It applies once per encounter. |
| Stone Basilisk | Repeats normal attack, warning, Petrifying Gaze. The warning spends its turn. The Gaze spends its turn and lowers the hero's effective initiative successes by 2 for the following round, to a minimum of zero. Existing raw Initiative and tie rules decide tied order. |
| Flesh Golem | On its next turn after first reaching half Health or lower, it spends that turn preparing Stitch Flesh. It restores up to 5 Health on its following turn. Deal at least 3 total Health damage from any source between those turns to interrupt the heal and make that turn a normal attack. It attempts this once per encounter. |
| Ogre Hulk | Break Chains triggers once when it first reaches half Health or lower. It gains +3 attack dice and loses 2 Defense dice for the rest of the encounter. Log the change as soon as damage triggers it. |

For timed effects on the player, count actual player actions. A turn where the player is prompted to choose again after an unavailable action only applies start-of-turn effects once. Stop resolving effects and actions as soon as a combatant is defeated. Resolve normal player start-of-turn effects such as Aid before Venom. Shield can absorb the Venom damage. A Warrior gains a Resource if the tick deals Health damage, subject to the usual cap. A lethal Venom tick defeats the character before their selected action and leaves any selected consumable in the bag. The combat preview forecasts the tick after Aid and Shield so the player can see whether they will survive to act. The Bandit Lord's counter uses the normal incoming damage and Resource rules, even if the monster also takes its ordinary turn that round. The Basilisk's modifier applies for one round alongside effects such as Bind, with the existing initiative results intact when the modifier expires.

## What the player sees

Keep the Dire Boar's approved cycle and next-action preview. In the acceptance playtest, the warning made the player weigh Momentum for Defense against Aid, Growth, and Harm. Apply the same test to the full roster. Before choosing an action, the player should be able to identify the upcoming move, the effect already in play, and when either can affect their turn.

| Boss | Cue before the player acts | Combat feedback |
| --- | --- | --- |
| Black Dragon | **Murk next.** While fog is active, show **−2 basic attack dice** on the affected action. | Log when the fog takes effect and when the player's action clears it. |
| Bandit Lord | **Parry stance next.** While the stance is active, show that a basic attack can trigger a counter if the Lord survives. | Log the counter as a distinct attack. The counter uses the normal attack roll and leaves his ordinary action pattern in place. |
| Cave Bear | **Maul · +3 attack dice** or **Recover · spends its turn without attacking.** Show Maul from the opening roll. | Name Maul or Recover so the player can track the alternating turns. |
| Toxic Scorpion | Before its first damaging hit, show the Venom threat. Once poisoned, show ticks remaining and forecast Health after Aid, Shield, and the next tick. | Log the application and each tick, including Health lost or damage absorbed. |
| Stone Basilisk | Show Warning, then **Petrifying Gaze · −2 initiative successes next round**. After it lands, show the affected turn order for that round. | Log the change and expiration. Show the combined result if Bind also affects the round. |
| Flesh Golem | Show the half-Health trigger before it starts. Once the Golem prepares, show **Stitch Flesh · heals up to 5** and the interrupt progress, from **0/3** through **3/3 Health damage**. | Show when the heal is interrupted and when the Golem attacks instead. If Harm crosses the threshold at the start of the Golem's turn, it prepares on its following turn. |
| Ogre Hulk | Show the half-Health threshold and **+3 Attack / −2 Defense** before it triggers. Afterward, show Break Chains as an active change for the fight. | Announce the trigger once and update the displayed attack and Defense pools. |

Keep these cues near Turn Order and the action buttons. Show the cue for what the boss will actually do next after a skipped turn or after the player is asked to choose again. Preserve written labels alongside the boss sprites so cues work on small screens and with assistive technology.

## Rewards and progression

The ordinary roster awards its full existing rewards. The boss has its own threat rating equal to the full monster threat budget for that wave and awards that amount of additional XP. Boss gold is a separate random reward from 1 through boss threat multiplied by wave. The boss guarantees one Epic weapon or armor using the existing wave tier and tier upgrade rolls. Gear can roll any legal weapon or armor profile. A fresh character who clears every encounter through Wave 14 earns 222 XP, including 54 XP from the bosses on Waves 4, 7, 10, and 13. That puts them at Level 9, three XP shy of Level 10. Defeating the optional Slymok adds 1 XP, bringing the same full clear to 223 XP.

The transaction that records the boss defeat also records XP, gold, and gear. A failed write can be retried with the same award. After a successful write, revisiting the empty room or reloading cannot grant the reward again. Class rules, XP thresholds, item balance, and the ordinary wave rewards stay as they are.

## Saves, rollout, and acceptance

Existing characters keep their current map, monsters, progress, and any pending Skill respec. An existing save on a biome's third map finishes that map as generated. Find generates future maps under the boss rules. Restart uses the original tutorial map and placements and returns to the beginning of the saved rotation. A third map saves its room, boss identity, and defeated state. Derive whether the entrance is open from the saved ordinary encounter progress so the last regular victory and the unlock persist together. If that victory fails to save, a retry commits its reward and the unlock together. Mid-fight combat remains temporary, so reloading during battle resumes the last safe checkpoint.

Start with the Dire Boar in acceptance. During the pilot, use ordinary encounters at capstones without a finished boss. Evaluate whether players saw the wind-up, understood what could happen next, and had a meaningful choice before Charge. Use the same room and turn cues for the full roster. Test the Flesh Golem first among the remaining bosses to verify that the cue and progress display support an interruptible action. Before releasing all eight, test each at opening strength and at a scaled wave. Verify the room stays sealed through a partial clear and opens after the final ordinary win. Test reload before the unlock, after the unlock, and after the boss win. Check phone-sized maps, save retries for both the unlock and boss reward, and old saves finishing their existing maps. Record first defeats, total XP, and whether the guaranteed Epics change builds before tuning rewards.
