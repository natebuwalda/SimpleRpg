# Iteration 37 Wizard playtest

These are first-pass balance observations. They describe scripted single encounters using the combat engine with prototype aura rules and separate random streams for aura rolls. They do not estimate campaign win rates.

## Setup

Use the playtest console to create a copy. At Waves 10, 15, 20 and 25 use levels 10, 10, 12 and 14 respectively. The simulated Wizard starts with Prowess 1, Cunning 4, Resistance 3 and 12 starting Skill points in Magic 3, Arcana 4, Defense 3 and Speed 2. Invest one point per level gained in Defense and one in Arcana for Archmage and Evoker or Magic for Abjurer. Equip a common Cunning magic weapon and Resistance armor at the wave's base gear tier.

Each strategy started at half Health rounded up with full Resources. Each faced the first monster from the same 1,000 seeded Adventure wave draws per wave, without consumables. The simulator restarted the dice stream each round. No bosses, gear affix actions or carryover between encounters were included.

## Earlier results before the shared Preparation limit and additive Explosion

Each cell gives victories out of 1,000 and mean rounds across all attempts.

| Strategy | Wave 10 | Wave 15 | Wave 20 | Wave 25 |
| --- | --- | --- | --- | --- |
| Archmage prepares Nuke, casts until empty, then meditates | 1000 / 2.00 | 996 / 2.05 | 980 / 2.19 | 989 / 2.24 |
| Evoker reserves all but two for Explosion, casts twice, then uses Magic | 1000 / 2.00 | 997 / 2.00 | 991 / 1.99 | 994 / 2.00 |
| Abjurer reserves one third for Enfeeblement, Rest 2 and Immolation 5, then uses Magic | 998 / 5.15 | 953 / 10.09 | 830 / 13.52 | 830 / 18.16 |
| Abjurer reserves one third for Enfeeblement, the balance less five for Retribution and five for Immolation, discharging as soon as charged | 999 / 5.13 | 964 / 9.46 | 864 / 11.88 | 898 / 14.12 |
| Abjurer reserves everything for Retribution and discharges as soon as charged | 1000 / 3.99 | 972 / 8.29 | 920 / 8.35 | 944 / 8.57 |

## Acceptance results

Dot passed revision `9262875` with six wins, one defeat and no confirmed bugs. Matched level 10 Wizards faced Wave 23 Hard Epics with Tier 6 gear and 31 Resources. Shield preserved Archmage spell power. An Evoker hit for 35 through Guarded in one fight and dealt zero after Concentration fell to 31% in another. An Abjurer reserved 25 for Retribution and lost five Health across two hits, then discharged 50 stacks for 40 damage.

Keep the current tuning for now. During the broader balance pass, compare concentrated Retribution with mixed auras against both light and heavy hitters. Measure Immolation damage per turn and turns to victory as enemy Defense rises. Repeat the comparison against late-wave bosses and start Exploration encounters with depleted Resources to test recovery options for all three paths.

## Questions for testing

- The Archmage never needed Meditation in these encounters. Try Explore with depleted Resources and a heavily reserved Shield. Check whether the turn spent recovering is worthwhile.
- Test whether an all-in Retribution opener crowds out other choices. Compare against opponents that rarely penetrate Defense.
- Try moving Defense points into Speed. Check how often taking damage during setup weakens Enfeeblement and whether Rest can reverse that decline.
- Try bosses and alternate gear before settling on numerical changes. The current high-tier gear substantially raises both capacity and survivability.

## Shared Preparation and additive Explosion

All Wizard paths now share a reservation budget of Cunning + Arcana across all slots including Rest. Explosion adds one damage per reserved point before Concentration. In the half-Health tests on Waves 20 and 25, an Evoker with four Arcana and further investment in Magic and Defense won on the first cast in 64.05% of ordinary encounters and 5.95% of boss encounters. The Arcana and Defense build still won on the first cast in 98.30% and 95.60% respectively. Both reserved as much as possible while leaving at least two casts. Revisit this gap in the broader balance pass.
