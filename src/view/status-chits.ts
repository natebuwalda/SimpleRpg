import { consumableLabel } from './items';
import { opponents } from '../game/opponents';
import { spellPower } from '../game/class-combat';
import { projectHeroStart } from '../game/battle-rules';
import { resourceName } from '../game/combat-actions';
import {
  maulBonus,
  MURK_PENALTY,
  OGRE_ATTACK_BONUS,
  OGRE_DEFENSE_PENALTY,
  STITCH_INTERRUPT,
  bossCombatPools,
} from '../game/boss-combat';
import { MONSTER_AFFIX_LABELS, type MonsterAffix } from '../game/monster-rarity';
import { readConsumable } from '../game/consumables';
import type { ConsumableState } from '../game/consumable-effects';
import { actionArtIcon } from './ui-art';
import type { BattleState, Checkpoint } from '../game/types';

export type StatusChit = {
  id: string;
  label: string;
  detail: string;
  tone: 'positive' | 'negative' | 'neutral';
};
export type StatusSide = 'hero' | 'enemy';

const victories = (count: number) => `${count} ${count === 1 ? 'victory' : 'victories'}`;
const ticks = (count: number) => `${count} ${count === 1 ? 'tick' : 'ticks'}`;

function consumableChits(state: ConsumableState): StatusChit[] {
  const result: StatusChit[] = [];
  const active = state.activeElixir;
  const item = active && readConsumable(active.item);
  if (active && item?.kind === 'elixir') {
    const attribute = item.attribute[0].toUpperCase() + item.attribute.slice(1);
    result.push({
      id: 'elixir',
      label: `${attribute} Elixir · ${victories(active.remaining)}`,
      detail: `+${item.amount} ${attribute}. Each victory counts toward expiry.`,
      tone: 'positive',
    });
  }
  if (state.overextended)
    result.push({
      id: 'overextended',
      label: `Overextended · ${victories(state.overextended)}`,
      detail: 'Blocks Resource Potions. Each victory counts toward expiry. Defeat or Restart clears it.',
      tone: 'negative',
    });
  return result;
}

export function monsterAffixDescription(affix: MonsterAffix, tier: number): string {
  const bonus = tier + 1;
  switch (affix) {
    case 'swift':
      return 'Doubles opening initiative dice';
    case 'guarded':
      return `Absorbs up to ${bonus} damage from the first damaging hit`;
    case 'regenerating':
      return `After its first wound, heals ${tier} Health on each of its next two turns`;
    case 'frenzied':
      return `Gains +${bonus} attack dice for the fight at half Health or lower`;
  }
}

export function mapStatusChits(checkpoint: Checkpoint): StatusChit[] {
  return consumableChits(checkpoint);
}

const add = (group: StatusChit[], id: string, label: string, detail: string, tone: StatusChit['tone']) =>
  group.push({ id, label, detail, tone });

function rogueChits(
  action: Extract<BattleState['classAction'], { kind: 'exploit' }>,
  hero: StatusChit[],
  enemy: StatusChit[],
) {
  if (action.swarm?.blades) {
    const { blades, envenomed, tier } = action.swarm;
    add(
      hero,
      'swarm',
      'Blade Swarm ×' + blades + (envenomed ? ' · ' + envenomed + ' envenomed' : ''),
      envenomed +
        ' envenomed. Each shadow blade rolls ' +
        tier +
        'd10 when you attack. Assassinate adds Prowess and Stealth to each blade and consumes the swarm.',
      'positive',
    );
  }
  if (action.pinned)
    add(enemy, 'pinned', 'Pinned', 'Skips the next enemy action. Ongoing effects still tick.', 'negative');
  if (action.stealthed)
    add(
      hero,
      'stealth',
      'Stealth',
      action.path === 'scout'
        ? 'Wolf attacks gain 2 dice from Stealth. Attacking breaks Stealth.'
        : action.path === 'assassin'
          ? 'Failed detection skips the enemy action. Strike breaks Stealth. Envenom keeps it. Assassinate keeps it against Poison, Harm or Bind.'
          : action.path === 'archer'
            ? 'An enemy that fails detection skips its action. Any shot breaks Stealth.'
            : 'An enemy that fails detection skips its action. Attacking or using Exploit breaks Stealth.',
      'neutral',
    );
  if (action.stacks > 0n)
    add(
      enemy,
      'exploit',
      `Exploit ×${action.stacks}`,
      action.path === 'scout'
        ? 'Prowl converts stacks to Opportunity and grants Stealth. Wolf attacks spend stacks before Opportunity.'
        : action.path === 'assassin'
          ? 'Shadowstep converts stacks into Opportunity and grants Stealth.'
          : action.path === 'archer'
            ? 'Take Cover converts all stacks to Opportunity and grants Stealth, even when acting second.'
            : action.path === 'masterThief' && !action.muggedStacks
              ? 'Act first. Exploit converts stacks for direct damage. Mug converts them for a weapon attack and earns gold on damage, plus a consumable at 3+ stacks.'
              : 'Exploit converts these stacks to Opportunity and deals damage. You must go first to use it.',
      'negative',
    );
}

