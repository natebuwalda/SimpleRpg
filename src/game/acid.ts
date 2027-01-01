import type { UndeadKind } from './undead';
export type AcidTarget = 'hero' | 'squire' | UndeadKind;
export type Corrosion = { penalty: number; harm?: { tier: number; remaining: number } };
export type Corrodible = { acid?: Corrosion };

export function corrodedDefense(pool: number, target?: Corrodible) {
  return Math.max(0, pool - (target?.acid?.penalty ?? 0));
}
export function corrode(target: Corrodible, damage: number, tier: number) {
  const lost = Math.max(1, damage);
  const harm = damage ? { tier, remaining: 2 } : target.acid?.harm;
  target.acid = { penalty: (target.acid?.penalty ?? 0) + lost, harm };
  return lost;
}
export function tickAcid(target: Corrodible) {
  const acid = target.acid;
  if (!acid?.harm) return;
  const { tier } = acid.harm;
  const remaining = acid.harm.remaining - 1;
  target.acid = { ...acid, harm: remaining ? { tier, remaining } : undefined };
  return { tier, remaining };
}
