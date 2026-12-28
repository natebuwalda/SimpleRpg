import type { CharacterData, CharacterRatings, LegacyCharacter } from './character';
import { MAX_COMBAT_POOL } from './dice';
import {
  ACTIVE_SKILLS,
  emptySkills,
  LEGACY_SKILL_KEYS,
  SKILL_KEYS,
  SKILL_POINTS_PER_LEVEL,
  type SkillKey,
} from './skills';

const attributeKeys = ['prowess', 'cunning', 'resistance'] as const;
export type Rating =
  { group: 'attributes'; key: (typeof attributeKeys)[number] } | { group: 'skills'; key: SkillKey };
export type XpCurve = 'flat-v1' | 'linear-v1';
export type ProgressionData = { curve: XpCurve; level: number; xp: number; investments: CharacterRatings };

const MAX_PLAYER_LEVEL = Number.MAX_SAFE_INTEGER - 10;
const LEGACY_XP_PER_LEVEL = 5n;
const LINEAR_XP_MULTIPLIER = 5n;

export function maxLevel(curve: XpCurve): number {
  // The saved XP remainder must fit in a safe integer even at the last level.
  return curve === 'flat-v1'
    ? MAX_PLAYER_LEVEL
    : Math.min(MAX_PLAYER_LEVEL, Number((BigInt(Number.MAX_SAFE_INTEGER) + 1n) / LINEAR_XP_MULTIPLIER));
}

export function xpForLevel(level: number, curve: XpCurve): bigint {
  const levelsGained = BigInt(level - 1);
  return curve === 'flat-v1'
    ? LEGACY_XP_PER_LEVEL * levelsGained
    : (LINEAR_XP_MULTIPLIER * levelsGained * (levelsGained + 1n)) / 2n;
}

export function createProgression(curve: XpCurve = 'linear-v1'): ProgressionData {
  return {
    curve,
    level: 1,
    xp: 0,
    investments: {
      attributes: { prowess: 0, cunning: 0, resistance: 0 },
      skills: emptySkills(),
    },
  };
}

export class Progression {
  constructor(private readonly data: Readonly<ProgressionData>) {}
  awardXp(amount: number): ProgressionData {
    return this.creditXp(amount).progression;
  }

  private get totalXp(): bigint {
    return xpForLevel(this.data.level, this.data.curve) + BigInt(this.data.xp);
  }

  creditXp(amount: number): { progression: ProgressionData; creditedXp: number } {
    if (!Number.isSafeInteger(amount) || amount <= 0) {
      return { progression: this.data, creditedXp: 0 };
    }
    const { curve } = this.data;
    const previousTotal = this.totalXp;
    const lastLevel = maxLevel(curve);
    const cappedTotal = xpForLevel(lastLevel + 1, curve) - 1n;
    const requestedTotal = previousTotal + BigInt(amount);
    const nextTotal = requestedTotal > cappedTotal ? cappedTotal : requestedTotal;
    const creditedXp = Number(nextTotal - previousTotal);
    if (creditedXp <= 0) return { progression: this.data, creditedXp: 0 };

    let level = this.data.level;
    let upper = lastLevel;
    while (level < upper) {
      const middle = level + Math.ceil((upper - level) / 2);
      if (xpForLevel(middle, curve) <= nextTotal) level = middle;
      else upper = middle - 1;
    }
    const xp = Number(nextTotal - xpForLevel(level, curve));
    return { progression: { ...this.data, level, xp }, creditedXp };
  }

  get availablePoints(): bigint {
    const { attributes, skills } = this.data.investments;
    return (
      BigInt(this.data.level - 1) * BigInt(SKILL_POINTS_PER_LEVEL) -
      [...Object.values(attributes), ...Object.values(skills)].reduce(
        (sum, rating) => sum + BigInt(rating),
        0n,
      )
    );
  }

  get summary(): string {
    const points = this.availablePoints;
    const next = xpForLevel(this.data.level + 1, this.data.curve);
    return `Level ${this.data.level} · ${this.totalXp} / ${next} total XP · ${points} ${points === 1n ? 'point' : 'points'} available`;
  }