function warriorChits(action: Extract<BattleState['classAction'], { kind: 'momentum' }>, hero: StatusChit[]) {
  if (action.squire?.hp === 0)
    add(
      hero,
      'wounded-distraction',
      'Wounded Distraction',
      'Your Squire is down. Total Defense dice are halved, rounded down. Use Stand Firm for 3 Momentum to revive your Squire at 25% Health and restore full Defense.',
      'negative',
    );
  if (action.stacks > 0n)
    add(
      hero,
      'momentum',
      `Momentum ×${action.stacks}`,
      action.blade
        ? 'Each enchanted Strike spends one Momentum. Escape keeps only unspent starting stacks.'
        : action.path === 'guardian'
          ? 'Each stack adds two Defense dice.'
          : action.path === 'berserker'
            ? action.debt !== undefined
              ? 'Each stack adds three attack dice during Rage. Rampage doubles this bonus.'
              : 'Each stack adds two Strike dice. Attack or use Momentum to keep stacks.'
            : 'Each stack adds one die to Strike and Defense. Momentum clears when the fight ends.',
      'positive',
    );
  if (action.blade?.enchantment) {
    const { enchantment, tier } = action.blade;
    add(
      hero,
      'enchantment',
      enchantment === 'flame' ? 'Flame active' : 'Siphon active',
      (enchantment === 'flame'
        ? 'Any attack success applies Harm ' + tier + '.'
        : 'Heal up to ' + tier + ' Health from damage dealt.') +
        ' Select the active enchantment to release it for free.',
      'positive',
    );
  }
}

