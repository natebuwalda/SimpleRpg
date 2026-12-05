# Combat turn results

Make the latest combat turn easy to scan on a phone. Keep the result below the combat buttons and show the same layout for the final turn on victory or defeat.

## Approach

Use one compact row per event in resolution order. A totals-only summary would take less space, but would obscure when an effect mattered, such as Growth funding Aid or Venom ticking before an action. Give each row a short action or effect label, a Health result where applicable, and brief context for Resource changes, blocks, skips, or expirations. Rows can wrap naturally on narrow screens.

| Health result | Accent | Examples |
| --- | --- | --- |
| Player deals damage | Orange | Basic attacks, Nuke, Smite, Exploit, Harm |
| Player restores Health | Green | Heal, Aid, Health Potion |
| Monster deals damage | Red | Attacks, counters, Venom |
| Monster restores Health | Blue | Regenerating, Stitch Flesh |

Color the Health amount and outcome. Keep actor or effect names visible in text so the color is supplementary. Use neutral text for zero damage, zero healing, absorption, Resource changes, and other non-Health effects. An instant defeat such as Execute should state the outcome directly without inventing a damage amount.

Use the resolved events already recorded by combat. Keep the attack preview before the first turn, exact dice and successes in **Roll details**, and the existing screen-reader announcement. Keep this change within presentation and verify all four colors, neutral results, event order, and wrapping at 320 CSS pixels.
