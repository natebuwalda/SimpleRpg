# Simple RPG 0.3 · Iteration 38 · Cleric family

Create four Cleric advancement paths in Simple RPG’s established faux 16-bit pixel art style. Use the PNGs in this pack as visual references. Start with the combat lineup and pause for approval before making portraits and walking frames.

## First checkpoint

Show the original Cleric followed by **Hierophant, Paladin, Priest and Cultist**, all facing right on a common foot line. Show one labeled lineup at 128 px per character and one at 64 px per character over the supplied Forest battle background. Scale the original Cleric up 2× with nearest-neighbor sampling for the 128 px comparison. Include the four individual transparent combat PNGs for in-game testing. Keep labels on previews only.

At phone size I should still see four different shapes — a balanced sun staff, a forward greatsword, a sheltering arch and a crooked covenant flame. Use a shared four-point gold star derived from the Cleric’s staff as a small family detail. Devotion is a resource, with no moral alignment attached.

## Character direction

### Hierophant · `hierophant` · Advanced Cleric

The original Cleric has mastered both Smite and Heal. Balance returns Devotion to the midpoint, where the Hierophant is strongest. Keep the warm brown hair, face, ivory hood, gold trim and circular throat clasp. Build a layered ceremonial shoulder cape over the original robes. Give the upright staff a horizontal crossbar with two equal hanging sun discs and the original star at its center. A calm, level gaze and a steady stance sell the idea of balance. Use warm ivory, honey gold, chestnut and a restrained royal blue accent. Keep the paired discs readable at small scale.

### Paladin · `paladin` · Cleric subclass

A melee fighter who can play as a high-Devotion Inquisitor, a low-Devotion Tyrant or a hybrid. **One character and one asset set for all three builds.** Plant the leading boot forward, brace a broad two-handed greatsword diagonally toward the enemy and let a long split tabard fall between heavy greaves. Use an open-faced steel helm, a stern expression, midnight steel plate, oxblood cloth and pale gold sunburst engraving. A bright blade edge and dark fuller suggest both extremes. Keep the sword prominent and the off-hand on the grip. Leave the tower shield to Guardian.

### Priest · `priest` · Cleric subclass

High Devotion sustains Sanctuary, a constant protective shield. The Priest can spend that protection on Miracles, from restoration to direct divine damage. Give them an uncovered head, swept-back silver hair, a compassionate but determined face and a tall, flowing silhouette. An open palm faces the enemy while the other arm holds a closed prayer book to the chest. Two curved, feather-like pieces of a gold mantle rise behind the shoulders to form a sheltering arch. Use pearl white, sunrise gold and clear sky blue. Keep the space above the head open. No hood, ring staff, permanent bubble or floating spell text.

### Cultist · `cultist` · Cleric subclass

The Cultist bargains with dark forces at low Devotion, paying Health each turn to sustain multiple Pacts. Show someone making a dangerous calculation with a knowing half-smile. Use a low, asymmetric stance, a deep wine-colored cowl pushed back from the face, a ragged half-cape and one wrapped forearm extended toward a small crimson flame. A few angular links lead from a broken star clasp to the flame. Give it a vivid pale core that survives reduction. Use black plum, dried red, tarnished brass and bone linen. Keep the face human and readable. No undead servants, skull staff, gore or separate creature in the sprite.

## Final delivery after approval

Deliver one ZIP with **12 individual transparent RGBA PNGs** in `runtime/`. Substitute the four lowercase IDs above for `<id>`. Preserve each character’s face, equipment, colors and dominant silhouette across all three views. Simplify small details deliberately for the walking frames.

| Filename | Export requirements |
| --- | --- |
| `<id>-battle.png` | 128×128 full body facing right, ready for combat. Center the stance horizontally and use the same foot line as Champion and Archmage, 124 px from the top. Match their body scale. Keep all equipment inside the canvas. |
| `<id>-portrait.png` | 128×128, right-facing three-quarter head and shoulders. Match the original Cleric’s crop and head scale. Keep the eyes clear. |
| `<id>.png` | 128×64 walking atlas. Four 32×32 cells across, two rows, no margins or gutters. Both rows run **down, left, right, up**. Row one is stride A, row two stride B with the opposite foot leading. Center each figure consistently and ground the feet on local row 29, counting from zero. |

Use crisp pixel clusters, strong outlines and hard-edged highlights. Keep cast shadows, status effects, text, scenery, soft glows and antialiased fringes out of the runtime PNGs. The game draws ground shadows. No alternate Devotion forms, ability icons or animations are needed.

Put a labeled contact sheet, enlarged walking frames and a short check of dimensions, transparency, facing, stride order and foot alignment in `previews/`. Check the silhouettes against both bright and dark backgrounds.

## Reference pack

- `references/base/` contains the original Cleric and Wizard. Use Cleric for continuity. Compare Wizard with Archmage to judge how far an advanced base class can evolve.
- `references/paths/` contains complete Champion, Archmage, Abjurer and Evoker sets for density, portrait framing, walking scale and combat alignment.
- `references/comparison/` contains Guardian combat art to distinguish Paladin from the shield specialist.
- `references/backgrounds/` contains Forest and Crypt battle scenes for contrast checks. These are preview backdrops only.
