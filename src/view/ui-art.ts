import type { CombatCommand } from '../game/combat-actions';
import type { ExpeditionDifficulty, ExpeditionSite } from '../game/expedition-routes';
import type { MaterialFamily, MaterialId } from '../game/materials';

type UiArtIcon =
  | 'character'
  | 'exploration-kit'
  | 'fortitude'
  | 'gold'
  | 'health'
  | 'items'
  | 'map-details'
  | 'resources'
  | 'xp'
  | `material-${MaterialFamily}`;

export const uiArtPath = (path: string) => `${import.meta.env.BASE_URL}sprites/ui/${path}`;

export function uiArtIcon(icon: UiArtIcon) {
  return `<img class="ui-art-icon" src="${uiArtPath(`icons/${icon}.png`)}" width="16" height="16" alt="">`;
}

type ItemArtKind = 'weapon' | 'armor' | 'health-potion' | 'resource-potion' | 'elixir' | 'gold';

export function itemArtIcon(kind: ItemArtKind) {
  return `<img class="ui-art-icon item-art-icon" src="${uiArtPath(`items/${kind}.png`)}" width="20" height="20" alt="">`;
}

type ActionArt = CombatCommand | 'shield' | 'stealth' | 'releaseShield';

const actionIcons: Partial<Record<ActionArt, string>> = {
  flame: 'harm',
  siphon: 'heal',
  prowl: 'stealth',
  wolfForm: 'exploit',
  humanForm: 'prepare',
  bite: 'melee',
  savageBite: 'harm',
  pounce: 'bind',
  shadowstep: 'stealth',
  envenom: 'harm',
  assassinate: 'execute',
  takeCover: 'stealth',
  pinningShot: 'bind',
  piercingShot: 'ranged',
  mug: 'exploit',
  consecrate: 'smite',
  judgment: 'smite',
  desecrate: 'harm',
  domination: 'heal',
  absolution: 'heal',
  bloodOffering: 'harm',
  hunger: 'harm',
  ruin: 'harm',
  torment: 'harm',
  corruption: 'harm',
  dread: 'harm',
  prayer: 'heal',
  restoration: 'heal',
  divineLight: 'smite',
  divineWrath: 'smite',
  deliverance: 'shield',
  divineIntervention: 'shield',
  meditation: 'study',
  balance: 'study',
  explosion: 'nuke',
  raiseDead: 'nuke',
  empower: 'study',
  sacrifice: 'harm',
  discharge: 'nuke',
  rage: 'harm',
  frenzy: 'melee',
  recklessBlow: 'melee',
  bloodFeast: 'heal',
  rampage: 'execute',
  acceptPain: 'harm',
  bloodlust: 'harm',
  rally: 'heal',
  interpose: 'shield',
  reprisal: 'melee',
  standFirm: 'heal',
  secondWind: 'heal',
  openingPrepare: 'opening-prepare',
  releaseShield: 'release-shield',
};
export function actionArtIcon(action: ActionArt) {
  const file = actionIcons[action] ?? action;
  return `<img class="ui-art-icon action-art-icon" src="${import.meta.env.BASE_URL}sprites/actions/${file}.png" width="24" height="24" alt="">`;
}

export function materialArt(id: MaterialId) {
  const [family] = id.split(':') as [MaterialFamily, string];
  return uiArtIcon(`material-${family}`);
}

type CardImage = readonly [path: string, position: string];

const modes = {
  adventure: ['modes/adventure', '50% 47%'],
  exploration: ['modes/exploration', '52% 51%'],
} as const satisfies Record<string, CardImage>;

const routes = {
  easy: ['routes/fernwood-trail', '53% 50%'],
  medium: ['routes/reedwater-reach', '50% 55%'],
  hard: ['routes/redstone-pass', '50% 50%'],
} as const satisfies Record<ExpeditionDifficulty, CardImage>;

const encounters: Partial<Record<ExpeditionSite['id'], CardImage>> = {
  'moss-hollow': ['encounters/moss-hollow', '70% 51%'],
  'briar-crossing': ['encounters/briar-crossing', '75% 50%'],
};

function cardArt([path, position]: CardImage) {
  return `<img class="ui-card-art" src="${uiArtPath(`cards/${path}.png`)}" width="768" height="432" style="object-position:${position}" decoding="async" alt="">`;
}

export const modeCardArt = (mode: keyof typeof modes) => cardArt(modes[mode]);
export const routeCardArt = (difficulty: ExpeditionDifficulty) => cardArt(routes[difficulty]);
export function encounterCardArt(id: ExpeditionSite['id']) {
  const art = encounters[id];
  return art ? cardArt(art) : '';
}