  applyTo(base: CharacterData): CharacterData {
    const { investments } = this.data;
    const { attributes, skills } = base;
    return {
      ...base,
      attributes: {
        prowess: attributes.prowess + investments.attributes.prowess,
        cunning: attributes.cunning + investments.attributes.cunning,
        resistance: attributes.resistance + investments.attributes.resistance,
      },
      skills: Object.fromEntries(
        SKILL_KEYS.map((key) => [key, skills[key] + investments.skills[key]]),
      ) as CharacterData['skills'],
    };
  }

  spendPoint(rating: Rating): ProgressionData {
    if (this.availablePoints <= 0) return this.data;
    const { skills } = this.data.investments;
    if (
      rating.group === 'skills' &&
      ACTIVE_SKILLS.some((key) => key === rating.key) &&
      skills[rating.key] < Number.MAX_SAFE_INTEGER
    ) {
      return {
        ...this.data,
        investments: {
          ...this.data.investments,
          skills: { ...skills, [rating.key]: skills[rating.key] + 1 },
        },
      };
    }
    return this.data;
  }

  refundAttributePoints(): ProgressionData {
    return {
      ...this.data,
      investments: { ...this.data.investments, attributes: { prowess: 0, cunning: 0, resistance: 0 } },
    };
  }
}

function parseLevel(input: Partial<ProgressionData>, legacy: boolean) {
  const { level, xp } = input;
  const curve = legacy ? 'flat-v1' : input.curve;
  if (curve !== 'flat-v1' && curve !== 'linear-v1') return null;
  if (
    typeof level !== 'number' ||
    !Number.isSafeInteger(level) ||
    level < 1 ||
    level > maxLevel(curve) ||
    typeof xp !== 'number' ||
    !Number.isSafeInteger(xp) ||
    xp < 0
  )
    return null;
  if (BigInt(xp) >= xpForLevel(level + 1, curve) - xpForLevel(level, curve)) return null;
  return { level, xp, curve } as const;
}

export function parseProgression(
  value: unknown,
  legacy = false,
  oldSkills = legacy,
  legacyCharacter?: LegacyCharacter,
): ProgressionData | null {
  if (!value || typeof value !== 'object') return null;
  const input = value as Partial<ProgressionData>;
  const progression = parseLevel(input, legacy);
  if (!progression) return null;
  const { level, xp, curve } = progression;
  const { investments } = input;
  const result = createProgression(curve);
  let remaining = BigInt(level - 1) * BigInt(oldSkills ? 1 : SKILL_POINTS_PER_LEVEL);
  function copy<K extends string>(
    keys: readonly K[],
    source: Partial<Record<K, number>> | undefined,
    target: Record<K, number>,
  ) {
    if (!source) return false;
    for (const key of keys) {
      const rating = source[key];
      if (
        typeof rating !== 'number' ||
        !Number.isSafeInteger(rating) ||
        rating < 0 ||
        BigInt(rating) > remaining
      )
        return false;
      target[key] = rating;
      remaining -= BigInt(rating);
    }
    return true;
  }
  if (!copy(attributeKeys, investments?.attributes, result.investments.attributes)) return null;
  if (oldSkills) {
    const oldInvestments = { combat: 0, subterfuge: 0, lore: 0 };
    if (
      !copy(
        LEGACY_SKILL_KEYS,
        investments?.skills as unknown as Partial<typeof oldInvestments>,
        oldInvestments,
      )
    )
      return null;
    if (legacyCharacter) {
      const { attributes, skills } = legacyCharacter;
      const invested = result.investments.attributes;
      const offense = legacyCharacter.classId === 'wizard' ? 'lore' : 'combat';
      const attack = attributes.prowess + invested.prowess + skills[offense] + oldInvestments[offense];
      const defense = attributes.resistance + invested.resistance + skills.combat + oldInvestments.combat;
      if (attack > MAX_COMBAT_POOL || defense > MAX_COMBAT_POOL) return null;
    }
  } else if (
    !investments?.skills ||
    Object.keys(investments.skills).length !== SKILL_KEYS.length ||
    !copy(SKILL_KEYS, investments.skills, result.investments.skills)
  )
    return null;
  return { ...result, level, xp };
}
