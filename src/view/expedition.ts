import { encounterCardArt, materialArt, routeCardArt, uiArtIcon } from './ui-art';
import { maximumExpeditionFortitude } from '../game/expedition';
import { EXPEDITION_DIFFICULTIES, EXPEDITION_ROUTES, isExpeditionDifficulty, type ExpeditionDifficulty } from '../game/expedition-routes';
import type { ExpeditionProgress } from '../game/expedition-save';
import { materialLabel, type MaterialId } from '../game/materials';
import { equippedCharacter } from '../game/gear';
import { progressionSummary } from '../game/progression';
import type { KitTier, RosterSlot } from '../game/roster';
import type { ExpeditionUiAction } from '../game/types';
import { unusedSkillSummary } from './unused-skills';
import { advancementControls } from './advancement';
import { gearDetail } from './equipment';

export type ExpeditionPanel = {
  slot: RosterSlot;
  previewDifficulty: ExpeditionDifficulty;
  screen: 'overview' | 'preview' | 'route' | 'summary';
  saveStatus: string;
  canChange: boolean;
  retry: boolean;
};

export type ExpeditionMapDisplay = { node: string; routeName: string; fortitude: number; maximumFortitude: number; afterBattle?: string };

const statuses = {
  hidden: 'Ahead', scouting: 'Scouting', bypassable: 'Optional', bypassed: 'Bypassed',
  required: 'Required', cleared: 'Cleared',
};
const endings = {
  cleared: 'Expedition cleared', bypassed: 'Final encounter bypassed',
  defeated: 'Defeated in the encounter', retreated: 'Retreated from the trail',
};

const button = (command: ExpeditionUiAction['command'], label: string, disabled: boolean, primary = false, value?: number | ExpeditionDifficulty) =>
  `<button type="button" data-expedition="${command}" data-value="${value ?? ''}" ${primary ? 'class="primary"' : ''} ${disabled ? 'disabled' : ''}>${label}</button>`;

function kits(slot: RosterSlot, canChange: boolean) {
  const hero = equippedCharacter(slot.shared);
  const { equippedKitTier, ownedKitTiers } = slot.shared;
  return `<details class="game-details" data-expedition-detail="kits"><summary>${uiArtIcon('exploration-kit')}Exploration kits</summary>
    <div class="detail-content"><ul class="expedition-list">${[...ownedKitTiers].sort().map(tier =>
    `<li><strong>Kit (Tier ${tier})</strong><span>${maximumExpeditionFortitude(hero, tier)} maximum Fortitude</span>
      ${tier === equippedKitTier ? '<span>Equipped</span>' : button('kit', `Equip Kit (Tier ${tier})`, !canChange, false, tier)}</li>`).join('')}</ul></div></details>`;
}

function rewardLabel({ kitTier, materialReward }: { kitTier: KitTier | null; materialReward: MaterialId | null }) {
  return kitTier ? `Kit (Tier ${kitTier})` : materialReward ? materialLabel(materialReward) : null;
}

