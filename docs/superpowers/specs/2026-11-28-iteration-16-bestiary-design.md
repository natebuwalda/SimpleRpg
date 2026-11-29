# Iteration 16 Bestiary and Wave Budgets

Make waves test different builds by drawing monsters with distinct strengths. Each wave has three encounters on the map, with one monster per fight.

## Bestiary

Each entry lists **Health / Attack / Defense / Initiative**. Easy, Medium, and Hard initially cost 1, 2, and 3 threat points. Store threat cost separately from the four stats so playtesting can inform future ratings.

| Family | Easy | Medium | Hard |
|---|---|---|---|
| Jelly | Slime **3 / 3 / 3 / 3** | Ooze **7 / 5 / 5 / 3** | Pudding **12 / 7 / 8 / 5** |
| Bandit | Thug **3 / 4 / 3 / 3** | Enforcer **5 / 5 / 5 / 5** | Raider **8 / 8 / 8 / 8** |
| Wolf | Warg **2 / 3 / 3 / 5** | Hellhound **4 / 5 / 4 / 8** | Cerberus **6 / 8 / 6 / 12** |
| Undead | Zombie **4 / 2 / 5 / 2** | Ghoul **6 / 4 / 7 / 3** | Ghast **9 / 6 / 11 / 6** |
| Bug | Fly **3 / 5 / 2 / 3** | Bombardier **5 / 8 / 3 / 4** | Mantis **7 / 12 / 5 / 8** |
| Dragon | Drake **4 / 4 / 2 / 3** | Wyvern **5 / 7 / 3 / 5** | Wyrm **8 / 10 / 5 / 9** |

## Wave generation and scaling

Wave 1 always starts with three Slimes. Starting at wave 2, each wave contains three distinct species. Easy monsters from all six families become eligible at wave 2. Medium monsters enter at wave 4 and Hard monsters at wave 7.

| Waves | Budget | Eligible mixes |
|---|---:|---|
| 1 | 3 | Slime, Slime, Slime |
| 2–3 | 3 | Easy, Easy, Easy |
| 4–5 | 4 | Easy, Easy, Medium |
| 6 | 5 | Easy, Medium, Medium |
| 7 | 5 | Easy, Medium, Medium or Easy, Easy, Hard |
| 8–9 | 6 | Medium, Medium, Medium or Easy, Medium, Hard |
| 10 | 7 | Medium, Medium, Hard or Easy, Hard, Hard |
| 11 | 8 | Medium, Hard, Hard |
| 12 | 9 | Hard, Hard, Hard |
| 13+ | Wave number − 3 | Hard, Hard, Hard, with scaling |

- Choose at random among tier mixes with at least one eligible roster. Sample three distinct species in that mix whose costs total the composition budget. Shuffle the resulting roster when assigning monsters to the three distinct walkable tiles. Keep the existing exclusions for the player tile and the original starting tile.
- Composition spends up to 9 points. At budget 9 the roster contains three Hard monsters at base stats. Each point above 9 adds +1 to Health, Attack, Defense, and Initiative on every monster in that wave. Wave 13 adds +1 and wave 14 adds +2. Keep the existing maximum wave and dice limit.
- A victory in a bestiary wave awards XP equal to that monster’s base threat rating. Easy grants 1 XP, Medium grants 2 XP, and Hard grants 3 XP. A full clear grants the wave’s composition budget in XP, up to 9. Scaling above budget 9 affects combat stats. Existing XP curves and equipment unlocks still apply.
- Monsters use the existing one-on-one attack, defense, and initiative rules. A faster monster raises the Rogue’s Stealth detection pool through the same Initiative stat.
- Show the current wave’s monsters in exploration with names, difficulty, and location. Battle headings, turn order, and combat feedback use the encountered monster’s name. Use **Find more monsters** to start the next wave after the current three are defeated.

## Saves and Restart

- Store a stable species ID beside each encounter ID and tile. Save roster selection, placements, wave number, and unlock changes in one locked write. Resume uses the saved roster and placements. Running from a fight leaves that monster in its existing spot.
- Use roster v15 and checkpoint v14. Upgrade older saves with their existing Slime positions, defeated encounters, and current wave intact. Complete the migrated wave under its original rules, with wave number + 2 in each Slime stat and wave number XP per victory. Mark that wave as using the prior rules and apply the bestiary and threat-based XP when the player starts the next wave. Preserve advancement, Health, Resources, and equipped gear.
- Restart restores the original wave 1 Slime placements. The character retains their progression, gear, and unlocked equipment tiers. Production and acceptance retain separate saves.

## Approaches considered

An exact three-encounter budget makes wave difficulty easy to tune while letting a wave concentrate risk in one Hard encounter or spread it across Medium encounters. Both mixes award the same total XP on a full clear. A budget ceiling would permit lower-threat waves with smaller rewards. A variable encounter count would change how many fights players need to clear a wave.

## Playtest target

Aim for most reasonably geared characters to reach their first defeat around wave 15. Treat this as a balance target across classes and builds. A fresh character who clears the first 14 waves earns 81 XP and enters wave 15 at level 6, where all monsters have +3 to each base stat. In exploratory runs, record the first defeat’s wave and species, the player’s gear and level, and whether the player had a chance to act. Use several runs to distinguish a recurring difficulty spike from one unusual roll.

## Acceptance

- Verify all 18 entries, wave 1’s three Slimes, distinct species from wave 2, and tier eligibility at waves 4 and 7. Script random choices to exercise both mixes in waves 7, 8, and 10.
- Verify unscaled Hard stats at wave 12, the +1 and +2 bonuses in waves 13 and 14, and the dice limit at the final supported wave. Compare fast, durable, and high-attack enemies in combat, including Rogue detection.
- Verify that individual Easy, Medium, and Hard victories grant 1, 2, and 3 XP respectively. Clear both valid wave 7 mixes for 5 total XP and a scaled Hard wave for 9 total XP. An interrupted or retried save credits each defeated monster once.
- Verify reload, Run, defeat, and Restart. Migrate a partially cleared older wave, finish it with its original stats and XP, then Find a bestiary wave. Check failed writes and simultaneous Find requests preserve one saved roster and never replace the prior wave on failure.
