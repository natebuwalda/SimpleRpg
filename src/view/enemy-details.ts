import { Battle } from '../game/battle';
import type { Checkpoint, BattleState } from '../game/types';
import { BESTIARY, type MonsterId } from '../game/monsters';
import { MONSTER_AFFIX_LABELS, MONSTER_RARITY_LABELS, monsterAffixTier } from '../game/monster-rarity';
import { BOSSES, TUTORIAL_BOSS_ID } from '../game/bosses';
import {
  BOAR_CHARGE_DICE,
  GAZE_PENALTY,
  MAUL_DICE,
  OGRE_ATTACK_BONUS,
  OGRE_DEFENSE_PENALTY,
  SLYMOK_DEFENSE_SWING,
  STITCH_HEAL,
  STITCH_INTERRUPT,
  bossCombatPools,
  nextBossAction,
  type BossAction,
} from '../game/boss-combat';
import { monsterAffixDescription } from './status-chits';

function monsterDifficulty(species: MonsterId): string {
  const { tier } = BESTIARY[species];
  return tier[0].toUpperCase() + tier.slice(1);
}

export function waveMonsters(checkpoint: Checkpoint, open: boolean): string {
  const monsters = checkpoint.world.encounters.map(({ id, species, position, rarity, affixes }) => {
    const { name } = BESTIARY[species];
    const difficulty = monsterDifficulty(species);
    const status = checkpoint.completedEncounterIds.includes(id) ? ' · Defeated' : '';
    const tier = monsterAffixTier(checkpoint.wave);
    const traits = affixes.length
      ? `<ul>${affixes.map((affix) => `<li><strong>${MONSTER_AFFIX_LABELS[affix]}</strong> · ${monsterAffixDescription(affix, tier)}</li>`).join('')}</ul>`
      : '';
    return `<li><strong>${name}</strong> · ${difficulty} · ${MONSTER_RARITY_LABELS[rarity]} · (${position.x}, ${position.y})${status}${traits}</li>`;
  });
  return `<details class="game-details" data-wave-monsters ${open ? 'open' : ''}><summary>Monsters</summary>
    <div class="detail-content"><ul>${monsters.join('')}</ul></div></details>`;
}

export function battleEnemyName({ enemy }: Pick<BattleState, 'enemy'>): string {
  return enemy.kind === 'boss' ? BOSSES[enemy.bossId].name : (enemy.child ?? BESTIARY[enemy.species].name);
}

const bossCues: Record<BossAction, string> = {
  attack: 'Attack',
  windUp: 'Wind-up · The boar announces Charge and spends its turn.',
  charge: `Charge · A heavy attack with +${BOAR_CHARGE_DICE} dice.`,
  murk: 'Murk · Spends its turn creating fog.',
  parry: 'Parry stance · Prepares to counter a basic attack or Momentum.',
  maul: `Maul · +${MAUL_DICE} attack dice.`,
  recover: 'Recover · Spends its turn without attacking.',
  gazeWarning: 'Warning · Signals Petrifying Gaze.',
  gaze: `Petrifying Gaze · −${GAZE_PENALTY} initiative successes next round.`,
  stitchPrep: 'Stitch Flesh · Prepares to heal on its following turn.',
  stitchHeal: `Stitch Flesh · Heals up to ${STITCH_HEAL} Health.`,
  stitchInterrupted: 'Attack · Stitch Flesh has been interrupted.',
  puffUp: `Puff Up · No attack. +${SLYMOK_DEFENSE_SWING} Defense dice vs your next action.`,
  deflate: `Deflate · No attack. −${SLYMOK_DEFENSE_SWING} Defense dice vs your next action.`,
};

function firstRecovery({ enemy, bossTurns }: BattleState) {
  return enemy.kind === 'boss' && enemy.bossId === 'cave-bear' && bossTurns === 1;
}
export function enemyDetails(battle: BattleState): {
  classification: string;
  cue?: string;
  mechanics: string;
} {
  const { enemy } = battle;
  if (firstRecovery(battle))
    return {
      classification: 'Boss',
      cue: '<p class="boss-notice" aria-label="Next boss action"><strong>Next</strong> · Recover into Ancestral Slumber. Two spirits approach to heal the bear.</p>',
      mechanics: '',
    };
  if (enemy.kind !== 'boss' && enemy.child)
    return { classification: enemy.row === 'front' ? 'Front row' : 'Back row', mechanics: '' };
  if (enemy.kind === 'boss') {
    const { venomApplied, venomTicks, gazeQueued, stitchDamage, stitchUsed, chainsBroken } =
      battle.bossEffects;
    const pools = bossCombatPools(battle);
    const conditions = [
      enemy.bossId === 'toxic-scorpion' &&
        !venomApplied &&
        'Venom · The first hit that deals Health damage poisons you for two turns.',
      venomTicks > 0 &&
        !battle.heroPending &&
        `Forecast · ${new Battle(battle).heroStart.hp} Health after Aid, Shield, and the next Venom tick.`,
      gazeQueued && `Petrifying Gaze · −${GAZE_PENALTY} initiative successes next round.`,
      enemy.bossId === 'flesh-golem' && !stitchUsed && 'Stitch Flesh · Triggers at half Health.',
      stitchDamage !== null && `Stitch Flesh interrupt · ${stitchDamage}/${STITCH_INTERRUPT} Health damage.`,
      enemy.bossId === 'ogre-hulk' &&
        !chainsBroken &&
        `Break Chains at half Health · +${OGRE_ATTACK_BONUS} Attack / −${OGRE_DEFENSE_PENALTY} Defense.`,
      chainsBroken && `Current pools · ${pools.attack}d10 Attack / ${pools.defense}d10 Defense.`,
      enemy.bossId === TUTORIAL_BOSS_ID && `Slymok’s current Defense · ${pools.defense}d10.`,
    ].filter(Boolean);
    return {
      classification: 'Boss',
      cue: `<p class="boss-notice" aria-label="Next boss action"><strong>Next</strong> · ${bossCues[nextBossAction(battle) ?? 'attack']}</p>`,
      mechanics: conditions.length
        ? `<ul class="monster-affixes" aria-label="Boss mechanics">${conditions.map((condition) => `<li>${condition}</li>`).join('')}</ul>`
        : '',
    };
  }
  return {
    classification: `<span aria-label="Monster difficulty">${monsterDifficulty(enemy.species)}</span> · <span class="rarity-${enemy.rarity}" aria-label="Monster rarity">${MONSTER_RARITY_LABELS[enemy.rarity]}</span>`,
    mechanics: '',
  };
}
