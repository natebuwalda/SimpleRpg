import { unusedSkillSummary } from './unused-skills';
import { advancementControls } from './advancement';
import { actionArtIcon, uiArtIcon } from './ui-art';
import { restartNote, saveRecovery } from './save-recovery';
import { DESKTOP_BATTLE_QUERY, PORTRAIT_BATTLE_QUERY } from './stage-layout';
import { expeditionButton, renderExpeditionPanel, type ExpeditionPanel, type ExpeditionMapDisplay } from './expedition';
import { projectAdventure } from '../game/roster';
import { CURRENT_ROSTER_VERSION } from '../game/save-keys';
import type { UiAction, Character, Checkpoint, Direction, GameState, BattleState, TurnRolls } from '../game/types';
import { SHOP_LABELS, type ShopKind } from '../game/shops';
import { canReachShop } from '../game/shop-placement';
import { canOpenChest } from '../game/map-features';
import { iconMarkup } from './icons';
import { healthOutcome, type HealthOutcomeKind } from './health-outcome';
import type { EncounterLogEntry } from './encounter-log';
import { consumableDescription, consumableDetail, consumableLabel, describeConsumableUse, itemPanel, ownedConsumables } from './items';
import { readConsumable, type ConsumableId } from '../game/consumables';
import { adventureCharacter, explorationItemReason, withElixir } from '../game/consumable-effects';
import { mountShop } from './shop';
import { AFFIX_LABELS } from '../game/affixes';
import { deriveStats } from '../game/character';
import { CLASS_ACTION_DEFINITIONS, CLASS_DEFINITIONS, OFFENSIVE_ACTIONS, getCappedCombatStats } from '../game/combat-actions';
import type { PoolRoll } from '../game/dice';
import { combatCommandUnavailableReason, getBattlePools, itemUnavailableReason, previewOpeningPrepare, projectHeroStart } from '../game/battle';
import { BESTIARY, type MonsterId } from '../game/monsters';
import { MONSTER_AFFIX_LABELS, MONSTER_RARITY_LABELS, monsterAffixTier } from '../game/monster-rarity';
import { attackForLoadout, parseGearLoadout, swapGear, type GearLoadout } from '../game/gear';
import { bindPreviewText, gearActionsPanel } from './gear-actions';
import { compareLoadouts, equipmentPicker, equipmentPreview, equipmentStats, equipmentSummary, gearDetail, gearLabel, initiativeText, selectedEquipment } from './equipment';
import { BOSSES, TUTORIAL_BOSS_ID } from '../game/bosses';
import { getBossRoomState } from '../game/boss-room';
import { BOAR_CHARGE_DICE, GAZE_PENALTY, MAUL_DICE, MURK_PENALTY, OGRE_ATTACK_BONUS, OGRE_DEFENSE_PENALTY,
  SLYMOK_DEFENSE_SWING, STITCH_HEAL, STITCH_INTERRUPT, bossCombatPools, nextBossAction, type BossAction } from '../game/boss-combat';
import { canFindInNextBiome, canFindMoreMonsters, getRemainingMonsterCount, willFindChangeBiome } from '../game/world';
import { combatStatusChits, mapStatusChits, monsterAffixDescription, statusChitMarkup, type StatusChit, type StatusSide } from './status-chits';
import { mountCharacterCreation } from './character-creation';
import { classActionDetails, resourceText } from './class-action';
import {mountRoster} from './roster';
import {mountConfirmation} from './confirmation';
import { SKILL_KEYS, SKILL_DESCRIPTIONS } from '../game/skills';
import type {RosterObservation,RosterSlot} from '../game/roster';
import {progressionSummary} from '../game/progression';

export interface Ui {
  render(state: GameState, saveStatus: string, unsavedProgress?:boolean, canSave?:boolean, featurePending?: boolean, gatePending?: boolean, history?: readonly EncounterLogEntry[], expedition?: ExpeditionMapDisplay): void;
  renderExpedition(panel: ExpeditionPanel): void;
  selectCharacter(id: string): void;
  focusMap(): void;
  isConfirming():boolean;
  onAction(handler: (action: UiAction) => void): void;
  setBusy(busy: boolean): void;
  setRoster(observation:RosterObservation,canMutate:boolean):void;
  setCreationPending(pending:boolean):void;
  showCreationMessage(message:string):void;
  showRosterMessage(message:string):void;
  confirmDiscard():void;
  completeCreation(focusMap?: boolean):void;
}

function characterDetails(checkpoint: Checkpoint, canSpend: boolean, open: boolean, equipmentDraft: GearLoadout | null, battle?: BattleState): string {
  const { progression, equipment } = checkpoint;
  const character = battle ? withElixir(battle.baseCharacter, battle.items.activeElixir) : adventureCharacter(checkpoint);
  const a = character.attributes, s = character.skills, stats = deriveStats(character), offense = battle?.offense ?? attackForLoadout(equipment), pools = getCappedCombatStats(character, offense, stats.initiative);
  const controls = advancementControls(checkpoint, canSpend);
  return `<details class="game-details" data-character-sheet ${open ? 'open' : ''}><summary>${uiArtIcon('character')}Character</summary><div class="detail-content">
    <h2 aria-label="Character name"></h2>
    <p aria-label="Character progression">${progressionSummary(progression)}</p>
    <p aria-label="Character attributes">Prowess ${a.prowess} · Cunning ${a.cunning} · Resistance ${a.resistance}</p>
    <p aria-label="Character skills">${SKILL_KEYS.map(key => `${key[0].toUpperCase() + key.slice(1)} ${s[key]}${SKILL_DESCRIPTIONS[key] === 'No gameplay check yet' ? ' (unused)' : ''}`).join(' · ')}</p>
    ${unusedSkillSummary()}<p aria-label="Derived stats">Health <strong>${stats.maxHp}</strong> · Initiative <strong>${initiativeText(pools)}</strong> · Resource capacity <strong>${stats.resourceCapacity}</strong></p>
    <p aria-label="Character class">${CLASS_DEFINITIONS[character.classId].label}</p>
    <p aria-label="Combat pools">${OFFENSIVE_ACTIONS[offense].label} <strong>${pools.attack}d10</strong> · Defense <strong>${pools.defense}d10</strong></p>${classActionDetails(character)}${controls}
    ${equipmentSummary(equipment, checkpoint.gold)}${equipmentDraft ? equipmentPicker(checkpoint, equipmentDraft, canSpend) : ''}</div></details>`;
}
function diceText(label: string, roll: PoolRoll): string {
  return `<p aria-label="${label}"><strong>${label}</strong><br>Original: ${roll.original.join(', ')}. Bonus: ${roll.bonus.join(', ') || 'none'}. Successes: ${roll.successes}.</p>`;
}
function attackEffects({ attacker, resourceGain, stacksAdded, absorbed }: Extract<TurnRolls[number], { kind: 'attack' }>): string {
  return [
    resourceGain ? `Gained ${resourceGain} Resource.` : '',
    stacksAdded ? `Added ${stacksAdded} Exploit stack.` : '',
    attacker === 'enemy' && absorbed ? `Shield absorbed ${absorbed} damage.` : '',
  ].filter(Boolean).join(' ');
}