function routeMarkup(save: ExpeditionProgress, slot: RosterSlot, canChange: boolean) {
  const { route, vitals } = save.run;
  const current = route.nodes[route.cursor];
  const final = route.cursor === route.finale;
  const laterStops = route.nodes.slice(route.finale + 1);
  const lastStop = laterStops.at(-1);
  const earlyFinaleNotice = final && lastStop
    ? `Clearing ${current.name} ends the expedition. ${laterStops.length === 1
      ? `${lastStop.name} is closed.` : `Later stops, including ${lastStop.name}, are closed.`}`
    : null;
  const roll = save.lastScouting?.nodeId === current.id ? save.lastScouting : null;
  const warning = route.bypassWarning;
  const canEnter = current.status === 'required' || current.status === 'bypassable';
  const reward = rewardLabel(current);
  return `<div class="expedition-stage">
    <section class="expedition-panel" aria-label="Route"><h2>Route</h2><ol class="expedition-list">${route.nodes.map((node, index) => {
      const nodeReward = rewardLabel(node);
      const revisit = node.status === 'bypassed' && route.fortitude > 0;
      return `<li ${index === route.cursor ? 'aria-current="step"' : ''}>
        <div class="expedition-site">${encounterCardArt(node.id)}<div class="expedition-site-copy"><strong>${node.name}</strong>
          <span>${index > route.finale ? 'Closed' : statuses[node.status]} · Effective Wave ${node.effectiveWave}</span></div></div>
        ${node.status !== 'hidden' && node.status !== 'scouting' ? `<details data-expedition-detail="${node.id}">
          <summary>Inspect ${node.name}</summary><p>${nodeReward ? `Map clear reward: ${nodeReward}.` : node.id === 'briar-crossing' ? 'Map clear rewards: material and quest lead placeholders.' : 'Earn ordinary rewards for each monster defeated.'}</p>
          ${revisit ? button('enter', `Enter ${node.name}`, !canChange || warning, false, index) : ''}</details>` : ''}</li>`;
    }).join('')}</ol></section>
    <section class="expedition-panel" aria-labelledby="expedition-current">
      <p class="eyebrow">${final ? 'FINAL ENCOUNTER' : 'CURRENT ENCOUNTER'}</p><h2 id="expedition-current">${current.name}</h2>
      <p>${statuses[current.status]} · Encounter Health ${current.health} / ${current.maximumHealth}</p>
      ${encounterCardArt(current.id)}
      <p>${uiArtIcon('health')}Health ${vitals.hp} · ${uiArtIcon('resources')}Resources ${vitals.currentResources}</p>
      ${roll ? `<div class="expedition-rolls" aria-label="Latest scouting rolls">
        <p>Encounter pressure: ${roll.pressure.attack.successes} vs ${roll.pressure.defense.successes}. ${roll.pressure.damage} Fortitude damage.</p>
        <p>Scouting: ${roll.scouting.attack.successes} vs ${roll.scouting.defense.successes}. ${roll.scouting.damage} encounter damage.</p></div>` : ''}
      ${current.status === 'required' || earlyFinaleNotice ? `<div role="status">
        ${current.status === 'required' ? `<p>You’re out of Fortitude. Clear ${current.name} or retreat.</p>` : ''}
        ${earlyFinaleNotice ? `<p>${earlyFinaleNotice}</p>` : ''}</div>` : ''}
      ${canEnter && reward ? `<p>Map clear reward: <strong>${reward}</strong>.</p>` : ''}
      ${warning ? `<p role="alert">Bypassing the final encounter ends the expedition and closes earlier encounters. You keep the rewards you earned.</p>
        <div class="actions">${button('cancelBypass', 'Keep exploring', !canChange)}${button('confirmBypass', 'End expedition', !canChange, true)}</div>`
      : `<div class="actions">
        ${current.status === 'scouting' ? button('scout', roll ? 'Scout again' : 'Scout', !canChange, true) : ''}
        ${current.status === 'bypassable' ? button('bypass', 'Bypass', !canChange) : ''}
        ${canEnter ? button('enter', 'Enter encounter', !canChange, true, route.cursor) : ''}
        ${!final && (current.status === 'bypassed' || current.status === 'cleared') ? button('advance', 'Continue', !canChange, true) : ''}
      </div>`}
      ${button('retreat', 'Retreat', !canChange)}
    </section>
    <aside class="expedition-panel" aria-label="Expedition supplies">${kits(slot, canChange && !warning)}
      <details class="game-details" data-expedition-detail="character"><summary>${uiArtIcon('character')}Character</summary>
        <div class="detail-content"><p aria-label="Character progression">${progressionSummary(slot.shared.progression)}</p>
        ${advancementControls(slot.shared, canChange && !warning)}${unusedSkillSummary()}</div></details></aside></div>`;
}

function summaryMarkup(save: ExpeditionProgress) {
  const ending = save.run.route.endReason;
  const rewards = save.rewards.flatMap(reward => {
    if (reward.kind === 'clear') {
      if (reward.kitTier) return [`<li>${uiArtIcon('exploration-kit')}Kit (Tier ${reward.kitTier})</li>`];
      const items = reward.materialReward ? [`<li>${materialArt(reward.materialReward)}1 × ${materialLabel(reward.materialReward)}</li>`] : [];
      if (reward.nodeId === 'briar-crossing') items.push(reward.materialReward
        ? '<li>Quest lead (placeholder)</li>' : '<li>Material and quest lead (placeholders)</li>');
      return items;
    }
    return reward.award.loot.gear ? [`<li>${gearDetail(reward.award.loot.gear)}</li>`] : [];
  });
  let xp = 0, gold = 0;
  for (const reward of save.rewards) {
    if (reward.kind !== 'monster') continue;
    xp += reward.xp;
    gold += reward.award.loot.gold;
  }
  return `<p>${ending ? endings[ending] : ''}</p><section class="expedition-panel" aria-label="Earned rewards">
    <h2>Earned rewards</h2><p><strong class="reward-xp">${uiArtIcon('xp')}${xp} XP</strong> · <strong class="reward-gold">${uiArtIcon('gold')}${gold} gold</strong></p>
    ${rewards.length ? `<ul>${rewards.join('')}</ul>` : ''}</section>
    <div class="actions">${button('overview', 'Back to Overview', false, true)}</div>`;
}

export function expeditionButton(button: HTMLButtonElement): ExpeditionUiAction | null {
  const command = button.dataset.expedition as ExpeditionUiAction['command'] | undefined;
  if (!command) return null;
  const difficulty = button.dataset.value;
  if (command === 'preview') return isExpeditionDifficulty(difficulty) ? { type: 'expedition', command, difficulty } : null;
  const value = Number(button.dataset.value);
  if (command === 'kit') return { type: 'expedition', command, tier: value as KitTier };
  if (command === 'enter') return { type: 'expedition', command, node: value };
  return { type: 'expedition', command };
}

