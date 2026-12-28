import { emptySkills } from '../src/game/skills';

// Keep prior dice fixtures comparable while allocating the remaining starting points.
export function sampleSkills(melee = 2, detection = 2, lore = 1) {
  const skills = {
    ...emptySkills(),
    melee,
    defense: melee,
    detection,
    magic: lore,
    medicine: lore,
    arcana: lore,
  };
  let remaining = 12 - Object.values(skills).reduce((sum, rating) => sum + rating, 0);
  for (const key of ['evasion', 'navigation', 'willpower'] as const) {
    skills[key] = Math.min(5, Math.max(0, remaining));
    remaining -= skills[key];
  }
  return skills;
}

export function legacyWorld({ bossRoom: _bossRoom, ...world }: import('../src/game/types').WorldDefinition) {
  return {
    ...world,
    version: 4,
    encounters: world.encounters.map(({ id, species, position }) => ({ id, species, position })),
  };
}

export function legacyIdentity(checkpoint: import('../src/game/types').Checkpoint) {
  return {
    world: legacyWorld(checkpoint.world),
    initialWorld: legacyWorld(checkpoint.initialWorld),
    character: { ...checkpoint.character, skills: { combat: 2, subterfuge: 2, lore: 1 } },
    progression: {
      ...checkpoint.progression,
      investments: { ...checkpoint.progression.investments, skills: { combat: 0, subterfuge: 0, lore: 0 } },
    },
  };
}