function describeTurnEntry(entry: TurnRolls[number], enemyName: string, format: 'plain' | 'compact' | 'detailed' = 'plain'): string {
  const compact = format === 'compact';
  const health = (kind: HealthOutcomeKind, amount: number, text: string) =>
    format !== 'plain' && amount > 0 ? healthOutcome(kind, text) : text;
  switch (entry.kind) {
    case 'exploit': return `Exploit: ${health('player-damage', entry.damage, `${entry.damage} direct damage`)}. Converted ${entry.stacks} stacks and gained ${entry.resourceGain} Resources. ${entry.currentResources} remaining.`;
    case 'momentum': return `Momentum: 1 stack gained (${entry.stacks} total). Spent ${entry.cost} Resources. ${entry.currentResources} remaining.`;
    case 'nuke': return `Nuke: ${health('player-damage', entry.damage, `${entry.damage} damage`)}. ${enemyName} blocked ${Math.min(entry.baseDamage, entry.defense.successes)} of ${entry.baseDamage} with Defense. Spent 1 Resource. ${entry.currentResources} remaining.`;
    case 'monsterGuarded': return `${enemyName} used Guarded to absorb ${entry.absorbed} damage.`;
    case 'monsterRegenerating': return `${enemyName} regenerated ${health('monster-healing', entry.healed, `${entry.healed} Health`)}. ${entry.remaining} ${entry.remaining === 1 ? 'heal' : 'heals'} left.`;
    case 'monsterFrenzied': return `${enemyName} became Frenzied and gained ${entry.bonus} attack dice.`;
    case 'bossWindUp': return `${enemyName} paws the ground. Charge is next.`;
    case 'bossCharge': return `${enemyName} Charges with +${entry.bonus} attack dice.`;
    case 'bossMurk': return `${enemyName} creates fog. Your next basic attack loses ${MURK_PENALTY} dice.`;
    case 'bossFogCleared': return 'Murk cleared.';
    case 'bossParry': return `${enemyName} takes a Parry stance.`;
    case 'bossCounter': return `${enemyName} counters your basic attack.`;
    case 'bossMaul': return `${enemyName} uses Maul with +${MAUL_DICE} attack dice.`;
    case 'bossRecover': return `${enemyName} recovers and skips its attack.`;
    case 'bossVenomApplied': return `${enemyName} applies Venom for your next two turns.`;
    case 'bossVenomTick': return `Venom: ${health('monster-damage', entry.damage, `${entry.damage} damage`)}. ${entry.remaining} ticks left.${entry.absorbed ? ' Shield absorbed the tick.' : ''}${entry.resourceGain ? ' Gained 1 Resource.' : ''}`;
    case 'bossGazeWarning': return `${enemyName} fixes its gaze on you. Petrifying Gaze is next.`;
    case 'bossGaze': return `Petrifying Gaze lowers your initiative successes by ${GAZE_PENALTY} next round.`;
    case 'bossGazeExpired': return 'Petrifying Gaze expired.';
    case 'bossStitchPrep': return `${enemyName} prepares Stitch Flesh. Deal ${STITCH_INTERRUPT} Health damage to interrupt it.`;
    case 'bossStitchHeal': return format !== 'plain'
      ? `Stitch Flesh: ${health('monster-healing', entry.healed, `${entry.healed} Health restored`)}.`
      : `Stitch Flesh restores ${entry.healed} Health.`;
    case 'bossStitchInterrupted': return 'Stitch Flesh interrupted. The Flesh Golem attacks instead.';
    case 'bossBreakChains': return `Break Chains: +${OGRE_ATTACK_BONUS} attack and −${OGRE_DEFENSE_PENALTY} Defense dice for the encounter.`;
    case 'bossPuffUp': return `Slymok puffs up. +${SLYMOK_DEFENSE_SWING} Defense dice for your next action.`;
    case 'bossDeflate': return `Slymok deflates. −${SLYMOK_DEFENSE_SWING} Defense dice for your next action.`;
    case 'bossSlymokDefenseExpired': return 'Slymok returns to normal Defense.';
    case 'execute': return 'Execute: Target defeated.';
    case 'openingPrepare': return `Opening Prepare: ${entry.successes} initiative successes for round one. Stealth active. Spent 1 Resource. ${entry.currentResources} remaining.`;
    case 'prepare': return `Prepare: ${entry.successes} initiative successes next round. Stealth active. Spent 1 Resource. ${entry.currentResources} remaining.`;
    case 'stealth': {
      const outcome = entry.detected ? `${enemyName} detects you and acts.` : `${enemyName} skips its action.`;
      return `Stealth: ${entry.cunning.successes} vs ${entry.detection.successes}. ${outcome}`;
    }
    case 'study': return entry.released
      ? `Study: Released ${entry.released} reserved Resources. ${entry.currentResources} available.`
      : `Study: Reserved ${entry.reservedResources} Resources for Shield. ${entry.currentResources} available.`;
    case 'heal': return `Heal: ${health('player-healing', entry.amount, `${entry.amount} Health restored`)}. Spent 1 Resource. ${entry.currentResources} remaining.`;
    case 'smite': return `Smite: ${health('player-damage', entry.amount, `${entry.amount} direct damage`)}. Gained 1 Resource. ${entry.currentResources} remaining.`;
    case 'affixCast': {
      if (entry.affix === 'bind') return `Bind: Spent ${entry.cost} to reduce ${enemyName}'s initiative successes next round.`;
      const spent = entry.cost ? ` Spent ${entry.cost} ${entry.cost === 1 ? 'Resource' : 'Resources'}.` : '';
      return `${AFFIX_LABELS[entry.affix]}: Active for ${entry.duration} ${entry.duration === 1 ? 'turn' : 'turns'}.${spent}`;
    }
    case 'affixTick': {
      const effect = entry.affix === 'aid' ? health('player-healing', entry.amount, `${entry.amount} Health restored`)
        : entry.affix === 'harm' ? `${health('player-damage', entry.amount, `${entry.amount} direct damage`)} to ${enemyName}` : `${entry.amount} Resource gained`;
      return `${AFFIX_LABELS[entry.affix]}: ${effect}.${entry.remaining ? '' : ' Effect expired.'}`;
    }
    case 'bindExpired': return 'Bind expired.';
    case 'itemUsed': return format !== 'plain' && readConsumable(entry.item)?.kind === 'health-potion'
      ? `${consumableLabel(entry.item)}: ${health('player-healing', entry.amount, `${entry.amount} Health restored`)}.`
      : describeConsumableUse(entry.item, entry.amount);
    case 'attack': {
      const { attacker, roll, absorbed = 0 } = entry;
      const effects = attackEffects(entry);
      const name = attacker === 'hero' ? 'You' : enemyName;
      const damage = roll.damage - absorbed;
      const applied = health(attacker === 'hero' ? 'player-damage' : 'monster-damage', damage, compact && !damage ? 'no damage' : `${damage} damage`);
      const outcome = compact ? applied : `${roll.attack.successes} vs ${roll.defense.successes} → ${applied}`;
      const { attack, defense } = roll;
      if (!compact) return `${name}: ${outcome}.${effects ? ' ' + effects : ''}`;
      const attackText = `${attack.successes} attack ${attack.successes === 1 ? 'success' : 'successes'}`;
      const defenseText = `${defense.successes} defense ${defense.successes === 1 ? 'success' : 'successes'}`;
      return `<span class="turn-attacker">${name}:</span> <span class="turn-damage">${outcome}.</span> <span class="turn-rolls"><span>${attackText}</span> <span class="turn-versus">vs</span> <span>${defenseText}</span><span class="turn-roll-period">.</span></span>${effects ? ` <span class="turn-effects">${effects}</span>` : ''}`;
    }
  }
}

function rollDetails(turn: TurnRolls | null | undefined, enemyName: string): string {
  if (!turn) return '';
  const exchanges = turn.map(entry => {
    if (entry.kind === 'momentum') return `<p>Momentum gained. No roll.</p><p>${describeTurnEntry(entry, enemyName, 'detailed')}</p>`;
    if (entry.kind === 'nuke') return diceText(`${enemyName} defense dice`, entry.defense) + `<p>${describeTurnEntry(entry, enemyName, 'detailed')}</p>`;
    if (entry.kind === 'stealth') return diceText('Your Stealth dice', entry.cunning)
      + diceText(`${enemyName} detection dice`, entry.detection) + `<p>${describeTurnEntry(entry, enemyName, 'detailed')}</p>`;
    if (entry.kind === 'heal' || entry.kind === 'smite') {
      return diceText(`${CLASS_ACTION_DEFINITIONS[entry.kind].label} dice`, entry.roll) + `<p>${describeTurnEntry(entry, enemyName, 'detailed')}</p>`;
    }
    if (entry.kind !== 'attack') return `<p>${describeTurnEntry(entry, enemyName, 'detailed')} No roll.</p>`;
    const hero = entry.attacker === 'hero';
    const effects = attackEffects(entry);
    return diceText(hero ? 'Your attack dice' : `${enemyName} attack dice`, entry.roll.attack)
      + diceText(hero ? `${enemyName} defense dice` : 'Your defense dice', entry.roll.defense)
      + (effects ? `<p>${effects}</p>` : '');
  }).join('');
  const noCounterattack = turn.length === 1 && turn[0].kind === 'attack' && turn[0].attacker === 'hero';
  return `<details class="game-details combat-inspection" name="combat-inspection" data-roll-details><summary>Roll details</summary><div class="detail-content" tabindex="0">
    <h2>Turn result</h2><p aria-label="Full turn result">${formattedTurnSummary(turn, enemyName)}</p>${exchanges}${noCounterattack ? '<p>No counterattack.</p>' : ''}
    <p>8–10 succeeds. Each original 10 adds one bonus die. Bonus dice never add another. Ties favor the defender.</p>${turn.some(entry => entry.kind === 'stealth') ? `<p>${enemyName} detects Stealth on a tie.</p>` : ''}</div></details>`;
}
function turnSummary(turn: TurnRolls, enemyName: string): string {
  return turn.map(entry => describeTurnEntry(entry, enemyName)).join(' ');
}

function formattedTurnSummary(turn: TurnRolls, enemyName: string): string {
  return turn.map(entry => describeTurnEntry(entry, enemyName, 'detailed')).join('<br>');
}

function turnResult(turn: TurnRolls, enemyName: string): string {
  if (!turn.length) return '';
  return `<ol class="description combat-result turn-result" role="list" aria-label="Last turn">${turn.map(entry =>
    `<li>${describeTurnEntry(entry, enemyName, 'compact')}</li>`,
  ).join('')}</ol>`;
}

function combatHistory(history: readonly EncounterLogEntry[], enemyName: string, open: boolean): string {
  return `<details class="game-details combat-inspection" name="combat-inspection" data-combat-log ${open ? 'open' : ''}><summary>Combat log</summary><div class="detail-content" tabindex="0">${history.length ? history.map(entry =>
    `<section><h2>${entry.kind === 'prelude' ? 'Before round one' : `Round ${entry.round}${entry.pending ? ' · in progress' : ''}`}</h2><p>${formattedTurnSummary(entry.rolls, enemyName)}</p></section>`,
  ).join('') : '<p>Resolved turns will appear here.</p>'}</div></details>`;
}

function battleMeter(value: number, maximum: number, kind: 'health' | 'resources') {
  const fill = maximum > 0 ? Math.max(0, Math.min(100, 100 * value / maximum)) : 0;
  return `<span class="battle-meter battle-meter-${kind}" aria-hidden="true" style="--battle-meter-fill:${fill}%"></span>`;
}

function firstCombatant(battle: BattleState): 'hero' | 'enemy' {
  return battle.heroPending ? 'hero' : battle.turnOrder[0].combatant;
}

