import { emptySkills } from '../src/game/skills';

// Keep prior dice fixtures comparable while allocating the remaining starting points.
export function sampleSkills(melee = 2, detection = 2, lore = 1) {
  const skills = { ...emptySkills(), melee, defense: melee, detection, magic: lore, medicine: lore, arcana: lore };
  let remaining = 12 - Object.values(skills).reduce((sum, rating) => sum + rating, 0);
  for (const key of ['evasion', 'diplomacy', 'willpower'] as const) {
    skills[key] = Math.min(5, Math.max(0, remaining));
    remaining -= skills[key];
  }
  return skills;
}


export function legacyIdentity(checkpoint: import('../src/game/types').Checkpoint) {
  return {
    character: { ...checkpoint.character, skills: { combat: 2, subterfuge: 2, lore: 1 } },
    progression: { ...checkpoint.progression, investments: { ...checkpoint.progression.investments,
      skills: { combat: 0, subterfuge: 0, lore: 0 } } },
  };
}
