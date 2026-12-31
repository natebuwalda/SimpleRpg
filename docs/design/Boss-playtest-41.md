# Iteration 41 — Combat formations

## Solo rules

The equipped weapon locks the hero’s row for the fight. Melee and unarmed characters stand in front. Ranged and Magic weapons put the hero in back. Casting a spell does not reposition the caster.

| Attack | Reach |
| --- | --- |
| Melee | From the front, hit the opposing front. A stealthed Assassin can pass through to the back. |
| Ranged | Shoot from the back into either row. |
| Single-target Magic | From the front, hit the opposing front. From the back, hit either row. |
| Area attacks and companions | Ignore rows. |

A living, awake front line screens the back. When the front falls or stops screening, the back is exposed. This also lets enemies engage a solo back-row hero. Relax row restrictions only if they leave no possible attack. Weapon, skill and cost requirements still apply.

## Encounter sequence

1. Derive position and verify reach in duels and against a two-target test formation.
2. Give enemies individual initiative and effects. Let players change targets for free, revalidate before spending a turn and retarget when a foe falls.
3. Teach targeting with Slymok. On defeat, split into Sly in front and Mok healing from behind. Delay their turns and settle victory once. Test that melee can outpace healing.
4. During Cave Bear’s Ancestral Slumber, draw spirits toward the sleeping bear. Let melee intercept them while the bear sleeps.

## Iteration 40 baseline for the Iteration 42 boss pass

When the Stone Basilisk warns of Petrifying Gaze, what would make a player change their next action? Its warning and Gaze occupy two out of every three actions. The current penalty subtracts two initiative successes for one round.

At Wave 23, Gaze fired in 913 of 1,000 Speed Champion fights. In only 21 fights did it reverse the order for a subsequent round. Against Defense Champions, it fired in 936 fights and changed order in 194. Those Champions still finished 860 fights untouched.

Start by testing a response to the warning. Compare the benefit of spending a turn on protection against attacking through the warning. Keep the response available to solo characters at every level. Verify the warning and consequence in the combat log, especially when companions act between the hero and the boss. The response and its cost are open design decisions.

## Wave 23 baseline

Each row has 1,000 fights per build. Untouched means the hero ended at full Health. Neither strategy heals. The last row samples a random Hard species with two fixed affixes.

| Opponent | Defense wins | Defense untouched | Speed wins | Speed untouched |
| --- | ---: | ---: | ---: | ---: |
| Dire Boar | 100.0% | 72.1% | 89.7% | 1.9% |
| Black Dragon | 100.0% | 79.0% | 93.6% | 2.4% |
| Bandit Lord | 100.0% | 74.2% | 83.2% | 1.7% |
| Cave Bear | 100.0% | 73.5% | 93.7% | 1.7% |
| Toxic Scorpion | 100.0% | 73.1% | 78.5% | 0.5% |
| Stone Basilisk | 100.0% | 86.0% | 99.4% | 6.6% |
| Flesh Golem | 100.0% | 81.9% | 91.5% | 1.8% |
| Ogre Hulk | 100.0% | 67.4% | 69.3% | 0.3% |
| Swift/Regenerating Hard Epic | 100.0% | 63.9% | 70.0% | 0.9% |

A blanket attack increase risks overtuning the Speed matchup. Dire Boar already landed 942 of 1,050 charges against Speed and 156 of 1,168 against Defense. Toxic Scorpion applied Venom in 995 Speed fights and 269 Defense fights.

## Method and limits

- Tested the gameplay in PR #54 at 162df42. Waves 10 and 16 used level 10. Wave 23 used level 13. Eight biome bosses and one Epic comparison per wave yielded 54,000 encounters. Tutorial Slymok was excluded.
- Both Champions started with Prowess 4, Cunning 1, Resistance 3 and four points each in Melee, Defense and Speed. Each level added one Melee and one point in the named skill. Both used a wave-tier Prowess melee weapon. The Defense build wore Resistance armor and the Speed build wore Cunning armor of the same tier.
- Start each encounter at full Health. Execute when legal, otherwise use Momentum when legal below three stacks, otherwise Strike. No potions, gear actions or Rally. No fight reached the 100-round safety cutoff.
- Matched combat seeds across builds and opponents using Mulberry32 with wave × 10,000 + trial index, starting at zero. Epic species used a separate seed of wave × 300,001 + trial index.
- This baseline measures two complete Champion builds. Before changing other bosses, compare other paths, including Stealth, Rage, delayed casting and persistent armies. Keep party formation and crafting separate from this pass.
