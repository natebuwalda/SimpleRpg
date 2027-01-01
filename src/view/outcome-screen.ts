import { PETRIFIED } from '../game/boss-combat';
import { resourceName } from '../game/combat-actions';
import { consumableLabel, consumableDetail } from './items';
import { debtCollected } from '../game/cultist';
import { uiArtIcon } from './ui-art';
import { restartNote } from './save-recovery';
import type { ExpeditionMapDisplay } from '../presentation/game-view-model';
import { GameStateKind, type GameState } from '../game/types';
import { gearDetail, gearLabel } from './equipment';
import { turnResult } from './turn-details';

type Outcome = Extract<GameState, { kind: 'victory' | 'defeat' }>;

export function rewardText(
  state: Extract<GameState, { kind: 'victory' }>,
  format: 'plain' | 'detailed',
): string {
  const loot = state.award?.loot;
  const highlight = format === 'detailed';
  const formatGear = highlight ? gearDetail : gearLabel;
  const amount = (kind: 'gold' | 'xp', label: string) =>
    highlight ? `<strong class="reward-${kind}">${uiArtIcon(kind)}${label}</strong>` : label;
  const xp = amount('xp', `+${state.xpAwarded} XP`);
  const gold = loot ? ` ${amount('gold', `+${loot.gold} gold`)}.` : '';
  const mug = loot?.mugGold ? ' ' + amount('gold', 'Mug +' + loot.mugGold + ' gold') + '.' : '';
  const item = loot?.mugItem
    ? ' Stole ' + (highlight ? consumableDetail : consumableLabel)(loot.mugItem) + '.'
    : '';
  const gear = loot?.gear ? ` Found ${formatGear(loot.gear)}${highlight ? '' : '.'}` : '';
  const level = state.levelGained
    ? `${highlight && gear ? '<br>' : ' '}Level ${state.checkpoint.progression.level} reached.`
    : '';
  return `${xp}.${gold}${mug}${item}${gear}${level}`;
}

interface OutcomeOptions {
  enemyName: string;
  remainingText: string;
  maxHp: number;
  checkpointResources: string;
  canChange: boolean;
  unsavedProgress: boolean;
  heroPortrait: string;
  expedition?: ExpeditionMapDisplay;
  saveStatus: string;
  restartPending: boolean;
}

function victoryMessage(state: Outcome, enemyName: string) {
  return state.lastTurn?.some((e) => e.kind === 'insideVictory')
    ? 'You slew the Ogre Hulk from within. You are going to need a bath.'
    : enemyName + ' defeated.';
}
function outcomeTitle(state: Outcome, mutual = false) {
  if (state.kind === 'victory') return 'Victory!';
  if (mutual) return 'Death by Victory';
  return state.lastTurn?.some((e) => e.kind === 'bossGaze' && e.stacks === PETRIFIED)
    ? 'Turned to stone'
    : 'Defeated';
}
export function outcomeScreen(state: Outcome, options: OutcomeOptions): string {
  const {
    enemyName,
    remainingText,
    maxHp,
    checkpointResources,
    canChange,
    unsavedProgress,
    heroPortrait,
    expedition,
    saveStatus,
  } = options;
  const won = state.kind === GameStateKind.Victory;
  const mutual = state.lastTurn?.some((e) => e.kind === 'rageEnd' && e.deathByVictory);
  const collected = !won && debtCollected(state.lastTurn);
  const outcomeStatus =
    () => `<div class="hero-region outcome-status"><img class="battle-hero-portrait" src="${heroPortrait}" width="128" height="128" alt=""><div class="outcome-heading"><h1 tabindex="-1">${outcomeTitle(state, mutual)}</h1>
    ${mutual ? '<p class="description">The battlefield falls silent.<br>Your enemies lie defeated.<br>Your rage subsides.<br><br>Unfortunately, you were also dead.</p>' : collected ? '<p class="description"><strong>Your debts have been collected.</strong> The demon accepted payment in full.</p>' : won || state.enemyBossId || state.enemySpecies ? `<p class="description">${won ? `${victoryMessage(state, enemyName)}<br> ${remainingText}` : `Defeated by ${enemyName}.`}</p>` : ''}
    </div><div class="outcome-vitals"><strong data-hero-name></strong><p aria-label="Hero health">${uiArtIcon('health')}${won ? state.checkpoint.hp : 0} / ${maxHp} Health</p>${won ? checkpointResources : ''}</div></div>
    <div class="result-region" role="region" aria-label="Current turn" ${state.lastTurn?.length ? 'tabindex="0"' : 'hidden'}><h2 class="current-turn-title">Current turn</h2>${state.lastTurn ? turnResult(state.lastTurn, enemyName, resourceName(state.checkpoint.character)) : ''}</div>`;
  return `${outcomeStatus()}
    <div class="context-region outcome-actions">${
      won
        ? `<section class="outcome-rewards"><h2>Rewards</h2><p class="description" aria-label="Battle rewards">${rewardText(state, 'detailed')}</p></section>`
        : `<p class="defeat-next">${expedition ? 'See the rewards you kept in the Expedition Summary.' : restartNote}</p>`
    }
    ${!won && options.restartPending ? `<p class="restart-pending" role="status">${saveStatus}</p>` : ''}
    <div class="actions"><button class="primary" data-action="${won || expedition ? 'acknowledgeVictory' : 'restart'}" ${(!won || expedition) && !canChange ? 'disabled' : ''}>${expedition?.afterBattle ?? (won ? 'Return to map' : 'Restart adventure')}</button></div>
    ${won && (!expedition || !expedition.afterBattle) ? `<p class="outcome-return">Return to ${state.checkpoint.position.x}, ${state.checkpoint.position.y}.</p>` : ''}
    ${!won && !unsavedProgress ? '<button type="button" class="outcome-roster" data-action="returnToRoster">Return to characters</button>' : ''}</div>
    <div class="detail-region"></div>`;
}
