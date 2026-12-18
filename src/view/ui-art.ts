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
