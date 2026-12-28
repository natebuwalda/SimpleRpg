# Iteration 38 Cleric playtest

## Acceptance result

Dot passed revision `b2eed06` after nine natural-roll wins and controlled checks with level 10 Clerics against Wave 23 Epics. No gameplay bugs were confirmed. Save and reload checks passed, and all twelve deployed portraits, walking atlases and battle sprites matched the supplied art.

| Path | Observation |
| --- | --- |
| Hierophant | Midpoint pools reached 40 Smite, 33 Heal and 35 Defense dice. Two Epics fell in seven rounds, leaving 28/31 Health. Balance restored the midpoint from empty Devotion. |
| Paladin | Against the same Ghast, full Inspiration and full Fear each won in 15 rounds. Inspiration prevented all Health loss. Repeatedly switching direction took 26 rounds. |
| Priest | Two Prayers followed by Divine Wrath dealt 26 damage to Ghast and 22 through Wyrm’s Guarded. Both fights ended at full Health in three rounds. Divine Intervention left the Priest at 1 Health and Deliverance blocked the next damaging hit. |
| Cultist | A melee build struggled to cover Pact costs. With a Magic weapon, empty Devotion, Ruin 3 and Hunger 1, attacks dealt 9–10 damage and recovered the four Health spent each turn. Ghast fell in seven rounds at 13/31 Health. Absolution canceled upkeep before healing. Fatal upkeep also applied when fleeing. |

## Next balance pass

- Compare Priest burst and Sanctuary against faster enemies that can interrupt the two turns of Prayer.
- Test whether changing direction gives Paladins a useful response to changing threats. Use sustained Inspiration and Fear as baselines.
- Keep the Cultist’s build choices in view when testing Hunger against high Defense enemies.

## Landscape follow-up

Dot saw about six pixels of Run clipped at 844×390. A local regression test stacks an active elixir and Divine Intervention, returns to the top of the page and checks that the entire button is visible. The layout now places the Devotion meter inline and tightens spacing in short landscape battles. Combat rules are unchanged.
