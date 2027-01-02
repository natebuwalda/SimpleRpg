export type RandomSource = () => number;
export type PoolRoll = { original: number[]; bonus: number[]; successes: number };
export type OpposedRoll = { attack: PoolRoll; extraAttack?: PoolRoll; defense: PoolRoll; damage: number };

// Combat retains individual die faces for the roll log.
export const MAX_COMBAT_POOL = 1024;

export function rollPool(size: number, rng: RandomSource = Math.random): PoolRoll {
  return rollDice(size, rng, false, MAX_COMBAT_POOL);
}

export function rollChampionPool(size: number, rng: RandomSource): PoolRoll {
  return rollDice(size, rng, true, MAX_COMBAT_POOL);
}

function rollDice(size: number, rng: RandomSource, champion: boolean, limit: number): PoolRoll {
  if (!Number.isInteger(size) || size < 0) throw new RangeError('Pool size must be a nonnegative integer');
  const original: number[] = [];
  const bonus: number[] = [];
  let successes = 0;
  let total = Math.min(size, limit);
  for (let i = 0; i < total; i++) {
    const face = 1 + Math.floor(rng() * 10);
    (i < size ? original : bonus).push(face);
    if (face >= 8) successes++;
    if (face === 10 && (champion || i < size)) total = Math.min(limit, total + (champion ? 2 : 1));
  }
  return { original, bonus, successes };
}

export function rollOpposed(
  attackSize: number,
  defenseSize: number,
  rng: RandomSource = Math.random,
  diceOnSuccess = 0,
  champion?: 'attack' | 'defense',
): OpposedRoll {
  const attack = (champion === 'attack' ? rollChampionPool : rollPool)(attackSize, rng);
  const remaining = MAX_COMBAT_POOL - attack.original.length - attack.bonus.length;
  const extraAttack =
    attack.successes > 0 && diceOnSuccess > 0 && remaining > 0
      ? rollDice(diceOnSuccess, rng, false, remaining)
      : undefined;
  return defendAgainst(attack, defenseSize, rng, champion === 'defense', extraAttack);
}

// Area attacks reuse one attack roll. Each defender still rolls their own dice.
export function defendAgainst(
  attack: PoolRoll,
  defenseSize: number,
  rng: RandomSource,
  champion = false,
  extraAttack?: PoolRoll,
): OpposedRoll {
  const total = attack.successes + (extraAttack?.successes ?? 0);
  const defense = (champion ? rollChampionPool : rollPool)(defenseSize, rng);
  return {
    attack,
    ...(extraAttack && { extraAttack }),
    defense,
    damage: Math.max(0, total - defense.successes),
  };
}

export function featureRandom(seed: number): RandomSource {
  // Mulberry32 gives each stored seed a reproducible sequence of dice.
  let state = seed;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let mix = Math.imul(state ^ (state >>> 15), state | 1);
    mix ^= mix + Math.imul(mix ^ (mix >>> 7), mix | 61);
    return ((mix ^ (mix >>> 14)) >>> 0) / 0x100000000;
  };
}
