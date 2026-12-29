import { Progression } from '../game/progression';
import { Character } from '../game/character';
import { advancementControls } from './advancement';
import { uiArtIcon } from './ui-art';
import type { Checkpoint, BattleState } from '../game/types';
import { adventureCharacter, withElixir } from '../game/consumable-effects';
import { resourceName, classLabel, OFFENSIVE_ACTIONS } from '../game/combat-actions';
import { Equipment, type GearLoadout } from '../game/gear';
import { EquipmentComparison, equipmentSummary, initiativeText } from './equipment';
import { classActionValues } from './class-action';
import { ACTIVE_SKILLS } from '../game/skills';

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
  const heroStats = new Character(character);
  const stats = heroStats.stats;
  const offense = battle?.offense ?? new Equipment(equipment).offense;
  const pools = heroStats.combatStats(offense);
  const raised = ACTIVE_SKILLS.filter((key) => progression.investments.skills[key] > 0);
  const controls = advancementControls(checkpoint, canSpend);
  return `<details class="game-details" data-character-sheet ${open ? 'open' : ''}><summary>${uiArtIcon('character')}Character</summary><div class="detail-content">
    <h2><span aria-label="Character name"></span> · <span aria-label="Character class">${classLabel(character)}</span></h2>
    <p aria-label="Character progression">${new Progression(progression).summary}</p>
    <p aria-label="Character attributes">Prowess ${attributes.prowess} · Cunning ${attributes.cunning} · Resistance ${attributes.resistance}</p>
    <p aria-label="Derived stats">Health <strong>${stats.maxHp}</strong> · Initiative <strong>${initiativeText(pools)}</strong> · ${resourceName(character)} capacity <strong>${stats.resourceCapacity}</strong></p>

    <p aria-label="Combat pools">${OFFENSIVE_ACTIONS[offense].label} <strong>${pools.attack}d10</strong> · Defense <strong>${pools.defense}d10</strong></p>${classActionValues(character)}<button type="button" class="roster-wide" data-view-character aria-haspopup="dialog">View Character</button>
    ${raised.length ? `<p aria-label="Character skills">Raised · ${raised.map((key) => key[0].toUpperCase() + key.slice(1) + ' ' + skills[key]).join(' · ')}</p>` : ''}${controls}
    ${equipmentSummary(equipment, checkpoint.gold)}${equipmentDraft ? new EquipmentComparison(checkpoint, equipmentDraft).pickerHtml(canSpend) : ''}</div></details>`;
}
