# Iteration 25 consumables

Health carries forward after victory. Consumables give players a recurring reason to spend gold and can be used during exploration or on the player's turn in combat.

## Items and effects

Rarity determines N. Common is 1, Rare is 2, and Epic is 3. M is item tier.

| Item | Effect |
| --- | --- |
| Health Potion | Restore N + M Health, up to maximum Health. |
| Resource Potion | Restore M Resources, up to available capacity. Apply Overextended for 4 − N encounter victories. |
| Attribute Elixir | Add N to one named Attribute for 1 + M encounter victories. Prowess, Cunning, and Resistance elixirs are distinct items. |

Overextended blocks Resource Potions only. A potion that would restore zero stays in the bag and uses no action. A Wizard's Shield reservation occupies part of their maximum Resources, so a potion can fill only the available portion. A Warrior who uses a Resource Potion on the map starts the next encounter with the granted Resources and can open with Execute if the normal threshold is met. The charge is used on entry. Rogues and Clerics restore their existing carried balances. Wizards start each encounter full and have room for a potion after spending Resources in combat.

One Attribute Elixir can be active at a time. Drinking another replaces the bonus and timer. Preview the replacement before use. Apply the bonus alongside equipment when deriving stats. Raising maximum Health or Resources leaves the current balance as it was. If a maximum falls, cap the balance at the new maximum. Preserve a Wizard's Shield reservation up to the new maximum and cap available Resources to the space left. An in-combat elixir updates derived stats for later actions. Use the existing initiative successes and updated raw Initiative for tiebreakers starting next round.

## Turn and encounter timing

Exploration use resolves immediately. Combat use consumes a normal player turn and resolves after any scheduled Aid or Growth ticks. If the enemy acts first and defeats the player, the item stays in the bag. Use the projected player-turn state to show whether a potion can help, and check the actual effect again before consuming it.

Persist end-of-combat Health on victory or Run. Restart restores full Health.

An elixir used before or during a won encounter counts that victory. Overextended from a combat-use Resource Potion starts counting with the first victory after that fight. Overextended from an exploration-use potion starts counting with the next victory. Run advances neither timer. Defeat clears Overextended. Restart clears Overextended, the active elixir, and any unused Warrior charge. Owned consumables carry through Restart.

## Acquisition and prices

Consumables are shop purchases, with two Common Tier 1 Health Potions as a one-time starter allocation. Monster loot is unchanged. Each starter potion restores 2 Health.

Like shop gear, shop consumables use the base tier, ceil(wave / 4). Multiply the following prices by tier.

| Rarity | Buy at Tier 1 | Sell at Tier 1 |
| --- | ---: | ---: |
| Common | 3 gold | 1 gold |
| Rare | 6 gold | 2 gold |
| Epic | 9 gold | 3 gold |

Proposed stock per appearance, alongside gear:

- General Store carries two Common Health Potions, one Common Resource Potion, and one Common elixir for a randomly selected Attribute.
- Traveling Salesperson carries a potion and an elixir using the wave rarity odds. The regular special is the existing discounted gear offer.
- Black Market carries a Rare potion and an elixir that is Rare with a 25% chance of being Epic.

Potion type is Health or Resource with equal odds when a shop's stock calls for a random potion. All shops sell from fixed stock and buy one owned consumable at a time. Sold copies disappear. Purchase prices stay above resale.

## Interface and saves

Show the effect, quantity, and Use button in an Items panel during exploration and combat. Show the active elixir and Overextended counter. Explain unavailable uses. Add consumable details to the existing Buy and Sell screens.

Save inventory, Health, Resources, and effects together when using an item on the map or saving an encounter result. Reloading during unfinished combat resumes the last safe checkpoint as it does today. Victory, Run, and defeat record items actually consumed. A failed save retries the same outcome. Shop trades use the existing locked transaction.

Preserve old maps, gear, gold, and existing shop stock. Grant the two starter potions once when migrating an existing Wave 1 adventure. Shops gain consumable stock on newly generated maps.
