# Monster sprites

Each review sheet shows three species. Read each row from left to right.

| Family | Easy · Green | Medium · Blue | Hard · Red |
|---|---|---|---|
| Jelly | Slime | Ooze | Pudding |
| Bandit | Thug | Enforcer | Raider |
| Wolf | Warg | Hellhound | Cerberus |
| Undead | Zombie | Ghoul | Ghast |
| Bug | Fly | Bombardier | Mantis |
| Dragon | Drake | Wyvern | Wyrm |

## Battle

The left-facing battle sprites are transparent 40×40 PNGs in `public/sprites/monsters/`, named `<species-id>-battle.png`. The visible baseline is at row 37, counting from zero. Each family uses a common export scale to preserve the size differences between its three species.

## Overworld

The simplified map markers are transparent 16×16 PNGs in the same directory, named `<species-id>-map.png`. Place them at the tile’s top-left. Their visible baseline is at row 13, counting from zero, and their longest dimension is 10–12 pixels. The corresponding review sheets end in `-map-sheet.png`.

Use nearest-neighbor filtering when enlarging either set.
