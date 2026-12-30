import { mapWizard } from '../game/wizard';
import { reservedPoints } from '../game/preparation';
import type { Checkpoint } from '../game/types';
import { classLabel, resourceName } from '../game/combat-actions';
import type { ExpeditionMapDisplay } from '../presentation/game-view-model';
import { skillPointIndicator } from './advancement';
import { battleMeter } from './class-action';
import { uiArtIcon } from './ui-art';

export function mapHeader(
  checkpoint: Checkpoint,
  maxHp: number,
  capacity: number,
  canChange: boolean,
  effects: string,
  expedition?: ExpeditionMapDisplay,
) {
  const { character, progression, hp, position, currentResources, warriorCharge } = checkpoint;
  const wizard = character.classId === 'wizard' ? mapWizard(checkpoint).action : undefined;
  const reserved = wizard ? reservedPoints(wizard.slots) : 0;
  const living = wizard?.host?.groups.reduce((n, g) => n + g.units.filter((u) => u.hp).length, 0);
  const resource = resourceName(character);
  // Adventure Warriors bank Stamina through potions. Exploration can carry both balances.
  const balance = wizard
    ? wizard.currentResources
    : character.classId === 'warrior'
      ? Math.min(capacity, (currentResources ?? 0) + warriorCharge)
      : (currentResources ?? capacity);
  return `<div class="hero-region map-hero">
${expedition ? `<div class="map-route"><span>${expedition.routeName}</span><h1>${expedition.node}</h1><strong aria-label="Fortitude">${uiArtIcon('fortitude')}${expedition.fortitude} / ${expedition.maximumFortitude} Fortitude</strong></div>` : ''}
<div class="map-summary">
<div class="map-heading"><div class="map-identity"><strong data-hero-name role="heading" aria-level="${expedition ? 2 : 1}"></strong><span>${classLabel(character)} · Level ${progression.level}</span></div>${canChange ? skillPointIndicator(progression, true) : ''}</div>
<div class="map-position">${character.specialization === 'spellsword' ? '<strong>Momentum ×' + (checkpoint.bankedMomentum ?? '0') + '</strong> · ' : ''}${reserved ? '<strong>' + (living === undefined ? '' : 'Undead ×' + living + ' · ') + reserved + ' Mana held</strong> · ' : ''}Position <strong aria-label="Position">${position.x}, ${position.y}</strong></div>
<div class="map-vital">${uiArtIcon('health')}<strong aria-label="Hero health">${hp} / ${maxHp} Health</strong>${battleMeter(hp, maxHp, 'health')}</div>
<div class="map-vital">${uiArtIcon('resources')}<strong aria-label="${resource}">${balance} / ${capacity} ${resource}</strong>${battleMeter(balance, capacity, 'resources')}</div>
</div>${effects}</div>`;
}

export function mapMagic({ character }: Checkpoint, canChange: boolean) {
  if (character.classId !== 'wizard') return '';
  const button = (action: string, name: string) =>
    '<button type="button" data-map-magic data-action="' +
    action +
    '" aria-haspopup="dialog" ' +
    (canChange ? '' : 'disabled data-unavailable') +
    '>' +
    name +
    '</button>';
  return (
    '<div class="map-magic">' +
    button('mapStudy', 'Study') +
    (character.specialization === 'necromancer' ? button('mapRaise', 'Raise Dead') : '') +
    '</div>'
  );
}