export function renderExpeditionPanel(root: HTMLElement, { slot, screen, previewDifficulty, canChange, retry }: ExpeditionPanel) {
  const save = slot.expedition;
  const route = save?.kind === 'run' ? save.run.route : null;
  const activeRoute = screen === 'route' || screen === 'summary' ? route : null;
  const tier = activeRoute?.equippedKitTier ?? slot.shared.equippedKitTier;
  const preview = slot.expeditionOffers[previewDifficulty];
  const maximum = activeRoute?.maximumFortitude ?? maximumExpeditionFortitude(equippedCharacter(slot.shared), tier);
  const headings = { overview: 'Exploration Overview', preview: 'Trail Preview', route: route ? EXPEDITION_ROUTES[route.offer.difficulty].name : 'Expedition', summary: 'Expedition Summary' };
  const oldPage = root.querySelector<HTMLElement>('[data-expedition-screen]')?.dataset.expeditionScreen;
  const open = oldPage === screen
    ? Array.from(root.querySelectorAll<HTMLDetailsElement>('details[open]'), detail => detail.dataset.expeditionDetail) : [];
  const active = document.activeElement;
  const key = (control: HTMLElement) => [control.dataset.expedition, control.dataset.value, control.dataset.action,
    control.dataset.rating, control.closest('details')?.dataset.expeditionDetail].join(':');
  const focused = active instanceof HTMLElement && root.contains(active) && active.matches('button, summary') ? key(active) : null;
  let content = '';
  if (screen === 'overview') {
    content = `<div class="expedition-difficulties">${EXPEDITION_DIFFICULTIES.map(difficulty => {
      const route = EXPEDITION_ROUTES[difficulty];
      return `<section class="expedition-panel expedition-route-card">${routeCardArt(difficulty)}<div class="expedition-route-copy">
        <h2>${route.name}</h2><p>${route.label} · ${route.biomeLabel} · Up to ${route.nodes.length} encounters</p>
        <p>${uiArtIcon('exploration-kit')}Kit (Tier ${route.kitTier})</p></div>
        ${button('preview', `Preview ${route.name}`, !canChange, true, difficulty)}</section>`;
    }).join('')}</div>${kits(slot, canChange)}`;
  } else if (screen === 'preview' && preview) {
    const { nodes, discovery, difficulty } = preview.offer;
    const route = EXPEDITION_ROUTES[difficulty];
    content = `<section class="expedition-panel"><h2>${route.name}</h2><p>${route.label} · ${route.biomeLabel} · ${nodes.length} encounters</p>
      <p>Navigation: ${discovery.successes} successes. <strong aria-label="Final Effective Wave">Final Effective Wave ${nodes.at(-1)!.effectiveWave}</strong></p>
      <ol class="expedition-list expedition-preview-sites">${nodes.map(node => `<li class="expedition-site">${encounterCardArt(node.id)}
        <div class="expedition-site-copy"><strong>${node.name}</strong><span>Effective Wave ${node.effectiveWave}</span>
        ${rewardLabel(node) ? `<span>${node.name} map clear reward: <strong>${rewardLabel(node)}</strong>.</span>` : ''}</div></li>`).join('')}</ol>
      ${kits(slot, canChange)}<div class="actions">${button('overview', 'Back to Overview', !canChange)}${button('start', 'Start expedition', !canChange, true)}</div></section>`;
  } else if (screen === 'route' && save?.kind === 'run') content = routeMarkup(save, slot, canChange);
  else if (screen === 'summary' && save?.kind === 'run') content = summaryMarkup(save);
  root.innerHTML = `<div class="expedition-screen" data-expedition-screen="${screen}"><h1 tabindex="-1">${headings[screen]}</h1>
    <p class="expedition-status"><strong data-expedition-leader></strong><span>${uiArtIcon('exploration-kit')}Kit (Tier ${tier})</span>
      <span aria-label="Fortitude">${uiArtIcon('fortitude')}${activeRoute?.fortitude ?? maximum} / ${maximum} Fortitude</span></p>${content}
    ${retry ? '<button type="button" class="primary" data-action="retrySave">Retry save</button>' : ''}
    <button type="button" class="return-roster" data-action="returnToRoster">Return to characters</button></div>`;
  root.querySelector('[data-expedition-leader]')!.textContent = slot.shared.character.name;
  root.querySelectorAll<HTMLDetailsElement>('details').forEach(detail => { detail.open = open.includes(detail.dataset.expeditionDetail); });
  const controls = Array.from(root.querySelectorAll<HTMLElement>('button:not(:disabled), summary'));
  if (oldPage !== screen) root.querySelector<HTMLElement>('h1')?.focus();
  else if (focused) {
    const match = controls.find(control => key(control) === focused && !(control.matches('button') && control.closest('details:not([open])')));
    const warning = root.querySelector<HTMLElement>('[data-expedition="cancelBypass"]:not(:disabled)');
    const target = root.querySelector<HTMLElement>('[data-action="retrySave"]') ?? match ?? warning
      ?? root.querySelector<HTMLElement>('.primary:not(:disabled), [aria-current="step"] summary, h1');
    target?.focus({ preventScroll: !!match });
  }
}
