import { UNUSED_SKILLS } from '../game/skills';

export function unusedSkillSummary(): string {
  return Object.entries(UNUSED_SKILLS)
    .flatMap(([group, names]) =>
      names.map((name) => `<p><span>${group} · ${name}</span> <strong>Unused</strong></p>`),
    )
    .join('');
}
