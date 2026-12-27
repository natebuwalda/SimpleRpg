import type { CharacterData } from '../game/character';

// The Cleric family currently has battle sprites only.
export function hasWalkingArt(id: string) {
  return !['hierophant', 'paladin', 'priest', 'cultist'].includes(id);
}

export function heroArtId(character: CharacterData, stage: 'map' | 'battle' = 'map') {
  const { specialization: path, classId } = character;
  return path && (stage === 'battle' || hasWalkingArt(path)) ? path : classId;
}

export function heroPortraitUrl(character: CharacterData) {
  return `${import.meta.env.BASE_URL}sprites/classes/${heroArtId(character)}-portrait.png`;
}
