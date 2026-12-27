# Simple RPG 0.3 · Wizard family art prompt

Create the Wizard advancement family in the established faux 16-bit pixel art style. Use the supplied original Wizard for character continuity and the Warrior paths for pixel density, scale and alignment. Start with a side-by-side combat lineup at native size and at phone scale for approval, then finish the three assets per character. Prioritize the first three paths for Iteration 37. The fourth is a future reference for Iteration 43.

- **Archmage** (`archmage`) is the original Wizard grown into a master. Keep the dark hair, youthful profile, unmistakable floppy blue hat, gold diamond clasp and blue cloak. Give the hat a more elaborate gold band, the cloak a layered mantle and the staff a suspended star crystal. A floating open book and composed posture suggest Meditation and mastery of the full spellbook. Cobalt, midnight blue, antique gold and cool white.
- **Evoker** (`evoker`) pours every spare point into a bigger explosion. A forward lean, swept-back hair, short split coat and heavy casting gauntlet cradling a volatile ember make a bold diagonal silhouette. Charcoal, vermilion, copper and a white-hot center. Reckless grin. Keep the blast contained so the figure stays legible.
- **Abjurer** (`abjurer`) weakens enemies, sustains auras and stores absorbed blows in Arcane Bomb while attacking with Magic. Tall, planted posture, broad high collar, long geometric robes, and a ring-headed staff with a few floating ward fragments. Teal, ivory, deep jade and pale cyan. Calm and watchful. Leave negative space inside the ring.
- **Necromancer** (`necromancer`, later milestone) commands undead servants. Narrow hood, asymmetrical bone mantle, crooked lantern staff and eerie green soul light. Plum, ash, bone and sickly green. Keep the servant separate from the character art.

All four descend from Wizard. Preserve consistent facial features, palette and equipment across each character’s three views. Make each outline readable in monochrome. Use crisp pixel clusters, deliberate outlines and transparent backgrounds. Avoid antialiasing, soft glows, ground shadows, scenery, lettering and clipping. The game draws the ground shadow.

## Export contract

For each ID export three individual RGBA PNGs using the lowercase ID in place of `<id>`.

- `<id>-portrait.png` — 128×128 head and shoulders, matching the Wizard’s right-facing three-quarter framing.
- `<id>.png` — 128×64 walking atlas. Four columns by two rows of 32×32 frames with no gutters. Both rows face down, left, right, up in that order. Row one is stride A, row two stride B with opposite leading foot. Keep feet on row 29 of each cell (zero-based) and the center stable.
- `<id>-battle.png` — 128×128, facing right, full body in a battle-ready stance. Match the Champion and Berserker visual scale and foot baseline 124 px from the top. Keep weapons, hats and magic inside the frame.

Deliver one ZIP with the runtime PNGs, a separate labeled preview sheet, and a short dimensions and alignment check. Keep artwork for the future Necromancer in a separate folder.