export function combatStatusChits(battle: BattleState): Record<StatusSide, StatusChit[]> {
  const hero: StatusChit[] = [],
    enemy: StatusChit[] = [];
  const { classAction: action, effects, bossEffects: boss, monsterEffects: monster } = battle;
  if (action.kind === 'cleric') {
    if (action.intervention)
      add(
        hero,
        'divine-intervention',
        'Intervention',
        'Survive the next lethal hit at 1 Health this fight.',
        'positive',
      );
    if (action.ward)
      add(hero, 'deliverance', 'Deliverance', 'Blocks the next damaging attack this fight.', 'positive');
  }
  if (action.kind === 'momentum') warriorChits(action, hero);
  if (action.kind === 'nuke' && action.casting) {
    const power = spellPower(action, projectHeroStart(battle).concentration ?? action.concentration);
    add(
      hero,
      'casting',
      'Casting: ' + (action.casting === 'nuke' ? 'Nuke' : 'Explosion') + ' · ' + power,
      'Estimated damage before Defense. Resolves after Rest at the start of your next turn. Incoming damage can lower this forecast.',
      'positive',
    );
  }
  if (action.kind === 'nuke' && action.path === 'abjurer' && action.bombs)
    add(
      hero,
      'arcane-bomb',
      `Arcane Bomb ×${action.bombs}`,
      `Discharge Retribution to spend all stacks for ${action.bombs} damage before Defense. Releasing Retribution clears the stacks.`,
      'positive',
    );
  if (action.kind === 'exploit') rogueChits(action, hero, enemy);
  if (effects.aid)
    add(
      hero,
      'aid',
      `Aid · ${ticks(effects.aid.remaining)}`,
      `Restores up to ${effects.aid.tier} Health at the start of your turn.`,
      'positive',
    );
  if (effects.growth)
    add(
      hero,
      'growth',
      `Growth · ${ticks(effects.growth.remaining)}`,
      'Gives 1 ' +
        resourceName(battle.baseCharacter) +
        ' at the start of your turn, up to your available capacity.',
      'positive',
    );
  if (effects.poison)
    add(
      enemy,
      'poison',
      'Poison ×' + effects.poison.stacks + ' · ' + ticks(effects.poison.remaining),
      'Roll ' +
        effects.poison.tier * effects.poison.stacks +
        'd10 each enemy turn. Each success deals 1 damage through Defense. Guarded still applies.',
      'negative',
    );
  if (effects.harm)
    add(
      enemy,
      'harm',
      `Harm · ${ticks(effects.harm.remaining)}`,
      `Deals ${effects.harm.tier} damage at the start of the enemy's turn.`,
      'negative',
    );
  if (battle.activeBind)
    add(
      enemy,
      'bind',
      'Bind · this round',
      `The enemy has ${battle.activeBind} fewer initiative successes this round.`,
      'negative',
    );
  const addMonsterAffixes = () => {
    if (battle.enemy.kind !== 'boss') {
      const { affixes, affixTier } = battle.enemy;
      for (const affix of affixes) {
        const description = monsterAffixDescription(affix, affixTier) + '.';
        const label = MONSTER_AFFIX_LABELS[affix];
        if (affix === 'regenerating' && monster.regeneration) {
          const heals = monster.regeneration === 1 ? 'heal' : 'heals';
          add(
            enemy,
            affix,
            `${label} · ${monster.regeneration} ${heals}`,
            `Restores up to ${affixTier} Health at the start of the enemy's turn.`,
            'positive',
          );
        } else if (affix === 'frenzied' && monster.frenzied) {
          add(
            enemy,
            affix,
            label,
            `Adds ${affixTier + 1} Attack dice for the rest of the fight.`,
            'positive',
          );
        } else if (affix === 'guarded' && !monster.guarded) {
          add(enemy, affix, label, 'Guarded has been spent. ' + description, 'neutral');
        } else {
          add(enemy, affix, label, description, affix === 'guarded' ? 'positive' : 'neutral');
        }
      }
    }
  };
  addMonsterAffixes();
  function addBanditEffects() {
    const loot = opponents(battle).find((o) => o.bossEffects.loot)?.bossEffects.loot;
    if (loot)
      add(
        hero,
        'stolen',
        'Stolen · ' + consumableLabel(loot),
        'Defeat the Bandit Lord before he uses it. Escape or defeat forfeits the item.',
        'negative',
      );
    if (boss.banditAttack)
      add(
        enemy,
        'plunder-attack',
        'Attack +' + boss.banditAttack,
        'Stolen elixir lasts until combat ends.',
        'positive',
      );
    if (boss.banditDefense)
      add(
        enemy,
        'plunder-defense',
        'Defense +' + boss.banditDefense,
        'Stolen elixir lasts until combat ends.',
        'positive',
      );
  }
  addBanditEffects();
  if (boss.ancestralFury)
    add(
      enemy,
      'ancestral-fury',
      'Ancestral Fury +' + boss.ancestralFury,
      'Adds ' +
        boss.ancestralFury +
        ' attack dice to every Maul for the rest of combat. Total Maul bonus +' +
        maulBonus(boss) +
        ' dice.',
      'positive',
    );
  const addBossEffects = () => {
    if (boss.swallowed)
      add(
        hero,
        'swallowed',
        'Swallowed · ' + boss.swallowed.progress + '/' + boss.swallowed.threshold,
        'Deal ' +
          (boss.swallowed.threshold - boss.swallowed.progress) +
          ' more damage from inside to escape. Melee always hits. You cannot hide or run.',
        'negative',
      );
    if (boss.airborne)
      add(hero, 'airborne', 'Airborne', 'Lose your next action and take landing damage.', 'negative');
    if (boss.acid) {
      add(
        hero,
        'corrosion',
        'Corrosion −' + boss.acid.penalty,
        'Reduces Defense dice until combat ends. Defense can fall to zero.',
        'negative',
      );
      if (boss.acid.harm)
        add(
          hero,
          'acid-harm',
          'Harm · ' + ticks(boss.acid.harm.remaining),
          'Deals ' +
            boss.acid.harm.tier +
            ' damage at the start of your turn after Aid. Shield can block it.',
          'negative',
        );
    }
    if (boss.venom)
      add(
        hero,
        'venom',
        `Venom ×${boss.venom.stacks} · ${ticks(boss.venom.remaining)}`,
        'Deals 1 damage per stack at the start of your turn after Aid. Shield can block it.',
        'negative',
      );
    if (boss.fog)
      add(
        hero,
        'murk',
        'Murk · next action',
        `Reduces your next basic attack pool by ${MURK_PENALTY} dice. Clears after your next action.`,
        'negative',
      );
    if (boss.petrification)
      add(
        hero,
        'petrification',
        'Petrification −' + boss.petrification * 20 + '%',
        'Reduces Attack, Defense and Initiative. Avert Eyes on the Gaze turn to prevent new stacks and remove one. Five stacks cause defeat.',
        'negative',
      );
    if (boss.parry)
      add(
        enemy,
        'parry',
        'Parry',
        'A basic attack or Momentum triggers a counter if the Bandit Lord survives.',
        'positive',
      );
    if (boss.stitchDamage !== null)
      add(
        enemy,
        'stitch-flesh',
        `Stitch Flesh · ${boss.stitchDamage}/${STITCH_INTERRUPT}`,
        `Deal ${STITCH_INTERRUPT} total Health damage to interrupt the heal.`,
        'neutral',
      );
    if (boss.chainsBroken)
      add(
        enemy,
        'break-chains',
        'Break Chains',
        `+${OGRE_ATTACK_BONUS} Attack and −${OGRE_DEFENSE_PENALTY} Defense dice for the fight.`,
        'neutral',
      );
    if (boss.slymokDefense) {
      const puffed = boss.slymokDefense > 0;
      add(
        enemy,
        'slymok-defense',
        `${puffed ? 'Puff Up · +' : 'Deflate · −'}${Math.abs(boss.slymokDefense)} Defense`,
        `Slymok currently rolls ${bossCombatPools(battle).defense} Defense dice. This effect can change again before you act.`,
        puffed ? 'positive' : 'negative',
      );
    }
  };
  addBossEffects();
  return { hero: [...hero, ...consumableChits(battle.items)], enemy };
}

export function statusChitMarkup(side: StatusSide, chits: StatusChit[], selected?: string): string {
  if (!chits.length) return '';
  const symbol = { positive: '+', negative: '−', neutral: '•' } as const;
  const illustrated = ['momentum', 'stealth', 'shield', 'exploit', 'aid', 'growth', 'harm', 'bind'] as const;
  return `<div class="status-chits" role="group" aria-label="${side === 'hero' ? 'Hero' : 'Enemy'} effects">
    ${chits
      .map(({ id, label, tone }) => {
        const art =
          id === 'swarm'
            ? 'melee'
            : id === 'arcane-bomb'
              ? 'discharge'
              : illustrated.find((action) => action === id);
        return `<button type="button" class="status-chit status-${tone}" data-status-side="${side}" data-status-id="${id}" aria-expanded="${selected === id}" aria-controls="${side}-effect-detail"><span aria-hidden="true">${art ? actionArtIcon(art) : symbol[tone]}</span> ${label}</button>`;
      })
      .join('')}
  </div>`;
}
