import { Battle } from '../game/battle';
import type { Checkpoint, BattleState } from '../game/types';
import { BESTIARY, type MonsterId } from '../game/monsters';
import { MONSTER_AFFIX_LABELS, MONSTER_RARITY_LABELS, monsterAffixTier } from '../game/monster-rarity';
import { BOSSES, TUTORIAL_BOSS_ID } from '../game/bosses';
import {
  BOAR_CHARGE_DICE,
  canAvertEyes,
  MAX_GAZE_STACKS,
  PETRIFIED,
  maulBonus,
  FURY_DICE,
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

export const bossCues: Record<BossAction, string> = {
  attack: 'Attack',
  openWide: 'Open Wide · Iron Maw follows.',
  ironMaw: 'Iron Maw',
  pickpocket: 'Pickpocket',
  banditUse: 'Use stolen item',
  digest: 'Digest',
  windUp: 'Wind-up · The boar announces Charge and spends its turn.',
  charge: `Charge · Both rows · +${BOAR_CHARGE_DICE} Attack. Block to protect the rear from Gore.`,
  gore: 'Gore · Any attack success launches, even if blocked.',
  murk: 'Murk · Fog gathers before Acid Breath.',
  venomSpray: 'Venom Spray · Half Attack against all allies. Any attack success adds Venom, even if blocked.',
  burrow: 'Burrow · Untargetable underground until Impale.',
  impale: 'Impale',
  acidBreath: 'Acid Breath · All targets · Corrosion and Harm.',
  parry: 'Parry stance · Prepares to counter a basic attack or Momentum.',
  maul: 'Maul',
  recover: 'Recover · Spends its turn without attacking.',
  gazeWarning: 'Warning · Gaze follows.',
  gaze: 'Petrifying Gaze',
  stitchPrep: 'Stitch Flesh · Prepares to heal on its following turn.',
  stitchHeal: `Stitch Flesh · Heals up to ${STITCH_HEAL} Health.`,
  stitchInterrupted: 'Attack · Stitch Flesh has been interrupted.',
  puffUp: `Puff Up · No attack. +${SLYMOK_DEFENSE_SWING} Defense dice vs your next action.`,
  deflate: `Deflate · No attack. −${SLYMOK_DEFENSE_SWING} Defense dice vs your next action.`,
};

function bearWarning(battle: BattleState, maul: boolean) {
  const threshold = battle.bossEffects.nextSlumber;
  const action = maul ? 'Maul · +' + maulBonus(battle.bossEffects) + ' attack dice' : 'Recover · No attack';
  return action + (threshold ? ' · Slumber at ' + threshold + '% Health' : '');
}
function bossWarning(battle: BattleState) {
  const next = nextBossAction(battle) ?? 'attack';
  if (next === 'attack' && battle.bossEffects.golemPhase === 'armless') return 'Headbutt · Half Attack.';
  if (next === 'maul' || next === 'recover') return bearWarning(battle, next === 'maul');
  if (next === 'impale' && battle.enemy.kind === 'boss') {
    const tier = battle.enemy.tier ?? 1;
    return (
      'Impale · Cunning + Evasion vs ' + tier + ' · On failure take ' + tier + ' + Venom damage. No Defense.'
    );
  }
  if (next === 'ironMaw' && battle.enemy.kind === 'boss')
    return 'Iron Maw · Prowess + Speed · Need ' + (battle.enemy.tier ?? 1) + ' successes to escape.';
  const inside = battle.bossEffects.swallowed;
  if (inside)
    return 'Digest · ' + inside.digestion + ' damage · Escape ' + inside.progress + '/' + inside.threshold;
  if (next !== 'gore') return bossCues[next];
  return goreWarning(battle);
}
function goreWarning(battle: BattleState) {
  const charge = battle.bossEffects.charge;
  const squire = battle.classAction.kind === 'momentum' && battle.classAction.squire?.hp;
  const rear = squire
    ? charge?.frontHurt
      ? charge.rearHurt
        ? ' · Squire guaranteed'
        : ' · Squire at risk'
      : ' · Squire safe'
    : '';
  return (
    'Gore · ' +
    (charge?.frontHurt
      ? charge.front === 'hero'
        ? 'Guaranteed launch'
        : 'Knight wounded'
      : 'Any success launches') +
    rear +
    ' · Lose one action and take ' +
    (battle.enemy.kind === 'boss' ? (battle.enemy.tier ?? 1) : 1) +
    ' on landing.'
  );
}
function acidDetails(battle: BattleState) {
  const { enemy } = battle;
  if (enemy.kind !== 'boss' || enemy.bossId !== 'black-dragon') return [];
  return [
    `Acid Breath · All allies lose Defense dice equal to Health lost (minimum 1) until combat ends. Health damage adds Harm for ${enemy.tier ?? 1} damage per turn for two turns.`,
    battle.bossEffects.acid?.harm &&
      !battle.heroPending &&
      `Forecast · ${new Battle(battle).heroStart.hp} Health after Aid, Shield and Harm.`,
  ];
}

function gazeDetails(tier = 1) {
  return (
    'Resist Gaze with Resistance + Willpower. Need ' +
    tier +
    (tier === 1 ? ' success' : ' successes') +
    '. Each missing success adds one stack (up to 3). Each stack reduces weapon Attack, Defense and Initiative by 20%. At five stacks you turn to stone. Avert Eyes spends your turn to prevent Gaze and remove one stack.'
  );
}
function bossNotice(battle: BattleState) {
  const warning = bossWarning(battle);
  if (battle.enemy.kind !== 'boss' || battle.enemy.bossId !== 'stone-basilisk')
    return '<p class="boss-notice" aria-label="Next boss action"><strong>Next</strong> · ' + warning + '</p>';
  const stacks = battle.bossEffects.petrification;
  const maxGain = Math.min(MAX_GAZE_STACKS, battle.enemy.tier ?? 1);
  const risk =
    stacks === PETRIFIED - 1 ? 'critical' : stacks >= PETRIFIED - MAX_GAZE_STACKS ? 'danger' : 'safe';
  const danger = {
    safe: 'Gaze nonlethal',
    danger: stacks + maxGain >= PETRIFIED ? 'Gaze can kill' : 'Gaze nonlethal',
    critical: 'Failed Gaze save is fatal',
  }[risk];
  const avert = canAvertEyes(battle)
    ? '<button data-combat-command data-action="avertEyes" aria-label="Avert Eyes" aria-describedby="avert-cost">Avert Eyes<small id="avert-cost">1 turn' +
      (stacks ? ' · −1 stack' : '') +
      '</small></button>'
    : '';
  return (
    '<div class="boss-notice basilisk-notice" aria-label="Next boss action"><div><strong>Next · ' +
    warning +
    '</strong><br><span data-gaze-risk="' +
    risk +
    '">Petrification ' +
    stacks +
    '/5 · ' +
    danger +
    '</span></div>' +
    avert +
    '</div>'
  );
}
function golemDetails({ enemy, bossEffects }: BattleState) {
  if (enemy.kind !== 'boss' || enemy.bossId !== 'flesh-golem') return [];
  return [
    'Arms detach at 75% and 25% Health. Destroyed arms stay gone. Defeat the torso to win.',
    !bossEffects.stitchUsed &&
      'Stitch Flesh · At half Health, heals up to 5 plus a quarter of maximum Health if the Left Arm reattaches. Falling Apart prevents reattachment.',
    bossEffects.stitchDamage !== null &&
      `Stitch Flesh interrupt · ${bossEffects.stitchDamage}/${STITCH_INTERRUPT} Health damage.`,
  ];
}
export function enemyDetails(battle: BattleState): {
  classification: string;
  cue?: string;
  mechanics: string;
} {
  const { enemy } = battle;

  if (enemy.kind !== 'boss' && (enemy.child === 'Left Arm' || enemy.child === 'Right Arm'))
    return {
      classification: 'Detached arm',
      mechanics:
        '<p>Destroy this arm permanently or defeat the torso to end the fight. Only torso damage interrupts Stitch Flesh.</p>',
    };
  if (enemy.kind !== 'boss' && enemy.child)
    return { classification: enemy.row === 'front' ? 'Front row' : 'Back row', mechanics: '' };
  if (enemy.kind === 'boss') {
    const { venom, chainsBroken } = battle.bossEffects;
    const pools = bossCombatPools(battle);
    const conditions = [
      ...acidDetails(battle),
      enemy.bossId === 'cave-bear' &&
        'Ancestral Slumber · Once each at 50% and 25% Health. Each arriving spirit restores up to a quarter of Health and adds ' +
          FURY_DICE +
          ' Maul dice for the rest of the fight.',
      enemy.bossId === 'ogre-hulk' &&
        'Iron Maw · Resist with Prowess + Speed. Inside, melee always hits and ignores Defense. Magic and basic Shoot work. Only your own attacks count toward escape. Digestion grows stronger every turn.',
      enemy.bossId === 'toxic-scorpion' &&
        'Venom · Attack adds a stack on Health damage. Each stack deals 1 damage per turn. New stacks refresh all stacks for three turns. Impale consumes your stacks for one extra damage each on a failed save.',
      venom &&
        !battle.heroPending &&
        `Forecast · ${new Battle(battle).heroStart.hp} Health after Aid, Shield, and the next Venom tick.`,
      enemy.bossId === 'stone-basilisk' && gazeDetails(enemy.tier),
      ...golemDetails(battle),
      enemy.bossId === 'ogre-hulk' &&
        !chainsBroken &&
        `Break Chains at half Health · +${OGRE_ATTACK_BONUS} Attack / −${OGRE_DEFENSE_PENALTY} Defense.`,
      chainsBroken && `Current pools · ${pools.attack}d10 Attack / ${pools.defense}d10 Defense.`,
      enemy.bossId === TUTORIAL_BOSS_ID && `Slymok’s current Defense · ${pools.defense}d10.`,
    ].filter(Boolean);
    return {
      classification: 'Boss',
      cue: bossNotice(battle),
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
