import { isRoguePath } from '../game/specialization';
import type { CharacterData } from '../game/character';

export function heroArtId(character: CharacterData) {
  if (isRoguePath(character.specialization)) return 'rogue';
  return battleArtId(character);
}

export function battleArtId(character: CharacterData) {
  return character.specialization ?? character.classId;
}

export function heroPortraitUrl(character: CharacterData) {
  return `${import.meta.env.BASE_URL}sprites/classes/${heroArtId(character)}-portrait.png`;
}
