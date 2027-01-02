import { Character } from '../game/character';
import { heroPortraitUrl } from './hero-art';
import { classLabel, OFFENSIVE_ACTIONS, resourceName } from '../game/combat-actions';
import { adventureCharacter } from '../game/consumable-effects';
import { Equipment, equippedCharacter } from '../game/gear';
import { isMaterialId, materialLabel } from '../game/materials';
import { Progression, xpForLevel } from '../game/progression';
import { projectAdventure, type RosterSlot, type Vault, type KitTier } from '../game/roster';
import { SKILL_DESCRIPTIONS, SKILL_GROUPS, UNUSED_SKILLS } from '../game/skills';
import { classActionDetails } from './class-action';
import { gearDetail, initiativeText, ownedGear } from './equipment';
import { consumableDetail, ownedConsumables } from './items';
import { actionArtIcon, itemArtIcon, materialArt, uiArtIcon } from './ui-art';

export const CHARACTER_SECTIONS = {
  overview: 'Overview',
  inventory: 'Inventory',
  equipment: 'Equipment',
  skills: 'Skills',
} as const;
export type CharacterSection = keyof typeof CHARACTER_SECTIONS;

const title = (value: string) => value[0].toUpperCase() + value.slice(1);
const rows = (values: ReadonlyArray<readonly [string, string | number]>) =>
  `<dl class="character-stat-list">${values
    .map(([label, value]) => `<div><dt>${label}</dt><dd>${value}</dd></div>`)
    .join('')}</dl>`;

function inventoryContent(shared: Vault, equippedKitTier?: KitTier): string {
  const consumables = ownedConsumables(shared.consumables).map(
    (id) => `<li>${consumableDetail(id)} <span>× ${shared.consumables[id]}</span></li>`,
  );
  const materials = Object.keys(shared.materials)
    .filter(isMaterialId)
    .sort((a, b) => a.localeCompare(b, undefined, { numeric: true }))
    .map((id) => `<li>${materialArt(id)}${shared.materials[id]} × ${materialLabel(id)}</li>`);
  const kits = [...shared.ownedKitTiers]
    .sort((a, b) => a - b)
    .map(
      (tier) =>
        `<li>${uiArtIcon('exploration-kit')}Kit (Tier ${tier})${tier === equippedKitTier ? ' · Equipped' : ''}</li>`,
    );
  return `<section class="character-card"><h2>Items</h2>${
    consumables.length ? `<ul class="character-items">${consumables.join('')}</ul>` : '<p>No consumables.</p>'
  }</section>
    <section class="character-card" aria-label="Materials"><h2>Materials</h2>${
      materials.length
        ? `<ul class="character-items">${materials.join('')}</ul>`
        : '<p>No materials gathered.</p>'
    }</section>
    <section class="character-card"><h2>Exploration kits</h2><ul class="character-items">${kits.join('')}</ul></section>`;
}

function equippedContent({ weapon, armor }: RosterSlot['shared']['equipment']): string {
  return `<div class="character-equipped">
    <p><span>Weapon</span><strong aria-label="Equipped weapon">${weapon ? gearDetail(weapon) : 'None'}</strong></p>
    <p><span>Armor</span><strong aria-label="Equipped armor">${armor ? gearDetail(armor) : 'None'}</strong></p>
  </div>`;
}

function spareGear({ inventory }: Vault, heading: string): string {
  const gear = ownedGear(inventory).map(
    ({ id }) => `<li>${gearDetail(id)} <span>× ${inventory[id]}</span></li>`,
  );
  return `<section class="character-card"><h2>${heading}</h2>${
    gear.length ? `<ul class="character-items">${gear.join('')}</ul>` : '<p>No spare gear.</p>'
  }</section>`;
}

export function vaultPanel(vault: Vault): string {
  return `<details class="roster-vault"><summary data-focus="vault">Vault <span>${itemArtIcon('gold')}${vault.gold} Gold</span></summary>
    <p>Shared by your characters on this device. Equipped gear stays with its wearer. Test copies use private supplies.</p>
    <div class="character-panel">${spareGear(vault, 'Spare gear')}${inventoryContent(vault)}</div>
  </details>`;
}

function equipmentContent(slot: RosterSlot): string {
  return `<section class="character-card"><h2>Equipped</h2>${equippedContent(slot.shared.equipment)}</section>
    ${spareGear(slot.shared, slot.playtest ? 'Private gear' : 'Vault gear')}`;
}

function skillsContent(slot: RosterSlot, character: ReturnType<typeof equippedCharacter>): string {
  if (slot.needsSkillRespec)
    return '<section class="character-card"><h2>Skills</h2><p>Choose your new Skills to continue.</p></section>';
  return Object.entries(SKILL_GROUPS)
    .map(
      ([group, keys]) => `<section class="character-card">
    <h2>${group}</h2><dl class="character-skill-list">${keys
      .map(
        (key) =>
          `<div><dt><strong>${title(key)}</strong><span>${SKILL_DESCRIPTIONS[key]}</span></dt><dd>${character.skills[key]}</dd></div>`,
      )
      .join('')}
      ${UNUSED_SKILLS[group as keyof typeof SKILL_GROUPS]
        .map(
          (label) =>
            `<div><dt><strong>${label}</strong><span>Unused</span></dt><dd aria-label="Unavailable">—</dd></div>`,
        )
        .join('')}
    </dl></section>`,
    )
    .join('');
}

