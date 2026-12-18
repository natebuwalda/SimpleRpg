import type { ExpeditionDifficulty, ExpeditionSite } from '../game/expedition-routes';
import type { MaterialFamily, MaterialId } from '../game/materials';

type UiArtIcon = 'character' | 'exploration-kit' | 'fortitude' | 'gold' | 'health' | 'items' | 'map-details' | 'resources' | 'xp' | `material-${MaterialFamily}`;

export const uiArtPath = (path: string) => `${import.meta.env.BASE_URL}sprites/ui/${path}`;

export function uiArtIcon(icon: UiArtIcon) {
  return `<img class="ui-art-icon" src="${uiArtPath(`icons/${icon}.png`)}" width="16" height="16" alt="">`;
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