function turnOrderDetails(battle: BattleState, enemyName: string, heroPortrait: string): string {
  const { turnOrder } = battle;
  const first = firstCombatant(battle);
  const afterOpening = previewOpeningPrepare(battle);
  const opening = afterOpening
    ? `<div class="opening-prepare"><button type="button" data-combat-command data-action="openingPrepare" aria-describedby="opening-prepare-effect">${actionArtIcon('openingPrepare')}Opening Prepare</button>
      <p id="opening-prepare-effect">1 Resource · +1 initiative success and Stealth. ${afterOpening[0].combatant === 'hero' ? 'You' : enemyName} would act first. ${enemyName} acts on a Stealth tie.</p></div>` : '';
  const enemy = battle.enemy;
  const spritePath = enemy.kind === 'boss' ? `bosses/${enemy.bossId}-map.png` : `monsters/${enemy.species}-map.png`;
  const enemyPortrait = `${import.meta.env.BASE_URL}sprites/${spritePath}`;
  return `<section class="turn-order"><h2>${first === 'hero' ? 'Your Turn' : `${enemyName}’s Turn`}</h2><ol aria-label="Turn Order">
    ${turnOrder.map(({ combatant, successes }) => `<li${combatant === first ? ' aria-current="step"' : ''}><img src="${combatant === 'hero' ? heroPortrait : enemyPortrait}" width="36" height="36" alt=""><span>${combatant === 'hero' ? 'You' : enemyName} · ${successes} ${successes === 1 ? 'success' : 'successes'}</span></li>`).join('')}
  </ol>${opening}</section>`;
}

function monsterDifficulty(species: MonsterId): string {
  const { tier } = BESTIARY[species];
  return tier[0].toUpperCase() + tier.slice(1);
}

function waveMonsters(checkpoint: Checkpoint, open: boolean): string {
  const monsters = checkpoint.world.encounters.map(({ id, species, position, rarity, affixes }) => {
    const { name } = BESTIARY[species];
    const difficulty = monsterDifficulty(species);
    const status = checkpoint.completedEncounterIds.includes(id) ? ' · Defeated' : '';
    const tier = monsterAffixTier(checkpoint.wave);
    const traits = affixes.length ? `<ul>${affixes.map(affix => `<li><strong>${MONSTER_AFFIX_LABELS[affix]}</strong> · ${monsterAffixDescription(affix, tier)}</li>`).join('')}</ul>` : '';
    return `<li><strong>${name}</strong> · ${difficulty} · ${MONSTER_RARITY_LABELS[rarity]} · (${position.x}, ${position.y})${status}${traits}</li>`;
  });
  return `<details class="game-details" data-wave-monsters ${open ? 'open' : ''}><summary>Monsters</summary>
    <div class="detail-content"><ul>${monsters.join('')}</ul></div></details>`;
}

function battleEnemyName({ enemy }: BattleState): string {
  return enemy.kind === 'boss' ? BOSSES[enemy.bossId].name : BESTIARY[enemy.species].name;
}