export function characterManagement(slot: RosterSlot, section: CharacterSection, footer: string): string {
  const checkpoint = projectAdventure(slot);
  const character = checkpoint ? adventureCharacter(checkpoint) : equippedCharacter(slot.shared);
  const { equipment, gold, progression } = slot.shared;
  const heroStats = new Character(character);
  const stats = heroStats.stats;
  const offense = new Equipment(equipment).offense;
  const pools = heroStats.combatStats(offense);
  const hp = checkpoint?.hp ?? stats.maxHp;
  const resources = checkpoint?.currentResources;
  const levelXp =
    xpForLevel(progression.level + 1, progression.curve) - xpForLevel(progression.level, progression.curve);
  const overview = `<section class="character-card">
      <h2>Attributes</h2>${rows(Object.entries(character.attributes).map(([label, value]) => [title(label), value] as const))}
      <h2>Combat stats</h2>
      <p class="character-vital">${uiArtIcon('health')}Health <strong>${hp} / ${stats.maxHp}</strong>
        <progress aria-label="Health" value="${hp}" max="${stats.maxHp}"></progress></p>
      <p class="character-vital">${uiArtIcon('resources')}${resourceName(character)}${resources === undefined ? ' capacity' : ''}
        ${
          resources === undefined
            ? `<strong>${stats.resourceCapacity}</strong>`
            : `<strong aria-label="${resourceName(character)}">${resources} / ${stats.resourceCapacity}<span class="sr-only"> ${resourceName(character)}</span></strong>
          <progress class="character-resource-meter" aria-hidden="true" value="${resources}" max="${stats.resourceCapacity}"></progress>`
        }</p>
      ${
        slot.needsSkillRespec
          ? ''
          : rows([
              ['Initiative', initiativeText(pools)],
              [actionArtIcon(offense) + OFFENSIVE_ACTIONS[offense].label, `${pools.attack}d10`],
              ['Defense', `${pools.defense}d10`],
            ])
      }
    </section>
    <section class="character-card"><h2>Equipped</h2>${equippedContent(equipment)}
      ${slot.needsSkillRespec ? '<p>Choose your new Skills to continue.</p>' : `<h2>Class actions</h2>${classActionDetails(character)}`}
    </section>`;
  const content =
    section === 'overview'
      ? overview
      : section === 'inventory'
        ? inventoryContent(slot.shared, slot.shared.equippedKitTier)
        : section === 'equipment'
          ? equipmentContent(slot)
          : skillsContent(slot, character);
  return `<div class="character-management" data-character-section="${section}">
    <p class="character-page-title">${slot.playtest ? 'Test copy · Private supplies' : section === 'inventory' ? 'Shared Vault' : 'Character'}</p>
    <div class="character-tabs" role="tablist" aria-label="Character views">${Object.entries(
      CHARACTER_SECTIONS,
    )
      .map(
        ([id, label]) =>
          `<button type="button" role="tab" id="character-tab-${id}" aria-controls="character-panel" aria-selected="${id === section}" tabindex="${id === section ? 0 : -1}" data-roster="character-section" data-focus="character-tab-${id}" data-section="${id}">${label}</button>`,
      )
      .join('')}</div>
    <section class="character-card character-profile" aria-label="Character profile">
      <img class="character-portrait" src="${heroPortraitUrl(character)}" width="128" height="128" alt="">
      <h1 tabindex="-1" data-name></h1>
      <p aria-label="Character class">${classLabel(character)}</p>
      <p class="description" aria-label="Character progression">${new Progression(progression).summary}</p>
      <progress aria-label="Experience toward the next level" value="${progression.xp}" max="${levelXp}"></progress>
      <p class="character-gold" aria-label="Gold balance">${itemArtIcon('gold')}Gold <strong>${gold}</strong></p>
    </section>
    <div id="character-panel" class="character-panel" role="tabpanel" aria-labelledby="character-tab-${section}">${content}</div>
    ${footer}
  </div>`;
}

export function navigateCharacterTabs(event: KeyboardEvent) {
  if (
    !['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key) ||
    !(event.target instanceof HTMLButtonElement) ||
    event.target.getAttribute('role') !== 'tab'
  )
    return;
  const tabs = Array.from(
    event.target.closest('[role=tablist]')!.querySelectorAll<HTMLButtonElement>('[role="tab"]'),
  );
  const current = tabs.indexOf(event.target);
  const next =
    event.key === 'Home'
      ? 0
      : event.key === 'End'
        ? tabs.length - 1
        : (current + (event.key === 'ArrowRight' ? 1 : -1) + tabs.length) % tabs.length;
  event.preventDefault();
  tabs[next]?.click();
}
