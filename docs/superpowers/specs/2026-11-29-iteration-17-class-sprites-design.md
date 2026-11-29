# Iteration 17 Class Sprites

Show the chosen Warrior, Wizard, Rogue, or Cleric in the overworld and on the battle stage. Use the saved class ID to select the artwork for each adventure.

## Overworld

The existing 64×32 transparent class sheets provide two 16×16 poses for each direction. The hero faces the direction of each successful tile move. The first step in a new direction uses pose A. Continued steps in that direction alternate A and B. The hero holds the last pose while stationary. Blocked movement and UI redraws leave the pose alone.

New Game, Resume, and Restart start with the hero facing down in pose A. Run and Back to clearing restore the pose held before the encounter. Facing and pose live in the scene for the current session.

## Battle

Export one 32×32 right-facing pose per class from pose A in the enlarged walk artwork. Place the hero at the left of the existing stage, facing the enemy. Use the same static hero artwork on the victory and defeat stages. Keep the PNGs transparent and retain pixel edges.

## Art approach

Use the existing tile sheets for movement. Export battle sprites independently from the enlarged artwork. This keeps more detail in the sword, staff, dagger, and mace than enlarging a 16×16 frame. Apply nearest-neighbor filtering in the scene.

## Acceptance

Verify each of the four classes in both views. Check all four directions, pose alternation, a blocked move, and a viewport scroll. Check Run, victory, Resume, Restart, and switching between characters. Verify the assets load under both production and acceptance base paths.