const bossCues: Record<BossAction, string> = {
  attack: 'Attack',
  windUp: 'Wind-up · The boar announces Charge and spends its turn.',
  charge: `Charge · A heavy attack with +${BOAR_CHARGE_DICE} dice.`,
  murk: 'Murk · Spends its turn creating fog.',
  parry: 'Parry stance · Prepares to counter a basic attack.',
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

function enemyDetails(battle: BattleState): { classification: string; cue?: string; mechanics: string } {
  const { enemy } = battle;
  if (enemy.kind === 'boss') {
    const { venomApplied, venomTicks, gazeQueued, stitchDamage, stitchUsed, chainsBroken } = battle.bossEffects;
    const pools = bossCombatPools(battle);
    const conditions = [
      enemy.bossId === 'toxic-scorpion' && !venomApplied && 'Venom · The first hit that deals Health damage poisons you for two turns.',
      venomTicks > 0 && !battle.heroPending && `Forecast · ${projectHeroStart(battle).hp} Health after Aid, Shield, and the next Venom tick.`,
      gazeQueued && `Petrifying Gaze · −${GAZE_PENALTY} initiative successes next round.`,
      enemy.bossId === 'flesh-golem' && !stitchUsed && 'Stitch Flesh · Triggers at half Health.',
      stitchDamage !== null && `Stitch Flesh interrupt · ${stitchDamage}/${STITCH_INTERRUPT} Health damage.`,
      enemy.bossId === 'ogre-hulk' && !chainsBroken && `Break Chains at half Health · +${OGRE_ATTACK_BONUS} Attack / −${OGRE_DEFENSE_PENALTY} Defense.`,
      chainsBroken && `Current pools · ${pools.attack}d10 Attack / ${pools.defense}d10 Defense.`,
      enemy.bossId === TUTORIAL_BOSS_ID && `Slymok’s current Defense · ${pools.defense}d10.`,
    ].filter(Boolean);
    return {
      classification: 'Boss',
      cue: `<p class="boss-notice" aria-label="Next boss action"><strong>Next</strong> · ${bossCues[nextBossAction(battle) ?? 'attack']}</p>`,
      mechanics: conditions.length ? `<ul class="monster-affixes" aria-label="Boss mechanics">${conditions.map(condition => `<li>${condition}</li>`).join('')}</ul>` : '',
    };
  }
  return {
    classification: `<span aria-label="Monster difficulty">${monsterDifficulty(enemy.species)}</span> · <span class="rarity-${enemy.rarity}" aria-label="Monster rarity">${MONSTER_RARITY_LABELS[enemy.rarity]}</span>`,
    mechanics: '',
  };
}

function classBattleDetails(battle: BattleState): string {
  const { classAction: action } = battle;
  switch (action.kind) {
    case 'momentum': {
      const pools = getBattlePools(battle);
      return `<div class="battle-class-values"><span aria-label="Momentum cost">Momentum cost · ${action.stacks}</span>
        <span aria-label="Battle Melee and Defense">Melee ${pools.attack}d10 · Defense ${pools.defense}d10</span>
        <span aria-label="Execute threshold">Execute requires target Health below ${projectHeroStart(battle).currentResources}</span></div>`;
    }
    case 'exploit': return '';
    case 'nuke': return `<div class="battle-class-values"><span aria-label="Nuke damage">Nuke · ${action.damage} base damage</span></div>`;
    case 'cleric': return '';
  }
}

export function mountUi(root: HTMLElement, allowEarlyBiome = false): Ui {
  root.innerHTML = `
    <main class="game-shell" data-mode="title">
      <header><span class="wordmark">SIMPLE RPG</span><span class="map-mode-title"></span><span class="wave-indicator" aria-label="Current wave" hidden></span><span class="edition">ITERATION 32</span></header>
      <p id="combat-announcement" class="sr-only" role="status" aria-label="Combat result" aria-atomic="true"></p>
      <section class="play-area">
        <div class="world-frame scene-region"><p class="map-scene-caption" aria-hidden="true"></p><div id="canvas" role="img" aria-label="Forest overworld"></div></div>
        <section class="panel" aria-label="Game controls">
          <div id="screen">
          <div class="eyebrow">A LITTLE ADVENTURE</div>
          <h1>Simple RPG</h1>
          <p class="description">A quiet clearing. Three little slimes.<br>A journey begins with one step.</p>
          <div class="actions"><button data-action="newGame" class="primary">New Game <span aria-hidden="true">↗</span></button><button disabled>Continue</button></div>
          </div>
          <p class="save-status" role="status" aria-label="Save status">No saved adventure yet.</p>
        </section>
      </section>
      <footer><span>A WORLD IN YOUR POCKET</span><span>TOUCH · KEYBOARD</span></footer>
    </main>`;
  let handler: (action: UiAction) => void = () => {};
  let observation:RosterObservation={status:'empty',raw:null,roster:{version:CURRENT_ROSTER_VERSION,slots:[]}},canMutate=false;
  let roster:ReturnType<typeof mountRoster>|null=null;
  let discard:ReturnType<typeof mountConfirmation>|null=null;
  let shopView: ReturnType<typeof mountShop> | null = null;
  let creation: ReturnType<typeof mountCharacterCreation> | null = null;
  let focusNewAdventure=false;
  let currentState: GameState = { kind: 'title' };
  let currentStatus = '';
  let currentDirty=false;
  let currentCanSave=true;
  let currentExpedition=false;
  let busy = false;
  let active = true;
  let pointerAllowed = false;
  let pendingFocus: string | null = null;
  let announcedTurn: TurnRolls | null = null;
  let turnNumber = 0;
  let studyDraft = '1';
  let bindDraft = '1';
  let equipmentDraft: GearLoadout | null = null;
  let pendingEquipmentFocus = false;
  let visibleChits: Record<StatusSide, StatusChit[]> = { hero: [], enemy: [] };
  const selectedChits: Partial<Record<StatusSide, string>> = {};
  const sides = ['hero', 'enemy'] as const;
  function refreshChitDisclosure(side: StatusSide) {
    const selected = visibleChits[side].find(chit => chit.id === selectedChits[side]);
    root.querySelectorAll<HTMLButtonElement>(`[data-status-side="${side}"]`).forEach(button => {
      button.setAttribute('aria-expanded', String(button.dataset.statusId === selected?.id));
    });
    const detail = root.querySelector<HTMLElement>(`#${side}-effect-detail`);
    if (detail) {
      detail.hidden = !selected;
      detail.textContent = selected ? `${selected.label}. ${selected.detail}` : '';
    }
  }
  const blockedKeys = new Set<string>();
  function closeCreation(){
    creation?.destroy();creation=null;root.querySelector('.game-shell')!.classList.remove('creating');
  }
  function commitCharacter(character:Character){
    if(!creation || !active || currentState.kind!=='title')return;
    handler({type:'newGame',character});
  }
  function openCreation(respec?: RosterSlot){
    if(creation || currentState.kind!=='title')return;
    roster?.destroy();roster=null;
    root.querySelector('.game-shell')!.classList.add('creating');
    creation=mountCharacterCreation(root.querySelector<HTMLElement>('#screen')!,{
      onBegin(character){
        if(!active)return;
        if(respec)handler({type:'respecSkills',id:respec.id,expectedRevision:respec.revision,skills:character.skills});
        else commitCharacter(character);
      },
      onSave(character){if(active)handler({type:'saveCharacter',character});},
      onCancel(){closeCreation();api.render(currentState,currentStatus);root.querySelector<HTMLButtonElement>('[data-roster="create"]')?.focus();},
    }, respec ? projectAdventure(respec) ?? undefined : undefined);
  }
  window.addEventListener('blur', () => { active = false; pointerAllowed = false; pendingFocus = null; pendingEquipmentFocus = false; });
  window.addEventListener('focus', () => { active = true; });
  document.addEventListener('visibilitychange', () => {
    active = !document.hidden;
    if (!active) { pointerAllowed = false; pendingFocus = null; pendingEquipmentFocus = false; }
  });
  function claimClick(event: MouseEvent): boolean {
    if (!active || (event.detail > 0 && !pointerAllowed)) return false;
    pointerAllowed = false;
    return true;
  }
  let chosenItem: ConsumableId | undefined;

  function updateItemControls() {
    const select = root.querySelector<HTMLSelectElement>('[data-item-choice]');
    const use = root.querySelector<HTMLButtonElement>('[data-action="useItem"]');
    const reasonText = root.querySelector<HTMLElement>('#item-reason');
    if (!select || !use || !reasonText || !chosenItem) return;
    const reason = currentState.kind === 'battle' ? itemUnavailableReason(currentState.battle, chosenItem)
      : currentState.kind === 'exploring' && currentCanSave && !currentDirty ? explorationItemReason(currentState.checkpoint, chosenItem, currentExpedition)
      : 'Using an item here requires a current saved adventure.';
    root.querySelector('[data-item-preview]')!.innerHTML = `<p>${consumableDetail(chosenItem)}</p><p>${consumableDescription(chosenItem, true)}</p>`;
    reasonText.textContent = reason ?? '';
    reasonText.hidden = !reason;
    select.disabled = busy;
    use.disabled = busy || !!reason || currentExpedition && (!currentCanSave || currentDirty);
    use.toggleAttribute('data-unavailable', !!reason);
  }

  const isBattleCommand = (target: EventTarget | null) => target instanceof Element && !!target.closest('[data-combat-command]');
  function closeMapDetails(details: HTMLDetailsElement): void {
    details.open = false;
    const summary = details.querySelector('summary');
    summary?.focus({ preventScroll: true });
    summary?.scrollIntoView({ block: 'nearest' });
  }
  root.addEventListener('pointerdown', event => { pointerAllowed = active && (!busy || !isBattleCommand(event.target)); }, true);
  root.addEventListener('pointercancel', () => { pointerAllowed = false; }, true);
  const desktopCombat = window.matchMedia(DESKTOP_BATTLE_QUERY);
  const portraitCombat = window.matchMedia(PORTRAIT_BATTLE_QUERY);
  function arrangeBattleDetails(): void {
    if (currentState.kind !== 'battle') return;
    const screen = root.querySelector('#screen')!;
    const details = screen.querySelector('.detail-region');
    const character = screen.querySelector('[data-character-sheet]');
    const commandInfo = screen.querySelector('.combat-command-info');
    const hero = screen.querySelector('.hero-region');
    if (!details || !character || !commandInfo || !hero) return;

    const detailParent = desktopCombat.matches ? commandInfo : screen;
    const characterParent = desktopCombat.matches ? hero : details;
    const items = screen.querySelector('[data-items-panel]');
    const phoneTools = screen.querySelector('.phone-combat-tools');
    const itemParent = portraitCombat.matches && phoneTools ? phoneTools : details;
    if (details.parentNode === detailParent && character.parentNode === characterParent && (!items || items.parentNode === itemParent)) return;
    const focused = document.activeElement;
    if (details.parentNode !== detailParent) detailParent.append(details);
    if (items && items.parentNode !== itemParent) {
      const before = itemParent === phoneTools ? phoneTools?.querySelector('button') : details.querySelector('[data-roll-details], [data-character-sheet], [data-combat-log]');
      itemParent.insertBefore(items, before ?? null);
    }
    if (character.parentNode !== characterParent) {
      characterParent.insertBefore(character, desktopCombat.matches ? null : details.querySelector('[data-combat-log]'));
    }
    if (focused instanceof HTMLElement && screen.contains(focused)) focused.focus({ preventScroll: true });
  }

  function fitTurnAboveInspection(inspection: HTMLDetailsElement) {
    if (currentState.kind !== 'battle' || desktopCombat.matches || !inspection.open) return;
    const result = root.querySelector('.result-region')?.getBoundingClientRect();
    const command = root.querySelector('.four-combat-actions .primary')?.getBoundingClientRect();
    if (!result || !command) return;
    const top = Math.min(result.top, command.top) - 8;
    const bottom = Math.max(result.bottom, command.bottom) - inspection.getBoundingClientRect().top + 8;
    if (top < 0 || bottom > 0) {
      window.scrollBy(0, Math.min(top, bottom));
    }
  }
  root.addEventListener('toggle', event => {
    if (event.target instanceof HTMLDetailsElement && event.target.classList.contains('combat-inspection')) {
      const inspection = event.target;
      requestAnimationFrame(() => {
        if (inspection.isConnected) fitTurnAboveInspection(inspection);
      });
    }
  }, true);
  window.addEventListener('resize', () => {
    arrangeBattleDetails();
    const inspection = root.querySelector<HTMLDetailsElement>('.combat-inspection[open]');
    if (inspection) fitTurnAboveInspection(inspection);
  });
  root.addEventListener('keydown', event => {
    if (event.key === 'Escape' && event.target instanceof Element) {
      const mapDetails = event.target.closest<HTMLDetailsElement>('[data-map-details][open]');
      if (mapDetails) {
        event.preventDefault();
        closeMapDetails(mapDetails);
        return;
      }
      const inspection = event.target.closest<HTMLDetailsElement>('.combat-inspection[open]');
      if (inspection) {
        event.preventDefault();
        inspection.open = false;
        inspection.querySelector('summary')?.focus({ preventScroll: true });
        inspection.scrollIntoView({ block: 'nearest' });
        return;
      }
    }
    if(event.target instanceof Element && event.target.closest('input,textarea,select,[contenteditable="true"]'))return;
    if (event.key !== 'Enter' && event.key !== ' ') return;
    if ((busy && isBattleCommand(event.target)) || !active || event.repeat || blockedKeys.has(event.key)) {
      blockedKeys.add(event.key);
      event.preventDefault();
    }
  }, true);
  window.addEventListener('keyup', event => {
    if (blockedKeys.has(event.key)) { event.preventDefault(); blockedKeys.delete(event.key); }
  }, true);
  root.addEventListener('input', event => {
    if (!(event.target instanceof HTMLInputElement) || currentState.kind !== 'battle') return;
    const { id, value, valueAsNumber } = event.target;
    if (id !== 'study-amount' && id !== 'bind-amount') return;
    const action = id === 'study-amount' ? 'study' : 'bind';
    if (action === 'study') studyDraft = value;
    else bindDraft = value;
    const { battle } = currentState;
    const reason = combatCommandUnavailableReason(battle, action, valueAsNumber);
    const button = root.querySelector<HTMLButtonElement>(`[data-action="${action}"]`)!;
    const details = root.querySelector<HTMLElement>(`#${action}-reason`)!;
    button.toggleAttribute('data-unavailable', !!reason);
    button.disabled = busy || !!reason;
    if (action === 'bind') {
      event.target.setAttribute('aria-invalid', String(!!reason));
      root.querySelector('#bind-preview')!.textContent = reason ?? bindPreviewText(battle, valueAsNumber, battleEnemyName(battle));
    } else if (reason) button.setAttribute('aria-describedby', details.id);
    else button.removeAttribute('aria-describedby');
    details.textContent = reason ?? '';
    details.hidden = !reason;
  });
  root.addEventListener('change', event => {
    if (event.target instanceof HTMLSelectElement && event.target.hasAttribute('data-item-choice')) {
      chosenItem = readConsumable(event.target.value)?.id;
      updateItemControls();
      return;
    }
    if (!(event.target instanceof HTMLSelectElement) || !event.target.dataset.equipmentSlot || currentState.kind !== 'exploring') return;
    const picker = event.target.closest<HTMLFieldSetElement>('[data-equipment-picker]');
    if (!picker || picker.disabled) return;
    const { checkpoint } = currentState;
    const proposed = parseGearLoadout({
      weapon: picker.querySelector<HTMLSelectElement>('[data-equipment-slot="weapon"]')!.value || null,
      armor: picker.querySelector<HTMLSelectElement>('[data-equipment-slot="armor"]')!.value || null,
    });
    if (!proposed) {
      picker.querySelector<HTMLButtonElement>('[data-action="equip"]')!.disabled = true;
      return;
    }
    const swapped = swapGear(checkpoint.equipment, checkpoint.inventory, proposed);
    equipmentDraft = swapped?.equipment ?? checkpoint.equipment;
    picker.querySelector('[aria-label="Selected equipment"]')!.innerHTML = selectedEquipment(checkpoint, equipmentDraft);
    const comparison = compareLoadouts(checkpoint, equipmentDraft);
    picker.querySelector('[aria-label="Equipment preview"]')!.textContent = equipmentPreview(comparison);
    picker.querySelector('.equipment-stats ul')!.innerHTML = equipmentStats(comparison);
    picker.querySelector<HTMLButtonElement>('[data-action="equip"]')!.disabled = !swapped;
  });
  root.addEventListener('click', (event) => {
    if(creation||roster||discard)return;
    const button = (event.target as HTMLElement).closest<HTMLButtonElement>('button');
    if (!button || button.disabled || !claimClick(event)) return;
    const mapDetails = button.closest<HTMLDetailsElement>('[data-map-details]');
    if (mapDetails && button.hasAttribute('data-close-map-details')) {
      closeMapDetails(mapDetails);
      return;
    }
    if (button.hasAttribute('data-open-phone-log')) {
      const dialog = root.querySelector<HTMLDialogElement>('#phone-combat-log')!;
      const body = dialog.querySelector('.phone-log-content')!;
      body.replaceChildren();
      for (const selector of ['[data-roll-details] .detail-content', '[data-combat-log] .detail-content']) {
        const content = root.querySelector(selector);
        if (content) body.append(content.cloneNode(true));
      }
      dialog.addEventListener('close', () => {
        const fallback = root.querySelector<HTMLElement>('[data-combat-log] summary');
        (portraitCombat.matches ? button : fallback)?.focus({ preventScroll: true });
      }, { once: true });
      dialog.showModal();
      return;
    }
    const side = button.dataset.statusSide;
    const id = button.dataset.statusId;
    if ((side === 'hero' || side === 'enemy') && id) {
      if (selectedChits[side] === id) delete selectedChits[side];
      else selectedChits[side] = id;
      refreshChitDisclosure(side);
      return;
    }
    const routeCommand = expeditionButton(button);
    if (routeCommand) { handler(routeCommand); return; }
    const key = SKILL_KEYS.find(key => key === button.dataset.rating);
    if (key) handler({ type: 'spendPoint', rating: { group: 'skills', key } });
    else if (button.dataset.direction) handler({ type: 'move', direction: button.dataset.direction as Direction });
    else if (button.dataset.action === 'openShop' && button.dataset.shop && Object.hasOwn(SHOP_LABELS, button.dataset.shop)) {
      handler({ type: 'openShop', shop: button.dataset.shop as ShopKind });
    }
    else if (button.dataset.action === 'useItem') {
      if (chosenItem && !busy) {
        if (document.activeElement === button) pendingFocus = 'useItem';
        handler({ type: 'useItem', item: chosenItem });
      }
    }
    else if (button.dataset.action === 'equip') {
      if (equipmentDraft && !busy && currentState.kind === 'exploring') handler({ type: 'equip', loadout: equipmentDraft });
    }
    else if (button.dataset.action === 'study' || button.dataset.action === 'bind') {
      const type = button.dataset.action;
      handler({ type, amount: root.querySelector<HTMLInputElement>(`#${type}-amount`)?.valueAsNumber });
    }
    else if (button.dataset.action) handler({ type: button.dataset.action } as UiAction);
  });
  const api: Ui = {
    isConfirming(){return !!discard;},
    renderExpedition(panel) {
      currentState = { kind: 'title' };
      currentDirty = false;
      equipmentDraft = null;
      announcedTurn = null;
      turnNumber = 0;
      roster?.destroy(); roster = null;
      const shell = root.querySelector<HTMLElement>('.game-shell')!;
      shell.dataset.mode = 'expedition';
      shell.removeAttribute('data-recovering-expedition');
      shell.classList.remove('roster-visible');
      root.querySelector<HTMLElement>('.wave-indicator')!.hidden = true;
      root.querySelector('#combat-announcement')!.textContent = '';
      root.querySelector('[aria-label="Save status"]')!.textContent = panel.saveStatus;
      renderExpeditionPanel(root.querySelector<HTMLElement>('#screen')!, panel);
    },
    selectCharacter(id) { roster?.select(id); },
    focusMap() { focusNewAdventure=true; },
    setRoster(next,allow){observation=next;canMutate=allow;roster?.update(next,allow);},
    onAction(next) { handler = next; },
    setCreationPending(value){creation?.setPending(value);roster?.setPending(value);},
    showCreationMessage(message){creation?.showMessage(message);},
    showRosterMessage(message){roster?.showMessage(message);},
    completeCreation(focusMap=true){closeCreation();focusNewAdventure=focusMap;},
    confirmDiscard(){
      if(discard)return;
      const screen = root.querySelector<HTMLElement>('#screen')!;
      const content = Array.from(screen.childNodes);
      const scroll = window.scrollY;
      discard = mountConfirmation(screen, {
        title:'Leave unsaved progress?', message:'Returning to characters discards progress since the last save. Keep playing to stay here and retry the save.',
        cancel:'Keep playing', confirm:'Discard unsaved progress',
        onCancel() {
          discard?.destroy();
          discard = null;
          screen.replaceChildren(...content);
          window.scrollTo(0, scroll);
          const target = screen.querySelector<HTMLElement>('[data-direction="up"]:not(:disabled)')
            ?? screen.querySelector<HTMLElement>('[data-action="returnToRoster"]');
          target?.focus({ preventScroll: true });
          target?.scrollIntoView({ block: 'nearest' });
        },
        onConfirm(){discard?.destroy();discard=null;handler({type:'discardProgress'});},
      });
    },
    setBusy(nextBusy) {
      busy = nextBusy;
      shopView?.setBusy(busy);
      root.querySelectorAll<HTMLButtonElement>('[data-combat-command],[data-find-command],[data-action="useItem"],[data-action="openChest"]').forEach(button => {
        if (busy && document.activeElement === button) pendingFocus = button.dataset.action!;
        button.disabled = busy || button.hasAttribute('data-unavailable') || !!root.querySelector('.game-shell[data-recovering-expedition]');
      });
      updateItemControls();
      root.querySelectorAll<HTMLInputElement>('#study-amount, #bind-amount').forEach(input => { input.disabled = busy; });
      const equipment = root.querySelector<HTMLFieldSetElement>('[data-equipment-picker]');
      const equip = equipment?.querySelector<HTMLButtonElement>('[data-action="equip"]');
      if (busy && equip && document.activeElement === equip) pendingEquipmentFocus = true;
      if (equipment) equipment.disabled = busy || equipment.hasAttribute('data-unavailable');
      if (!busy && pendingEquipmentFocus) {
        if (active && document.activeElement === document.body) {
          const target = equip && !equip.matches(':disabled') ? equip
            : equipment && !equipment.disabled ? equipment.querySelector('select')
            : root.querySelector<HTMLElement>('[data-character-sheet] summary');
          target?.focus({ preventScroll: true });
        }
        pendingEquipmentFocus = false;
      }
      root.querySelector('#screen')!.setAttribute('aria-busy', String(busy));
      if (!busy && pendingFocus) {
        if (active && document.activeElement === document.body) {
          const target = root.querySelector<HTMLButtonElement>(`[data-action="${pendingFocus}"]`);
          const itemFallback = pendingFocus === 'useItem' ? root.querySelector<HTMLElement>('[data-items-panel] select:not(:disabled), [data-items-panel]:not(:has(select)) summary') : null;
          const retryFeature = pendingFocus === 'openChest' ? root.querySelector<HTMLButtonElement>('[data-action="retrySave"]') : null;
          const next = target && !target.disabled ? target
            : retryFeature ?? itemFallback ?? root.querySelector<HTMLButtonElement>('[data-direction="up"]:not(:disabled)')
              ?? root.querySelector<HTMLButtonElement>('.four-combat-actions .primary:not(:disabled)')
              ?? root.querySelector<HTMLButtonElement>('#screen button:not(:disabled)');
          next?.focus({ preventScroll: true });
        }
        pendingFocus = null;
      }
    },
    render(state, saveStatus, unsavedProgress=false, canSave=true, featurePending=false, gatePending=false, history=[], expedition) {
      const previousKind = currentState.kind;
      const recoveredSave = currentDirty && !unsavedProgress && document.activeElement instanceof HTMLElement
        && document.activeElement.dataset.action === 'retrySave';
      const newMapNotice = state !== currentState && 'mapNotice' in state && !!state.mapNotice;
      const keepRollsOpen = state.kind === 'battle' && currentState.kind === 'battle' && !!root.querySelector('[data-roll-details][open]');
      const hasEncounter = state.kind === 'battle' || state.kind === 'victory' || state.kind === 'defeat';
      const keepHistoryOpen = hasEncounter && currentState.kind !== 'exploring' && !!root.querySelector('[data-combat-log][open]');
      const returningFromShop = currentState.kind === 'shopping' && state.kind === 'exploring' ? currentState.shop : null;
      const remaining = state.kind === 'title' ? 3 : getRemainingMonsterCount(state.checkpoint);
      const remainingText = `${remaining} ${remaining === 1 ? 'monster remains' : 'monsters remain'}.`;
      if (state.kind === 'battle' && (currentState.kind !== 'battle' || (state.battle.classAction.kind === 'nuke' && state.battle.classAction.reservedResources > 0))) studyDraft = '1';
      if (state.kind === 'battle' && currentState.kind !== 'battle') bindDraft = '1';
      if (state.kind === 'title' || focusNewAdventure) {
        equipmentDraft = null;
        chosenItem = undefined;
        for (const side of sides) delete selectedChits[side];
      }
      currentState = state;
      currentStatus = saveStatus;
      currentDirty=unsavedProgress;
      currentCanSave=canSave;
      currentExpedition=!!expedition;
      const waveIndicator = root.querySelector<HTMLElement>('.wave-indicator')!;
      waveIndicator.hidden = state.kind === 'title';
      waveIndicator.textContent = state.kind === 'title' ? '' : `${expedition ? 'Effective Wave' : 'Wave'} ${state.checkpoint.wave}`;
      const canChange=canSave&&!unsavedProgress;
      const canRetrySave = unsavedProgress && canSave && saveStatus.includes('cannot be saved') && (state.kind !== 'battle' || !!expedition);
      const keepMonstersOpen = !!root.querySelector('[data-wave-monsters][open]');
      const keepMapDetailsOpen = !!root.querySelector('[data-map-details][open]');
      const focusedMapDetail = document.activeElement instanceof Element && document.activeElement.closest('[data-map-details]')
        ? (document.activeElement.matches('summary') ? 'summary' : '[data-close-map-details]')
        : null;
      const keepItemsOpen = !!root.querySelector('[data-items-panel][open]');
      const focusedItem = document.activeElement === root.querySelector('[data-item-choice]');
      const keepSheetOpen=!!root.querySelector('[data-character-sheet][open]');
      const keepEquipmentStatsOpen = !!root.querySelector('[data-equipment-picker] .equipment-stats[open]');
      const focused = document.activeElement instanceof HTMLButtonElement && root.contains(document.activeElement) ? { action: document.activeElement.dataset.action, direction: document.activeElement.dataset.direction, rating: document.activeElement.dataset.rating, side: document.activeElement.dataset.statusSide, chit: document.activeElement.dataset.statusId } : null;
      const focusedEquipment = document.activeElement instanceof HTMLSelectElement && root.contains(document.activeElement)
        ? document.activeElement.dataset.equipmentSlot : undefined;
      const saveMessage = root.querySelector('[role="status"][aria-label="Save status"]')!;
      if (saveMessage.textContent !== saveStatus) saveMessage.textContent = saveStatus;
      if(discard)return;
      const shell = root.querySelector<HTMLElement>('.game-shell')!;
      shell.dataset.mode = state.kind;
      shell.toggleAttribute('data-recovering-expedition', !!expedition && (!canSave || featurePending));
      root.querySelector('.game-shell')!.classList.toggle('shop-visible', state.kind === 'shopping');
      if(state.kind==='shopping'){
        const merchant = state.checkpoint.shops.find(shop => shop.kind === state.shop)!;
        shopView ??= mountShop(root.querySelector<HTMLElement>('#screen')!, handler, claimClick);
        shopView.update(state.checkpoint, merchant, canChange);
        return;
      }
      shopView?.destroy();
      shopView = null;
      if(state.kind==='title'){
        root.querySelector('.game-shell')!.classList.add('roster-visible');
        if(creation)return;
        if(!roster)roster=mountRoster(root.querySelector<HTMLElement>('#screen')!,{onCreate:openCreation,onRespec:openCreation,onExplore(id){handler({type:'exploreSlot',id});},onResume(id){focusNewAdventure=true;handler({type:'resumeSlot',id});},onRestart(id,revision){focusNewAdventure=true;handler({type:'restartSlot',id,revision});},onDelete(id,revision){handler({type:'deleteSlot',id,revision});},onReset(raw,source){handler({type:'resetRoster',raw,source});}});
        roster.update(observation,canMutate);return;
      }
      roster?.destroy();roster=null;root.querySelector('.game-shell')!.classList.remove('roster-visible');
      const previousChits = visibleChits;
      visibleChits = state.kind === 'battle' ? combatStatusChits(state.battle)
        : { hero: state.kind === 'exploring' ? mapStatusChits(state.checkpoint) : [], enemy: [] };
      for (const side of sides) {
        if (!visibleChits[side].some(chit => chit.id === selectedChits[side])) delete selectedChits[side];
      }
      const chitsFor = (side: StatusSide) => statusChitMarkup(side, visibleChits[side], selectedChits[side]);
      const chitDetail = (side: StatusSide) => visibleChits[side].length ? `<p id="${side}-effect-detail" class="status-detail" hidden></p>` : '';
      const { maxHp, resourceCapacity } = deriveStats(adventureCharacter(state.checkpoint));
      const { character, progression } = state.checkpoint;
      const heroPortrait = `${import.meta.env.BASE_URL}sprites/classes/${character.classId}-portrait.png`;
      const heroIdentity = `<p class="desktop-hero"><strong data-hero-name></strong><span>${CLASS_DEFINITIONS[character.classId].label} · Level ${progression.level}</span></p>`;
      const { currentResources } = state.checkpoint;
      const checkpointResources = currentResources === undefined ? ''
        : `<p class="battle-pools" aria-label="Resources">${resourceText(currentResources, resourceCapacity)}</p>`;
      const loot = state.kind === 'victory' ? state.award?.loot : undefined;
      const rewardText = (format: typeof gearLabel, highlight = false) => {
        if (state.kind !== 'victory') return '';
        const amount = (kind: 'gold' | 'xp', label: string) => highlight ? `<strong class="reward-${kind}">${uiArtIcon(kind)}${label}</strong>` : label;
        const xp = amount('xp', `+${state.xpAwarded} XP`);
        const gold = loot ? ` ${amount('gold', `+${loot.gold} gold`)}.` : '';
        const gear = loot?.gear ? ` Found ${format(loot.gear)}${highlight ? '' : '.'}` : '';
        const level = state.levelGained ? `${highlight && gear ? '<br>' : ' '}Level ${state.checkpoint.progression.level} reached.` : '';
        return `${xp}.${gold}${gear}${level}`;
      };
      const reward = rewardText(gearLabel);
      const species = state.kind === 'battle'
        ? state.battle.enemy.kind === 'boss' ? undefined : state.battle.enemy.species : state.enemySpecies;
      const bossId = state.kind === 'battle'
        ? state.battle.enemy.kind === 'boss' ? state.battle.enemy.bossId : undefined : state.enemyBossId;
      const enemyName = bossId ? BOSSES[bossId].name : species ? BESTIARY[species].name : 'Monster';
      const roomStatus = getBossRoomState(state.checkpoint);
      const room = state.checkpoint.world.bossRoom;
      const optionalBoss = room?.bossId === TUTORIAL_BOSS_ID;
      const findLabel = willFindChangeBiome(state.checkpoint) ? 'Find in next biome' : 'Find more monsters';
      const entranceLocation = room ? `Entrance at ${room.entrance.x}, ${room.entrance.y}.` : '';
      const roomNotice = !room ? '' : gatePending ? `Retry save to unlock the boss room. ${entranceLocation}`
        : roomStatus === 'sealed' ? `Boss room sealed. ${entranceLocation}`
        : roomStatus === 'open' ? `Boss room unlocked. ${entranceLocation}${optionalBoss ? ` Fight Slymok or choose ${findLabel} to move on.` : ''}`
        : `${BOSSES[room.bossId].name} defeated.`;
      const bossNotice = roomNotice ? `<p class="boss-notice" role="status" aria-label="Boss room status">${roomNotice}</p>` : '';
      const canFind = state.kind === 'exploring' && !expedition && !gatePending && canFindMoreMonsters(state.checkpoint);
      const findControls = !canFind ? '' : `<div class="find-controls">
        <button class="roster-wide" data-find-command data-action="findMoreMonsters" ${canChange ? '' : 'disabled data-unavailable'}>${findLabel}</button>
        ${allowEarlyBiome ? `<button class="roster-wide" data-find-command data-action="findAndSpawnBoss" ${canChange ? '' : 'disabled data-unavailable'}>Find and Spawn Boss</button>` : ''}
        ${allowEarlyBiome && canFindInNextBiome(state.checkpoint) ? `<button class="roster-wide" data-find-command data-action="findInNextBiome" ${canChange ? '' : 'disabled data-unavailable'}>Skip to next biome</button>` : ''}
      </div>`;
      const mapNotice = 'mapNotice' in state ? state.mapNotice : undefined;
      const mapResult = mapNotice ? '<p class="map-result" role="status" aria-label="Map result" tabindex="-1"></p>' : '';
      if (state.kind === 'exploring') {
        const biome = state.checkpoint.world.tileset;
        root.querySelector('.map-mode-title')!.textContent = expedition ? 'Exploration' : 'Adventure Mode';
        root.querySelector('.map-scene-caption')!.textContent = `${biome[0].toUpperCase() + biome.slice(1)} · ${expedition ? 'Effective Wave' : 'Wave'} ${state.checkpoint.wave}`;
        root.querySelector('#screen')!.innerHTML = `
        <div class="hero-region"><div class="eyebrow">${expedition?.routeName ?? state.checkpoint.world.tileset}</div><h1>${expedition?.node ?? 'Find your way.'}</h1>${heroIdentity}
        <div class="stats"><div>${uiArtIcon('health')}HERO <strong aria-label="Hero health">${state.checkpoint.hp} / ${maxHp} Health</strong>${chitsFor('hero')}</div><span>POSITION <strong aria-label="Position">${state.checkpoint.position.x}, ${state.checkpoint.position.y}</strong></span></div>
        ${checkpointResources}${expedition ? `<p aria-label="Fortitude">${uiArtIcon('fortitude')}${expedition.fortitude} / ${expedition.maximumFortitude} Fortitude</p>` : ''}</div><div class="context-region"><p class="description"><span aria-label="Monsters remaining">${remainingText}</span><br>${remaining === 0 ? roomStatus === 'open' ? 'Ordinary monsters defeated.' : canFind ? 'The clearing is peaceful.' : 'There are no higher waves.' : expedition ? 'Clear the encounter to claim its rewards.' : 'Explore the clearing.'}</p>
        <nav class="dpad" aria-label="Movement"><button data-direction="up" aria-label="Move up" ${featurePending || (expedition && !canSave) ? 'disabled' : ''}>↑</button><button data-direction="left" aria-label="Move left" ${featurePending || (expedition && !canSave) ? 'disabled' : ''}>←</button><button data-direction="down" aria-label="Move down" ${featurePending || (expedition && !canSave) ? 'disabled' : ''}>↓</button><button data-direction="right" aria-label="Move right" ${featurePending || (expedition && !canSave) ? 'disabled' : ''}>→</button></nav>${bossNotice}${chitDetail('hero')}${expedition ? `<button data-action="retreatExpedition" ${canChange ? '' : 'disabled'}>Retreat</button>` : ''}</div>
        <div class="detail-region"><img class="map-rail-portrait" src="${import.meta.env.BASE_URL}sprites/classes/${character.classId}-portrait.png" width="128" height="128" alt=""><details class="game-details map-details" data-map-details ${keepMapDetailsOpen ? 'open' : ''}><summary>${uiArtIcon('map-details')}<span>Map details</span>${iconMarkup('chevron')}</summary>
        <div class="detail-content"><p aria-label="World size">${state.checkpoint.world.width} × ${state.checkpoint.world.height} tiles</p>
        ${roomNotice ? `<p>${roomNotice}</p>` : ''}<button type="button" data-close-map-details>Close map details</button></div></details></div>`;
      }
      if (state.kind === 'battle') {
        const { battle } = state;
        const actionState = battle.classAction;
        const actions = CLASS_DEFINITIONS[state.checkpoint.character.classId].classActions;
        const releaseShield = actionState.kind === 'nuke' && actionState.reservedResources > 0;
        const projectedResources = projectHeroStart(battle).currentResources;
        const canSelectAmount = actionState.kind === 'nuke' && !releaseShield && projectedResources > 0;
        const maxBind = Math.min(projectedResources, battle.gearActions.bind ?? 0);
        if (maxBind > 0 && Number(bindDraft) > maxBind) bindDraft = String(maxBind);
        const studyAmount = studyDraft === '' ? undefined : Number(studyDraft);
        const availability = actions.map(action => ({ action, reason: combatCommandUnavailableReason(battle, action, studyAmount) }));
        const actionButtons = availability.map(({ action, reason }) => {
          const label = action === 'study' && releaseShield ? 'Release Shield' : CLASS_ACTION_DEFINITIONS[action].label;
          return `<button data-combat-command data-action="${action}" ${reason ? `disabled data-unavailable aria-describedby="${action}-reason"` : ''}>${actionArtIcon(action === 'study' && releaseShield ? 'releaseShield' : action)}${label}</button>`;
        }).join('');
        const actionReasons = availability.filter(({ action, reason }) => reason || action === 'study').map(({ action, reason }) =>
          `<p class="action-reason" id="${action}-reason" ${reason ? '' : 'hidden'}>${reason ?? ''}</p>`,
        ).join('');
        const pools = getBattlePools(battle);
        const encounter = enemyDetails(battle);
        root.querySelector('#screen')!.innerHTML = `
        <div class="result-region" role="region" aria-label="Current turn" tabindex="0"><h2 class="current-turn-title">Current turn</h2>${battle.lastTurn ? turnResult(battle.lastTurn, enemyName) : `<p class="description combat-result">${OFFENSIVE_ACTIONS[battle.offense].label} ${pools.attack}d10 vs ${bossCombatPools(battle).defense}d10 defense.</p>`}</div>
        <div class="combat-sidebar"><div class="hero-region">
        <div class="combat-stats">
          <section class="combatant combat-hero" aria-labelledby="combat-hero-name" ${firstCombatant(battle) === 'hero' ? 'data-acts-first' : ''}>
            <img class="battle-hero-portrait" src="${heroPortrait}" width="128" height="128" alt="">
            <h2 id="combat-hero-name" class="combatant-name" data-hero-name></h2>
            <p class="combatant-meta">${CLASS_DEFINITIONS[character.classId].label} · Level ${progression.level}</p>
            <div class="battle-vital">${uiArtIcon('health')}<strong class="combatant-health" aria-label="Hero health">${battle.heroHp} / ${battle.maxHeroHp} Health</strong>
            ${battleMeter(battle.heroHp, battle.maxHeroHp, 'health')}</div>
            <div class="battle-vital">${uiArtIcon('resources')}<p class="combatant-meta" aria-label="Resources">${resourceText(actionState.currentResources, actionState.maxResources)}</p>
            ${battleMeter(actionState.currentResources, actionState.maxResources, 'resources')}</div>
            ${chitsFor('hero')}${chitDetail('hero')}
          </section>
          <section class="combatant combat-enemy" aria-labelledby="combat-enemy-name" ${firstCombatant(battle) === 'enemy' ? 'data-acts-first' : ''}>
            <h1 id="combat-enemy-name" class="combatant-name">${enemyName}</h1>
            <p class="combatant-meta">${encounter.classification}</p>
            <div class="battle-vital">${uiArtIcon('health')}<strong class="combatant-health" aria-label="Enemy health">${battle.enemyHp} / ${battle.enemy.stats.maxHp} Health</strong>
            ${battleMeter(battle.enemyHp, battle.enemy.stats.maxHp, 'health')}</div>
            ${chitsFor('enemy')}${chitDetail('enemy')}
          </section>
        </div>${encounter.cue ?? ''}${turnOrderDetails(battle, enemyName, heroPortrait)}
        <p class="battle-location"><strong>${state.checkpoint.world.tileset}</strong><span>${waveIndicator.textContent}</span></p>
        <p class="battle-nameplate" data-hero-name aria-hidden="true"></p></div>
        <div class="context-region"><div class="actions four-combat-actions"><button class="primary" data-combat-command data-action="${battle.offense}">${actionArtIcon(battle.offense)}${OFFENSIVE_ACTIONS[battle.offense].label}</button>
          ${actionButtons}<button data-combat-command data-action="run">${actionArtIcon('run')}Run</button></div>
        <div class="phone-combat-tools"><button type="button" data-open-phone-log aria-haspopup="dialog" aria-controls="phone-combat-log">Log &amp; rolls</button></div>
        <dialog id="phone-combat-log" class="phone-combat-log" aria-labelledby="phone-log-title">
          <div class="phone-log-header"><h2 id="phone-log-title">Combat log</h2><form method="dialog"><button autofocus>Close</button></form></div>
          <div class="phone-log-content"></div>
        </dialog>
        <div class="combat-command-info"><div class="combat-command-options"><div class="basic-attack"><h2>${actionArtIcon(battle.offense)}${OFFENSIVE_ACTIONS[battle.offense].label}</h2><p>Attack pool <strong>${pools.attack}d10</strong> · Resource cost <strong>0</strong></p></div>${canSelectAmount ? `<label class="study-amount">Resources to reserve <input id="study-amount" type="number" inputmode="numeric" min="1" max="${projectedResources}" step="1"></label>` : ''}
        ${actionReasons}</div></div></div></div>
        <div class="detail-region"><div class="battle-extra">${encounter.mechanics}${classBattleDetails(battle)}
        ${battle.heroPending ? '<p class="action-reason">Choose another action to finish this turn.</p>' : ''}
        ${gearActionsPanel(battle, bindDraft, enemyName)}</div></div>`;
        const studyInput = root.querySelector<HTMLInputElement>('#study-amount');
        if (studyInput) studyInput.value = studyDraft;
        const bindInput = root.querySelector<HTMLInputElement>('#bind-amount');
        if (bindInput) bindInput.value = bindDraft;
      }
      if (state.kind === 'victory' || state.kind === 'defeat') {
        const won = state.kind === 'victory';
        root.querySelector('#screen')!.innerHTML = `<div class="hero-region outcome-status"><img class="battle-hero-portrait" src="${heroPortrait}" width="128" height="128" alt=""><div class="outcome-heading"><h1 tabindex="-1">${won ? 'Victory!' : 'Defeated'}</h1>
          ${won || bossId || species ? `<p class="description">${won ? `${enemyName} defeated.<br> ${remainingText}` : `Defeated by ${enemyName}.`}</p>` : ''}
          </div><div class="outcome-vitals"><strong data-hero-name></strong><p aria-label="Hero health">${uiArtIcon('health')}${won ? state.checkpoint.hp : 0} / ${maxHp} Health</p>${won ? checkpointResources : ''}</div></div>
          <div class="result-region" role="region" aria-label="Current turn" ${state.lastTurn?.length ? 'tabindex="0"' : 'hidden'}><h2 class="current-turn-title">Current turn</h2>${state.lastTurn ? turnResult(state.lastTurn, enemyName) : ''}</div>
          <div class="context-region outcome-actions">${won ? `<section class="outcome-rewards"><h2>Rewards</h2><p class="description" aria-label="Battle rewards">${rewardText(gearDetail, true)}</p></section>`
            : `<p class="defeat-next">${expedition ? 'See the rewards you kept in the Expedition Summary.' : restartNote}</p>`}
          ${!won && saveStatus.startsWith('Restart could not be saved') ? `<p class="restart-pending" role="status">${saveStatus}</p>` : ''}
          <div class="actions"><button class="primary" data-action="${won || expedition ? 'acknowledgeVictory' : 'restart'}" ${(!won || expedition)&&!canChange?'disabled':''}>${expedition?.afterBattle ?? (won ? 'Return to map' : 'Restart adventure')}</button></div>
          ${won && (!expedition || !expedition.afterBattle) ? `<p class="outcome-return">Return to ${state.checkpoint.position.x}, ${state.checkpoint.position.y}.</p>` : ''}
          ${!won && !unsavedProgress ? '<button type="button" class="outcome-roster" data-action="returnToRoster">Return to characters</button>' : ''}</div>
          <div class="detail-region"></div>`;
      }
      {
        const turn = state.kind === 'battle' ? state.battle.lastTurn : state.lastTurn;
        const screen = root.querySelector('#screen')!;
        const context = screen.querySelector('.context-region') ?? screen;
        const details = screen.querySelector('.detail-region') ?? screen;
        if (state.kind === 'exploring') {
          if (canOpenChest(state.checkpoint)) {
            const trap = state.checkpoint.world.features?.trap;
            const warning = trap?.kind === 'chest' && state.checkpoint.mapFeatures?.trapDetected && !state.checkpoint.mapFeatures.trapSpent;
            context.insertAdjacentHTML('beforeend', `<div class="nearby-chest">
              ${mapResult}<button class="roster-wide" type="button" data-action="openChest" ${canChange ? '' : 'disabled data-unavailable'} ${warning ? 'aria-describedby="chest-warning"' : ''}>Open chest</button>
              ${warning ? `<p id="chest-warning" class="action-reason">Trap (Tier ${trap.tier}) detected.</p>` : ''}
            </div>`);
          } else if (mapResult) context.insertAdjacentHTML('beforeend', `<div class="nearby-chest">${mapResult}</div>`);
        } else if (state.kind === 'defeat' && mapResult) {
          context.insertAdjacentHTML('afterbegin', mapResult);
        }
        const result = screen.querySelector<HTMLElement>('.map-result');
        if (result && mapNotice) {
          const { trap, reward: found } = mapNotice;
          result.textContent = trap ?? '';
          if (found) result.insertAdjacentHTML('beforeend', `${trap ? ' ' : ''}Found ${found.kind === 'gear' ? gearDetail(found.item) : consumableDetail(found.item)}`);
        }
        if (state.kind === 'victory' && roomStatus === 'open') context.insertAdjacentHTML('beforeend', bossNotice);
        if (state.kind === 'battle' || state.kind === 'exploring') {
          const items = state.kind === 'battle' ? state.battle.items : state.checkpoint;
          const list = ownedConsumables(items.consumables);
          if (!chosenItem || !list.includes(chosenItem)) chosenItem = list[0];
          details.insertAdjacentHTML('beforeend', itemPanel(items, list, chosenItem, keepItemsOpen, state.kind === 'battle'));
          updateItemControls();
        }
        if (state.kind === 'exploring' && turn) context.insertAdjacentHTML('beforeend', turnResult(turn, enemyName));
        if (findControls) {
          const anchor = screen.querySelector('.nearby-chest') ?? screen.querySelector('.boss-notice') ?? screen.querySelector('.dpad');
          anchor?.insertAdjacentHTML('afterend', findControls);
        }
        if (state.kind === 'exploring') {
          const nearby = state.checkpoint.shops.filter(shop => canReachShop(state.checkpoint.position, shop));
          if (nearby.length) context.insertAdjacentHTML('beforeend', `<div class="nearby-shops" aria-label="Nearby shops">${nearby.map(shop =>
            `<button type="button" data-action="openShop" data-shop="${shop.kind}" ${featurePending || (expedition && !canSave) ? 'disabled' : ''}>Visit ${SHOP_LABELS[shop.kind]}</button>`).join('')}</div>`);
          details.insertAdjacentHTML('beforeend', waveMonsters(state.checkpoint, keepMonstersOpen));
        }
        details.insertAdjacentHTML('beforeend', rollDetails(turn, enemyName) + characterDetails(state.checkpoint,state.kind==='exploring'&&canChange,keepSheetOpen,
          state.kind==='exploring' ? equipmentDraft ?? state.checkpoint.equipment : null, state.kind === 'battle' ? state.battle : undefined));
        if (keepEquipmentStatsOpen) screen.querySelector('[data-equipment-picker] .equipment-stats')?.setAttribute('open', '');
        if (hasEncounter && (state.kind === 'battle' || history.length)) details.insertAdjacentHTML('beforeend', combatHistory(history, enemyName, keepHistoryOpen));
        if (keepRollsOpen) screen.querySelector('[data-roll-details]')?.setAttribute('open', '');
        arrangeBattleDetails();
        const canLeave = state.kind !== 'battle' || !!expedition && (!canSave || featurePending);
        if (unsavedProgress) context.insertAdjacentHTML('afterbegin', saveRecovery(saveStatus, canRetrySave, canLeave, state.kind === 'battle'));
        else if (canLeave && state.kind !== 'defeat') details.insertAdjacentHTML('beforeend','<button class="roster-wide return-roster" data-action="returnToRoster">Return to characters</button>');
        screen.querySelector('[aria-label="Character name"]')!.textContent=state.checkpoint.character.name;
        for (const name of screen.querySelectorAll('[data-hero-name]')) name.textContent = character.name;
        const announcement = root.querySelector('#combat-announcement')!;
        if (turn && turn !== announcedTurn) {
          announcedTurn = turn;
          if (turn[0]?.kind === 'openingPrepare' || (state.kind === 'battle' && state.battle.heroPending)) announcement.textContent = turnSummary(turn, enemyName);
          else {
            turnNumber++;
            announcement.textContent = `Turn ${turnNumber}. ${turnSummary(turn, enemyName)}${reward?' '+reward:''}`;
          }
        } else if (!turn) {
          announcedTurn = null;
          turnNumber = 0;
          if (announcement.textContent) announcement.textContent = '';
        }
      }
      for (const side of sides) refreshChitDisclosure(side);
      if (returningFromShop) {
        root.querySelector<HTMLElement>(`[data-action="openShop"][data-shop="${returningFromShop}"]`)?.focus();
      } else if ((state.kind === 'victory' || state.kind === 'defeat') && (previousKind !== state.kind || recoveredSave)) {
        (root.querySelector<HTMLElement>('.outcome-actions [data-action="retrySave"]')
          ?? root.querySelector<HTMLElement>('.outcome-actions .primary:not(:disabled), .outcome-actions [data-action="returnToRoster"]'))?.focus();
        if (document.activeElement === document.body) root.querySelector<HTMLElement>('.outcome-status h1')?.focus();
      } else if (state.kind === 'exploring' && (previousKind === 'victory' || recoveredSave)) {
        const target = gatePending ? root.querySelector<HTMLElement>('[data-action="retrySave"]') : null;
        (target ?? root.querySelector<HTMLElement>('[data-direction="up"]:not(:disabled)'))?.focus();
      } else if(focusNewAdventure&&state.kind==='exploring'){
        window.scrollTo(0, 0);
        root.querySelector<HTMLButtonElement>('[data-direction="up"]')?.focus({preventScroll:true});focusNewAdventure=false;
      } else if (focusedItem) {
        root.querySelector<HTMLElement>('[data-item-choice]:not(:disabled)')?.focus({ preventScroll: true });
      } else if (focusedMapDetail && state.kind === 'exploring') {
        root.querySelector<HTMLElement>(`[data-map-details] ${focusedMapDetail}`)?.focus({ preventScroll: true });
      } else if (focusedEquipment) {
        const target = root.querySelector<HTMLSelectElement>(`[data-equipment-slot="${focusedEquipment}"]`);
        const fallback = root.querySelector<HTMLElement>('[data-character-sheet] summary');
        (target && !target.matches(':disabled') ? target : fallback)?.focus({ preventScroll: true });
      } else if (focused?.chit && (focused.side === 'hero' || focused.side === 'enemy')) {
        const side = focused.side;
        const group = `[data-status-side="${side}"]`;
        const former = previousChits[side];
        const formerIndex = former.findIndex(chit => chit.id === focused.chit);
        const nextId = former.slice(formerIndex + 1).find(chit => visibleChits[side].some(current => current.id === chit.id))?.id;
        const target = root.querySelector<HTMLElement>(`${group}[data-status-id="${focused.chit}"]`)
          ?? (nextId ? root.querySelector<HTMLElement>(`${group}[data-status-id="${nextId}"]`) : null)
          ?? root.querySelector<HTMLElement>(group) ?? root.querySelector<HTMLElement>('.four-combat-actions .primary, [data-direction="up"], #screen .primary');
        target?.focus({ preventScroll: true });
      } else if (focused && !(focused.action === 'useItem' && pendingFocus === 'useItem')) {
        const selector = focused.rating ? `[data-rating="${focused.rating}"]` : focused.direction ? `[data-direction="${focused.direction}"]` : `[data-action="${focused.action}"]`;
        const target = root.querySelector<HTMLButtonElement>(selector);
        if (target&&!target.matches(':disabled')) target.focus({ preventScroll: true });
        else if(focused.action==='equip') {
          const select = root.querySelector<HTMLSelectElement>('[data-equipment-slot="weapon"]');
          (select && !select.matches(':disabled') ? select : root.querySelector<HTMLElement>('[data-character-sheet] summary'))?.focus({ preventScroll: true });
        }
        else if(focused.action==='openChest'&&featurePending)root.querySelector<HTMLButtonElement>('[data-action="retrySave"]')?.focus();
        else if(focused.rating)root.querySelector<HTMLElement>('[data-character-sheet] summary')?.focus();
        else if(focused.action==='findMoreMonsters'||focused.action==='findInNextBiome'||focused.action==='findAndSpawnBoss')root.querySelector<HTMLButtonElement>('[data-direction="up"]')?.focus();
        else (root.querySelector<HTMLButtonElement>('.four-combat-actions .primary') ?? root.querySelector<HTMLButtonElement>('#screen button'))?.focus({ preventScroll: true });
      }
      if (newMapNotice) {
        const result = root.querySelector<HTMLElement>('.map-result');
        result?.focus({ preventScroll: true });
        result?.scrollIntoView({ block: 'nearest' });
      }
    },
  };
  return api;
}
