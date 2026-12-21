import { unusedSkillSummary } from './unused-skills';
import { advancementControls } from './advancement';
import { uiArtIcon } from './ui-art';
import type { Checkpoint, BattleState } from '../game/types';
import { adventureCharacter, withElixir } from '../game/consumable-effects';
import { deriveStats } from '../game/character';
import { CLASS_DEFINITIONS, OFFENSIVE_ACTIONS, getCappedCombatStats } from '../game/combat-actions';
import { attackForLoadout, type GearLoadout } from '../game/gear';
import { equipmentPicker, equipmentSummary, initiativeText } from './equipment';
import { classActionDetails } from './class-action';
import { SKILL_KEYS, SKILL_DESCRIPTIONS } from '../game/skills';
import { progressionSummary } from '../game/progression';

interface SheetOptions {
  canSpend: boolean;
  open: boolean;
  equipmentDraft: GearLoadout | null;
  battle?: BattleState;
}

export function characterDetails(
  checkpoint: Checkpoint,
  { canSpend, open, equipmentDraft, battle }: SheetOptions,
): string {
  const { progression, equipment } = checkpoint;
  const character = battle
    ? withElixir(battle.baseCharacter, battle.items.activeElixir)
    : adventureCharacter(checkpoint);
  const { attributes, skills } = character;
  const stats = deriveStats(character);
  const offense = battle?.offense ?? attackForLoadout(equipment);
  const pools = getCappedCombatStats(character, offense, stats.initiative);
  const controls = advancementControls(checkpoint, canSpend);
  return `<details class="game-details" data-character-sheet ${open ? 'open' : ''}><summary>${uiArtIcon('character')}Character</summary><div class="detail-content">
    <h2 aria-label="Character name"></h2>
    <p aria-label="Character progression">${progressionSummary(progression)}</p>
    <p aria-label="Character attributes">Prowess ${attributes.prowess} · Cunning ${attributes.cunning} · Resistance ${attributes.resistance}</p>
    <p aria-label="Character skills">${SKILL_KEYS.map((key) => `${key[0].toUpperCase() + key.slice(1)} ${skills[key]}${SKILL_DESCRIPTIONS[key] === 'No gameplay check yet' ? ' (unused)' : ''}`).join(' · ')}</p>
    ${unusedSkillSummary()}<p aria-label="Derived stats">Health <strong>${stats.maxHp}</strong> · Initiative <strong>${initiativeText(pools)}</strong> · Resource capacity <strong>${stats.resourceCapacity}</strong></p>
    <p aria-label="Character class">${CLASS_DEFINITIONS[character.classId].label}</p>
    <p aria-label="Combat pools">${OFFENSIVE_ACTIONS[offense].label} <strong>${pools.attack}d10</strong> · Defense <strong>${pools.defense}d10</strong></p>${classActionDetails(character)}${controls}
    ${equipmentSummary(equipment, checkpoint.gold)}${equipmentDraft ? equipmentPicker(checkpoint, equipmentDraft, canSpend) : ''}</div></details>`;
}
