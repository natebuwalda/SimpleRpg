import type { CharacterData } from '../game/character';

export function heroArtId(character: CharacterData) {
  if (character.specialization === 'masterThief') return 'rogue';
  return character.specialization ?? character.classId;
}

export function heroPortraitUrl(character: CharacterData) {
  return `${import.meta.env.BASE_URL}sprites/classes/${heroArtId(character)}-portrait.png`;
}
