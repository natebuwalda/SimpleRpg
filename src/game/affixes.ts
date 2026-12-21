export const GEAR_AFFIXES = ['aid', 'harm', 'growth', 'bind'] as const;
export type GearAffix = (typeof GEAR_AFFIXES)[number];
export type GearRarity = 'common' | 'rare' | 'epic';
export type GearActionTiers = Partial<Record<GearAffix, number>>;
export const AFFIX_COUNT = { common: 0, rare: 1, epic: 2 } as const;
export const AFFIX_LABELS = { aid: 'Aid', harm: 'Harm', growth: 'Growth', bind: 'Bind' } as const;

export function isGearAffix(value: string): value is GearAffix {
  return GEAR_AFFIXES.some((affix) => affix === value);
}
