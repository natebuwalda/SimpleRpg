# SimpleRpg

A small browser RPG. Create a character, explore eight biomes, collect gear, and tackle bosses with distinct combat mechanics.

**[Play SimpleRpg](https://natebuwalda.github.io/SimpleRpg/)**

[What’s new in v0.2.0](docs/releases/v0.2.0.md)

**[Acceptance game](https://natebuwalda.github.io/SimpleRpg/acceptance/)** — separately pinned candidate, with isolated browser saves.

**[Beta game](https://natebuwalda.github.io/SimpleRpg/beta/)** — the latest promoted iteration with its own browser saves.

1. Choose **New Character**, pick a class, and spend your starting points.
2. Tap the movement controls or use arrows/WASD. Step onto a monster to fight it. The first map is a Forest tutorial with three Slimes and an optional boss.
3. Use **Character** to equip gear or spend Skill points. Check side paths for treasure and visit shops to buy supplies or sell spare gear.

### Iteration 43 · Vault

Open **Your adventures → Vault** to see the gold, spare gear, consumables, materials and kit unlocks shared by this browser's roster. Equip gear through a character's usual equipment controls. A worn item stays with that character across modes and returns to the Vault when unequipped or when the character is deleted. Each hero selects their own unlocked kit. Each new character contributes two starter Health Potions.

The first successful write saves the pooled roster under v30 and leaves the previous save untouched. Legacy names beginning with `Test ` are excluded during migration. New console copies have private supplies and never contribute items to the Vault. If another tab spends or earns shared items, reload a stale session before continuing.

### Iteration 42 solo playtest

Toxic Scorpion cycles through Attack, Venom Spray, Burrow and Impale. Attack adds Venom on Health damage. Spray rolls half Attack (rounded up) against each ally’s full Defense, once per undead group. Any Spray success adds Venom even if blocked. Each stack deals one damage per turn, refreshing all stacks to three turns. Damage spills within the affected group. While the Scorpion is underground, use support actions or Wait. Impale targets the hero. Roll Cunning + Evasion against the wave’s gear tier. Dodge and keep your Venom, or take tier damage plus one per consumed stack, ignoring Defense.

Stone Basilisk cycles through Attack, Warning and Petrifying Gaze. Roll Resistance + Willpower against the wave’s gear tier. Each missing success adds one Petrification stack, up to three per Gaze. Each stack removes 20% of your weapon Attack dice, Defense dice and initiative successes for this fight. Five stacks turn you to stone immediately. The warning shows green at 0–1, amber at 2–3 and red at 4. On the Gaze round, Avert Eyes spends your turn to avoid the roll and remove one stack, even if the Basilisk acts first. Priest Deliverance clears accumulated stacks.

The Bandit Lord fights from the back row. Two Thugs guard him through Wave 3, a Thug and Enforcer through Wave 6, then an Enforcer and Raider. Defeat the Lord to scatter his guards and earn one boss reward.

He cycles through Pickpocket, Parry, using his loot (or attacking empty-handed), and Attack. Roll Cunning + Detection against the wave’s gear tier to keep your consumables. Kill him before he uses a stolen item to recover it. Running or dying forfeits it. Health Potions heal him, Resource Potions give him two attacks, and elixirs boost Attack, Defense or initiative for the fight.

After Break Chains, the Ogre Hulk cycles through Attack, Open Wide and Iron Maw. Roll Prowess + Speed against the wave’s gear tier to avoid being swallowed. Deal twice that tier in cumulative damage from inside to force the Ogre to spit you out. Companion attacks and ongoing damage can finish the Ogre but do not count toward escape.

While swallowed, melee attacks ignore Defense and deal at least one damage. Magic and basic Shoot remain available. You cannot hide, run or use specialized shots. Digestion replaces normal Ogre actions and increases by one wave gear tier each turn.

The Dire Boar cycles through Attack, Wind Up, Charge and Gore. Charge hits both positions in a line. A front block protects the rear from Gore. Gore launches wounded Charge targets automatically and others on any attack success, even if blocked. Landing costs the next action and deals the wave’s gear tier in damage. A Guardian can intercept the Squire’s hit. The boar targets the Necromancer directly unless a Death Knight interposes.

The Black Dragon cycles through Attack, Murk and Acid Breath. One Attack roll hits both rows. The hero, Squire and each living undead group defend separately at full current Defense. Interpose cannot redirect the breath. Damage spills only within a group.

Each target loses one Defense die per Health lost, with a minimum loss of one die even on a block. Corrosion stacks until combat ends and Defense can reach zero. Losing Health also triggers Harm at the wave’s gear tier for the next two turns. A new application refreshes the duration.

In combat, use **Combat animations** below the action details to choose Normal, Fast or Off. The setting stays on this device. Reduced motion turns playback off automatically. Taking another action skips the rest of the animation. Rolls, Health and rewards update immediately.

Your weapon determines the row shown on your combat card. Melee and unarmed heroes stand in front. Ranged and Magic weapons put you in back. A lone opponent remains reachable from either row.

In local development (`npm run dev`) and Acceptance, open **Your adventures → View → Playtest console** on a saved character. Choose the level and Adventure wave independently. The defaults are level 10 and Wave 16. **Create test copy** uses a spare roster slot and opens the copy for path selection. The original character, Adventure and Exploration runs stay intact.

**Match wave** raises each equipped item to at least the wave’s base tier (Tier 4 at Wave 16), preserving its type, bonuses and affixes. Empty slots use the class starter item at that tier. Choose **Keep current** for either slot or select a common weapon or armor with different bonuses at the wave tier. Replaced items go to the copy’s inventory.

**Supplies** adds five Health Potions, three Resource Potions and one of each elixir at the selected wave’s base tier. Rare is the default. You can also choose Common or Epic. Select **Keep current only** to skip adding items.

The copy keeps the starting build, inventory, gold and existing supplies. It begins a fresh Adventure at full Health, with no active expedition, no chosen path and all level-up points unspent. Skipped waves grant no loot. Use the character screen to spend points in the Adventure. Beta and Production do not enable the console.

At level 10 or later, open **Your adventures → View → Choose Cleric path** to choose **Hierophant**, **Paladin**, **Priest** or **Cultist**. You can defer the choice. Clerics share a Devotion bar. Heal rolls Resistance + Medicine, restores at most the current Devotion and spends one Devotion. Smite rolls Resistance + Arcana, deals direct damage up to the missing Devotion and gains one Devotion. Both limits use the value before casting.

Hierophants keep Heal and Smite. Balance spends a turn to reset Devotion to half capacity, rounded up. Equilibrium adds up to 25% more Heal, Smite and Defense dice at the midpoint and tapers to zero at empty or full Devotion. Both middle values qualify for odd capacities. Extra dice round down and respect the 1,024-dice limit. Combat shows the total pool with extra dice in parentheses. Spell rolls use Devotion before the action and Defense uses Devotion when attacked.

**Paladins** trade Heal and Smite for four melee strikes. Consecrate and Desecrate raise or lower Devotion by 15% of capacity (rounded up), even on misses. Judgment spends one step toward the midpoint for two extra attack dice per point. Domination restores one step toward the midpoint and heals up to that amount of Health actually taken from the target.

Divine Presence rolls once before either combatant acts. Above midpoint, Inspiration adds each success to both attack and Defense dice. Below midpoint, Fear removes that many enemy attack and Defense dice, down to zero. The pool scales linearly from zero at the rounded-up midpoint to half Resistance (Inspiration) or half Prowess (Fear) plus twice Arcana at the extreme. Round the final pool down and apply the 1,024-dice limit.

**Priests** replace Heal and Smite with Prayer, Divine Light and four Miracles. Prayer regains 25% of capacity and heals 10% of Resistance + Medicine, both rounded up. Divine Light costs nothing and deals 25% to 50% of Resistance + Arcana before Defense as Devotion fills (round down, minimum one). Sanctuary rolls after Defense against damaging attacks. Each success blocks one damage. The pool scales from zero at empty to half of Resistance + Medicine at full Devotion, rounded down.

Miracles use Devotion before payment. Costs round up. Restoration spends 50% of capacity to heal the current Devotion fraction of Resistance + Medicine, rounded up. Divine Wrath spends 50% to double Divine Light before Defense. Deliverance spends 25% to cleanse remaining Venom, Murk and pending Gaze and block the next damaging attack. Divine Intervention spends 75% to survive the next lethal hit at 1 Health, including Venom. Both protections expire when used or when combat ends.

**Cultists** trade Heal and Smite for five Pacts. Share 1 + Willpower ranks between them. Change one rank allocation per turn and set it to zero to dismiss. Each rank costs 1 Health every turn, including the signing turn and escape. Aid heals first, then Venom ticks, then the new total comes due. A faster enemy can reduce your Health before payment. Reaching zero is fatal, even if Hunger or a potion would have healed you afterward.

**Blood Offering** spends 1 additional Health to lower Devotion by a quarter of capacity, rounded up. **Absolution** breaks every Pact before payment, restores full Devotion and heals up to a quarter of maximum Health, rounded up. Pacts end when combat ends.

Each rank starts at 2 + Arcana ÷ 4 power at full Devotion and scales linearly to double power at empty. Ruin adds that many Magic dice. Torment rolls that many dice against Defense after your action. Dread removes enemy attack dice and Corruption removes enemy Defense dice at half power. Hunger heals up to half power from actual Health taken by basic attacks. Round down after scaling.

At level 10 or later, open **Your adventures → View → Choose Wizard path**. Defer or switch between fights just as for Warriors. All paths keep Study, Rest and basic attacks. From level 1, total reservations across all slots, including Rest, cannot exceed Cunning + Arcana. Mana still depends on Cunning + Resistance. The Necromancer has dedicated portrait, walking and combat sprites.

- **Archmage** keeps all four preparations and Nuke. Meditation takes a turn to restore 25% of maximum Mana, rounded up, within unreserved capacity. Rest handles Concentration.
- **Evoker** studies Explosion and Rest. Explosion costs one free Mana per cast. Add one damage per point reserved for Explosion to half of (Cunning + Arcana), multiply by Concentration and round down before Defense. Casting keeps the reservation.
- **Abjurer** keeps Rest and basic Magic. Study up to four auras together. Enfeeblement removes one enemy attack die per success before each attack. Immolation deals one damage on any success at the start of an enemy turn. Celerity rolls bonus initiative for the next round. These pools use reserved points times current Concentration, rounded down. Retribution adds one Arcane Bomb stack per reserved point whenever an attack costs Health.
- **Discharge** spends the selected reservation. Retribution deals all stored stacks as damage against Defense. Immolation rolls its pool against Defense without the one-damage limit. Celerity guarantees first action next round. Releasing through Study instead refunds the reservation and clears any stacks tied to it.

- **Necromancer** trades Nuke for Raise Dead. Use **Study** to reserve a quantity of servants. **Raise Dead** fills one group's vacancies for no additional Mana. The new servants act starting next round. Prepare up to four distinct types. Study a held group to dismiss it and refund the reservation. Rest remains available.
  - Each Skeleton costs 2 Mana, Zombie and Skeletal Archer 3, Wraith 4, Death Knight 6 and Lich 10. Each unit rolls independently. One sprite and count represent a group.
  - Concentration scales attack and Defense and determines newly raised Health. At zero, servants fall dormant. Rest reactivates them. Enemy attacks can still reach the caster. Damage left after Defense spills through the targeted group only.
  - **Command** takes one combat turn. Empower costs 2 free Mana and gives each living servant of one type 50% more dice (rounded up) on its next two attacks. Recasting refreshes the duration. Sacrifice consumes the group's lowest-Health servant and restores up to its Mana cost within unreserved capacity plus 25 percentage points of Concentration. The corpse can fuel a Lich. Raise Dead can refill the vacancy. Empower expires at encounter end.
  - Adventure and Explore each keep survivors, injuries, vacancies and group reservations on victory or escape. Rest stays prepared between fights. Defeat, restart and switching away from Necromancer clear the corresponding armies. If Mana or Preparation shrinks, earlier groups take priority. Excess servants are temporarily suppressed. They cannot act or be targeted and reserve no Mana. Their Health and vacancies survive combat and Study. Restore capacity to bring them back on the map or in the next encounter. Dismissing a group permanently removes even suppressed members and refunds only the active reservation.

Open **Your adventures → View → Choose Warrior path** at level 10 or later. Cancel to keep playing as a Warrior. Use **Switch Warrior path** from the same screen to compare builds between fights. The choice applies to Adventure and Explore. Look for the new portrait, walking frames and battle stance after choosing or switching paths. Existing characters start undecided. The test uses an optional field in the shared character record.

All three Warrior paths gain Stamina on Strike and when taking damage. They keep the Momentum action. These values are provisional.

- **Champion** keeps Execute and balanced Momentum. Each 10 on a hero attack or Defense roll adds two dice, including bonus tens, up to 1,024 total dice in that roll. Rally spends a turn and all stacks to recover 5% of maximum Health per stack, rounding the total up.
- **Berserker** replaces Execute with Bloodlust and Second Wind. Bloodlust requires a melee weapon, Momentum and at least one Stamina. It spends all Stamina even on a miss. One or more Strike successes refresh Harm for two enemy turns at the current stack count, then grant one Momentum, even if Defense blocks all damage. Each stack adds two Strike dice and no Defense. Attacking or using Momentum preserves stacks. Second Wind spends a turn and all stacks to recover 10% of maximum Health per stack, rounding the total up. Other completed turns cost half the stacks, rounded up.
  - **Rage** is a free Melee form. Keep Defense, gain three attack dice per Momentum and defer incoming damage as uncapped Damage Debt. Healing pays Debt first. Gear still works. No escape, ordinary items or stack decay in Rage.
  - **Frenzy** attacks twice at 75% of the pool (round down). **Reckless Blow** spends one Stamina and adds Defense to attack, leaving zero Defense for the entire round. Either action earns one Stamina and at most one Momentum, which requires Health damage. **Bloodlust** still works. **Blood Feast** consumes Harm to recover its tier times remaining ticks.
  - **Rampage** strikes with six bonus dice per stack and clears all stacks. Debt settles immediately, even on a miss or killing blow. Other wins in Rage grant one **Come Down** turn. Active Aid ticks, then choose Second Wind, Blood Feast, a Health potion or Accept the Pain. Fatal Debt means defeat without rewards.
- **Guardian** trades Execute for a Squire and three actions. Momentum adds two Defense dice per stack. Interpose spends one stack without taking a turn and redirects the next ordinary attack aimed at the Squire to you. Reprisal spends every stack for two extra melee dice each. Stand Firm spends one to heal both standing allies by 15% of their respective maximum Health, rounded up.
- **Wounded Distraction** halves total Defense dice while the Squire is down, including Momentum, rounded down after the dice cap. Stand Firm then costs three Momentum to revive the Squire at 25% Health (rounded up) instead of healing the Guardian. Defense returns immediately. The Squire acts again next round and keeps its once-per-fight healing limit. If the Squire falls after you select a one-stack heal, you still heal yourself for one stack.
- The Squire rolls its own Initiative and has half your starting maximum Health, attack and Defense pools, rounded up. Once per fight it heals you for 20% of maximum Health if you are below half on its turn. Otherwise it attacks normally 80% of the time. **Cower** (10%) skips the attack and hides behind you. **Bravery** (10%) charges with double attack dice. For the next ordinary enemy attack, Cower lowers the Squire’s targeting chance from 50% to 25% and Bravery raises it to 75%. Interpose still works against either outcome. Scripted boss moves still target you. The Squire returns at full Health each encounter.
- **Spellsword** replaces Execute and passive Momentum dice with two melee enchantments. Strike earns Stamina only. Use Momentum to build one stack even on a miss. It costs one Stamina per existing stack, so the first stack is free. Select Flame or Siphon for free, switch directly or select the active enchantment again to turn it off. Each enchanted Strike spends one stack, even on a miss. Flame applies weapon-tier Harm for two enemy turns on any attack success, even if blocked. Siphon heals actual Health damage up to weapon tier. After spending the last stack, select Release Flame or Release Siphon for free before using Strike or Momentum again. Victory banks all remaining stacks. Escape keeps only unspent starting stacks, which are spent first. Each fight starts unenchanted. Adventure and Explore keep separate balances. Defeat, Restart and switching away clear the relevant stacks.

Choose **Explore** to take a character on expeditions through Fernwood Trail, Reedwater Reach, and Redstone Pass. Your character shares equipment, supplies, and progression across modes. Your Adventure keeps its own health, position, and defeated monsters.

**Saves stay in the browser and on the device where you play.** Clearing site data removes your characters. Production, Beta, and Acceptance each have separate saves.

## 0.2 interface

Explore and fight in portrait, compact landscape, or desktop layouts. **Map details** opens map measurements and nearby objective details. In battle, the latest exchange stays visible with the commands. Open **Roll details** for the dice or **Combat log** for earlier rounds of the encounter.

Equipment and shops show which actions and stats a piece would change if equipped. Shops also show the projected gold balance or the amount still needed. After victory, **Return to map** takes you back to the tile where you entered the fight. If a save can be retried, **Retry save** keeps the existing result.

## Development

See [Game architecture](docs/design/Architecture.md) for the command flow, save boundaries, and service tests.

Use Node 24.21.0 (see `.nvmrc`), then `npm ci` and `npm run dev`. Append `/SimpleRpg/` to the printed URL.

Run `npm run lint` and `npm run format:check` locally before every commit. Apply Prettier with `npm run format` and rerun both checks after edits. Pull requests run the same checks.

ESLint checks JavaScript and TypeScript. The game uses TypeScript 7. The `tools/lint` workspace keeps the parser and its TypeScript 6 dependencies together. A single `npm ci` installs both.

Run `npm run analyze` for the pull request checks. This runs ESLint, Prettier, TypeScript, the indexed access check, Knip, dependency-cruiser and Stylelint. Run `npm run verify` to include unit tests, the production build and Chromium tests. See [Quality checks](docs/design/Quality.md) for the architecture diagram, baseline and optional reports.

Run `npm run typecheck`, `npm test`, and `npm run test:e2e` to verify types, unit tests, and the production build in Chromium. Install the browser with `npx playwright install chromium`. Cloud hosts can set `PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH=/usr/bin/chromium`.

Playwright traces use the OS temporary directory to avoid OneDrive locks. `PLAYWRIGHT_OUTPUT_DIR` overrides that path; do not run suites concurrently with the same output directory. Explicit screenshots are in ignored `test-results/`. Designs, plans and iteration evidence are under `docs/superpowers/`.

## Characters and playthroughs

The roster lists up to ten characters in creation order. **New Character** opens Attributes, Skills and Review. Choose Warrior, Wizard, Rogue, or Cleric on the Attributes step. The class is permanent once the adventure begins. A name must be nonblank, trimmed, and at most 24 UTF-16 code units. Attributes Prowess/Cunning/Resistance start at 1 with five additional points; the twelve Skills start at 0 with a separate 12 points. Each rating caps at five and each budget must be spent completely. Craft, Technique and Diplomacy are unused and cannot receive points. Back preserves the draft; Cancel or refresh discards it without taking a slot. Begin adventure saves a new character and fresh world together before entering play.

At ten slots, you can still resume or restart existing playthroughs. **View** opens the adventure summary and **Character details** contains the build and **Delete character** action. Deletion requires confirmation and permanently deletes both character and adventure. Duplicate names are allowed. The starting build preview includes your class's starter gear as you allocate points.

**Return to characters** switches out of exploration, victory or defeat. Resume selects that character's own world, position, Health and defeated monsters. Returning does not reset progress. Intermediate battles are not saved; reloading during battle resumes the last safe checkpoint. Defeat itself is saved: the roster shows Defeated and offers Restart. **Restart** has no penalty: same character, map and original three placements, full derived Health, original spawn and all slimes restored. It never consumes another slot. Clearing the map leaves it peaceful and resumable.

## Movement and combat

Tap directions or use arrows/WASD, one tile per press. Worlds independently choose width/height 20–40, with stationary monsters on distinct traversable tiles away from the hero's start. The panel shows 10x10 tiles and scrolls to retain three visible tiles ahead. Floor and trails are walkable. Trees, rocks, and other biome obstacles block movement, including a three-tile border. Every walkable tile is reachable from the spawn. The main trail limits empty dead ends to four steps. Optional side paths can extend farther and end empty.

Health = Prowess + Resistance; Initiative = Prowess + Cunning + Speed; resource capacity = Cunning + Resistance. Initiative determines combat turn order. Warriors spend **Stamina**, Rogues spend **Opportunity**, Wizards spend **Mana** and Clerics use **Devotion**. Momentum stacks and the Preparation limit stay separate. **Character** shows the named build and derived values.

Any class can equip a Melee weapon to **Strike**, a Ranged weapon to **Shoot**, or a Magic weapon to use **Magic**. The basic attack uses Prowess plus the equipped weapon’s matching Skill. An empty weapon slot uses **Strike** with the Melee skill. Wizards start with Magic weapons and the other classes start with Melee. All attacks roll against the monster's Defense pool. Each 8–10 is a success. Except for Champion, an original 10 keeps its success and grants one bonus die, which never chains. Each pool has room for 1,024 dice in total, including bonuses and any Missile dice. Ones do nothing. Ties favor the defender; positive margin is damage. Monsters attack against Resistance + Defense. Zero damage is valid. **Roll details** shows original and bonus dice in the order attacks resolved. Victory removes the defeated monster and preserves the hero's remaining Health.

Before the first action, both sides roll initiative. The player rolls Prowess + Cunning + Speed. Monsters use their species' Initiative, including any wave scaling. The roll is capped at 1,024 dice. Most successes go first, followed by highest raw Initiative on a tie, then the player on an exact tie. **Turn Order** stays visible for the encounter. Player actions resolve at the player's place in the order. A lethal hit skips the defeated combatant's turn. If the monster goes first and the player survives a hit while choosing Run, the player escapes with the damage they took.

A Warrior starts each encounter at zero Stamina unless they have banked some with a potion, and gains one on each Strike and each hit that deals damage. **Momentum** requires an equipped Melee weapon and costs one Stamina per existing stack. It attacks with one fewer die than Strike, then adds a stack even on a miss. The attack can trigger Parry and earns no Stamina. Each stack adds one die to later Strike and Defense rolls, up to 1,024 dice per pool. **Execute** immediately defeats a target whose remaining Health is below the Warrior's Stamina. Both Stamina and Momentum clear when the encounter ends.

Wizards start every encounter at **100% Concentration**, even when injured. Losing 2 Health out of 10 maximum costs 20 percentage points after Shield. Healing does not restore Concentration. **Nuke** and **Explosion** spend one free Mana immediately and resolve at the start of the next Wizard turn after venom and Rest. The casting chit forecasts damage before Defense. If the enemy survives, take another action that turn. Multiply Cunning + Arcana by half power (unprepared) or full power (prepared), then by Concentration. Round down once and subtract enemy Defense successes. Basic Magic is unaffected by Concentration.

**Study** and **Raise Dead** are free actions on the map and each takes a turn in combat. Servants raised on the map join the opening Initiative roll. Choose a slot, set the amount with the number field or −/+ buttons, then confirm to reserve or release Mana. Cancel or press Escape to go back without acting. The purple meter tracks current Concentration. An arrow shows the next turn forecast when it differs. The Nuke preview accounts for known start-of-turn effects before enemy Defense. An enemy acting first can still change that forecast. Other slots stay active. Prepared slots persist after victory and escape, separately for Adventure and Explore. They do not reduce Initiative. Defeat, restarting or changing Wizard path clears them. Adventure refills Wizard Mana each fight. Expedition carries unspent Mana forward.

| Preparation | Effect |
| --- | --- |
| Shield | Block one damage per point on every hit. |
| Nuke | Nuke reserves exactly one point for full power. Keep a separate point available to cast. |
| Missile | If basic Magic rolls at least one success, roll one extra die per reserved point within the 1,024-dice pool limit. Subtract Defense successes from the combined total. |
| Rest | Recover 10 percentage points of Concentration per point at the start of each subsequent turn after venom, up to 100%. |

A Rogue starts or Restarts at zero Opportunity, carries their balance between encounters, and enters combat with at least one Opportunity. Each basic attack adds an Exploit stack, even on a miss. **Exploit** requires a stack and first place in Turn Order. Convert all stacks to Opportunity up to the cap, then deal direct damage equal to the resulting balance. **Prepare** spends one Opportunity to gain Stealth and add an initiative success for the next round. After the opening initiative roll, **Opening Prepare** is available once for the same cost and applies its bonus before round one. While Stealth is active, the Rogue rolls Cunning + Stealth against an acting enemy's Initiative. The enemy skips its action if the Rogue wins outright. Stealth lasts until a basic attack, Exploit, Mug, or the encounter ends.

At Level 10, a Rogue can choose **Master Thief** in the local and Acceptance playtest. Keep Prepare and Exploit, and gain **Mug**. Act first with one or more stacks to convert them and make a weapon attack. Even a miss converts stacks. Damage earns bonus gold equal to stacks consumed times the wave’s gear tier. At three or more stacks, also steal a random potion or elixir at that tier. A blocked attack leaves Mug available after rebuilding stacks. A successful theft pays once on victory, including on a killing blow. Running forfeits the reward.

**Archer** replaces Prepare, Opening Prepare and Exploit. Equip a Ranged weapon for all three skills. Shoot builds a stack even on a miss. **Take Cover** requires at least one stack and converts them all into Opportunity up to capacity, then grants Stealth. It works even when acting second. **Pinning Shot** skips the enemy’s next action if it deals Health damage. **Piercing Shot** ignores Defense dice but still faces Guarded. Each special shot spends two Opportunity even on a miss, breaks Stealth and adds no stacks.

**Assassin** starts in Stealth for free with **Ambush** when acting first in the opening turn order. Active skills require a Melee weapon. **Shadowstep** converts all Exploit stacks (minimum one) into Opportunity up to capacity and grants Stealth. **Envenom** spends one Opportunity on a weapon attack and preserves Stealth. Any attack success adds a Poison stack and refreshes all stacks, even if blocked. The permanent Toxin Flask gains one tier every four levels starting at tier 1. Poison rolls one die per tier per stack for four enemy turns before detection. Each success deals one damage through Defense, subject to Guarded. Poison and Harm can coexist. **Blade Swarm** gains a weapon copy after each hidden Strike or Envenom, even on a miss. Each existing blade attacks alongside you with weapon tier dice against its own Defense roll. Envenomed copies add Poison on any attack success. **Assassinate** requires Stealth and spends two Opportunity for a normal attack plus a final swarm attack with Prowess + Stealth + weapon tier dice per blade. It consumes all blades. Keep Stealth even on a miss if the target is Poisoned, Harmed or Bound when you attack. Strike breaks Stealth and builds another stack.

**Scout** adds two dice to Navigation and Detection. At the start of combat, beat the enemy’s initiative successes with Cunning + Detection (including Wild Senses) to gain one Exploit stack. Human attacks build stacks. **Prowl** converts all stacks into Opportunity up to capacity and grants Stealth. With a Melee weapon equipped, switch freely between Human and Wolf without advancing the round. Each Wolf attack spends one stack or, when out of stacks, one Opportunity. Misses still cost one. Attacking from Stealth adds two dice and ends Stealth. **Bite** adds two more dice. **Savage Bite** applies tier 1 Harm only when it deals Health damage. **Pounce** adds four attack dice when you have more initiative successes than the enemy. Any attack success reduces enemy initiative by one success next round, even if blocked. Return to Human for items, gear abilities or Run. Running out of both stacks and Opportunity returns you automatically.

Clerics start or Restart with half of maximum Devotion, rounded up. **Heal** rolls Resistance + Medicine to restore one HP per success, up to current Devotion and missing HP, then spends one Devotion. **Smite** rolls Resistance + Arcana for direct damage, up to the unused capacity, then restores one Devotion. The one-point change still happens on zero successes. Heal is available above zero Devotion and Smite below maximum. Victory and escape carry the resulting Devotion into the next encounter.

## Saves and limits

Older saves can finish their current map and get the current rules on future maps. Characters that still need to allocate the expanded Skills get a one-time respec before resuming. See the [iteration designs](docs/superpowers/specs/) for migration details.

Saves remain browser/device-local and do not sync. Clearing browser data loses them. Each environment uses distinct keys. Every write uses a browser Web Lock and re-reads current data; different characters' updates merge, while an outdated tab stops saving a changed/deleted character. A deleted character is never recreated by stale autosave.

Creation, deletion, Restart and confirmed roster reset require a successful write. Failed creation keeps its draft; other failures retain the relevant screen and allow retry/back. Gameplay can continue in memory after autosave failure with a warning and Retry save. Leaving unsaved progress requires confirmation. Browsers without usable storage/locks cannot create/delete/Restart, but readable active characters can resume read-only. Unreadable combined saves offer a separately confirmed reset rather than silently clearing progress.

## Advancement

A victory earns XP equal to the monster's threat, including its rarity cost. New characters reach levels 2, 3, 4, and 5 at 5, 15, 30, and 50 total XP. Advancing from level N costs 5 × N XP. Each level grants two Skill points. The character sheet and roster detail show total XP and the next threshold. Open **Character** during exploration to spend points on Skills, or bank it for later. Skill ratings can rise above their creation cap.

After clearing the required encounters, select **Find more monsters** for a new map in the same biome or **Find in next biome** to leave it. Wave 1 is always Forest with three Slimes. Each adventure shuffles all eight biomes and uses a biome for Waves 2–4, 5–7, 8–10, and so on. The cycle repeats after all eight. An existing Forest adventure joins at the next block boundary. Wave 2 introduces other Easy monsters, wave 4 adds Medium, and wave 7 adds Hard. From Wave 2 to Wave 12, maps contain two to six distinct monsters, with the exact count limited by the wave's budget. Open **Monsters** to see each enemy's difficulty, rarity, affixes, coordinates, and status.

Easy, Medium, and Hard have base threat of 1, 2, and 3. Common monsters have no affixes or extra threat. Rare monsters add 1 threat and one affix starting at Wave 2. Epics add 2 threat and two distinct affixes starting at Wave 4. The Wave 1–12 budgets are 3, 4, 5, 7, 8, 10, 11, 13, 14, 16, 18, and 19. From Wave 13 onward, four distinct Hard Epics spend 20 threat per wave. Each wave past 13 adds one point to all four of their combat stats.

Rare monsters have blue outlines and Epics have purple outlines on the map. In battle they glow in those same colors. **Swift** doubles opening Initiative dice up to the 1,024-dice cap. Tiebreakers and Stealth detection still use the original Initiative. The other affixes scale with the base wave gear tier up to Tier 3. **Guarded** absorbs damage from the first damaging hit. **Regenerating** heals on two turns after the monster survives its first wound. **Frenzied** increases attack dice when the monster reaches half Health and stays active through healing.

Reload restores the saved layout, position, remaining monsters, defeats, and biome rotation. Restart restores the original Wave 1 map and full Health while preserving XP, levels, and gear. Use **Retry save** after an autosave failure. Acceptance also offers **Skip to next biome** for eligible maps and **Find and Spawn Boss** for quick boss tests.

A fresh character who clears the first 14 waves and all four required biome bosses enters Wave 15 at Level 9 with 222 total XP. Defeating Slymok brings the total to 223 XP. Level 10 begins at 225 XP.

## Equipment and loot

Warriors and Wizards start with Tier 1 Prowess/Resistance gear, Rogues with Prowess/Cunning, and Clerics with Cunning/Resistance. Each class starts with a weapon and armor. Each slot supports three single-Attribute bonuses of +2 per tier and three pairs that grant +1 per tier to each Attribute.

Open **Character** during exploration to preview and equip pieces from the character's inventory. A swap returns the old piece to the bag. Swaps preserve current Health and Resources up to the new maxima. Find, Resume, and Restart retain gear, inventory, and gold.

Each regular victory awards 1 to monster threat × wave gold. Common monsters have a 50% chance to drop one piece of gear. Rare and Epic monsters always drop one piece, and Epic monsters guarantee Rare-or-better item rarity. The base tier is the wave divided by four and rounded up. A drop has a 25% chance to gain a tier. An upgraded drop has a 5% chance to gain one more tier. Rarity rolls independently of tier. The odds for Common, Rare, and Epic are 70/25/5 in Waves 1–3, 60/32/8 in Waves 4–7, and 50/38/12 starting at Wave 8. Item details show **Rare** in blue and **Epic** in purple.

**Aid** heals and **Harm** deals damage at the start of the affected combatant's next two turns. Both cost and tick strength equal the item's tier. **Growth** grants one Resource per turn for the item's tier in turns. **Bind** spends up to the item's tier in Resources to lower the target's initiative successes for one round. Duplicate granted actions use the higher equipped tier. Effects expire at encounter end.


## Shops

Look for the **General Store** in the starting room on the first map of a biome block. The **Traveling Salesperson** can appear near a junction. The **Black Market** appears once during Waves 2–5 and can appear on later waves at the end of a side path. Step beside a marker to visit.

Use **Buy** or **Sell** to preview a piece, its bonuses, and any affix actions. Each purchase uses an offer's only copy and adds it to the bag. Selling removes one unequipped copy and adds gold. Shop stock and completed trades persist through reload. Restart retains gear and gold and draws a new early Black Market wave.

## Consumables

New adventures start with two Health Potions. Shops sell Health Potions, Resource Potions, and Attribute Elixirs. Use **Items** on the map or during your turn in combat. Health carries through victory and Run, and Restart restores it to full. Overextended blocks Resource Potions while its victory counter is active. One elixir can be active at a time.

## Class sanctuaries

Each new Adventure map has a 15% chance of a second hidden room. Its entrance automatically checks Cunning + Navigation once, requiring one more success than the ordinary secret room. Look for the turquoise entrance after a success. Move next to the gold symbol inside to use the service once. All specializations share their base class’s sanctuary.

- **Warrior — Weapon Master.** Hone the equipped weapon by one tier, retaining its type, attributes, rarity and affixes.
- **Wizard — Ancient Library.** Forbidden Knowledge grants one Epic piece of equipment at the wave’s base tier.
- **Cleric — Holy Shrine.** Blessing restores half of maximum Health, rounded up. Excess Health carries forward until lost. Ordinary healing cannot replenish it.
- **Rogue — Thieves’ Guild.** The Alchemist sells a choice of one Rare Health or Resource potion one tier above the wave’s base tier at standard shop prices.

## Secret rooms

Every newly generated Adventure map has one hidden room, including tutorial and boss maps. When you first pass its entrance, the game rolls Cunning + Navigation automatically. You need at least the wave’s base gear tier in successes (one on Waves 1–4, two on Waves 5–8, and so on). Changing gear or reloading does not grant another attempt. Returning to the original tutorial map after defeat preserves its search and treasure.

On success, follow the gold star into the passage. Stand next to the purple chest and choose **Open secret chest**. It contains a gold roll of 1–5 times the wave number, three consumables at the wave’s base tier, and a piece of gear one tier higher (25% chance of two tiers higher instead). Each item rolls its usual rarity. The regular chest and traps are separate. Existing maps keep their layout until the next wave.

## Chests and traps

Look for chests at the ends of side paths. Stand beside a chest and choose **Open chest** to collect a consumable or a piece of gear. Starting in Wave 2, a trap can be on the main trail or attached to the chest. Cunning + Detection can reveal the danger. Stepping onto a floor trap or opening a trapped chest triggers one attack against Defense. Survive the trap to collect the chest's contents.

## Bosses

Each biome has a boss room on its third map. Clear the regular monsters to open the room and reveal the entrance coordinates. Heal, visit shops, or change equipment before entering. Defeat the boss to unlock the next biome and earn additional XP, gold, and one guaranteed Epic item.

Meet the Dire Boar in the Forest, Black Dragon in the Swamp, Bandit Lord in the Grassland, Cave Bear in the Cave, Toxic Scorpion in the Desert, Stone Basilisk in the Badlands, Flesh Golem in the Crypt, and Ogre Hulk in the Dungeon.

Flesh Golem sheds its Left Arm at 75% Health. Arms act independently starting next round with 80% Attack, half Defense and one sixth of maximum Health, rounded up. The one-armed torso retains 75% Attack. All targets are in melee reach. Defeat the torso for one boss victory.

At half Health the Golem prepares Stitch Flesh once. Deal three Health damage to the torso before its next action to interrupt it. Otherwise it heals up to five Health and can reclaim the living Left Arm for an additional quarter of maximum Health, rounded up. At 25% Health, Falling Apart detaches all remaining arms permanently and the torso switches to Headbutt at half Attack. Destroyed arms never return. Detachment checks happen at round end.

Cave Bear enters **Ancestral Slumber** at the end of a round at or below 50% Health, then again at or below 25%. Each threshold triggers once. Each arriving spirit grants **Ancestral Fury**, adding two attack dice to every subsequent Maul even if no healing was needed. Four arrivals raise the Maul bonus from +3 to +11 dice. Two spirits approach from the back row. They reach the bear after two and three actions respectively, each restoring up to a quarter of its maximum Health (rounded up). Even melee heroes can intercept them while the bear sleeps. Finish the bear to end the fight immediately, or deal with both spirits before Maul resumes.

On a newly created tutorial map, defeating the three Slimes opens **Slymok**'s optional room. When Slymok falls, Sly guards the front and Mok can heal Sly once from the back. Tap a reachable target to switch for free. A ranged or Magic weapon lets you attack Mok immediately. Melee heroes can reach Mok after Sly falls or while using Assassin Stealth. Defeat both for 1 XP, 1–3 gold, and a Tier 1 Rare item, or take **Find in next biome** to continue. Older tutorials keep their original layout.

Read **Next boss action** before choosing your move. Active effect chits under each combatant's HP show stacks or time remaining. Tap a chit for details or open **Roll details** to review the full turn.

## Hosting

GitHub Pages serves Production at `/SimpleRpg/`, Beta at `/SimpleRpg/beta/`, and Acceptance at `/SimpleRpg/acceptance/`. Use one PR per iteration. Run **Deploy game builds** from `main` to test an exact green PR head on Acceptance. Merging a tested iteration promotes it to Beta. Production releases and rollbacks require a manual selection. See the [deployment guide](docs/superpowers/acceptance-hosting.md) for inputs, verification and recovery.

With Playwright Chromium installed, run `node scripts/verify-deployment.mjs https://natebuwalda.github.io/SimpleRpg/ [expected-main-entry]`. The verifier runs release-specific browser checks on both paths. Iterations 29 and 30 check the Dire Boar gate, Charge warning, Epic reward persistence, and isolated saves.
