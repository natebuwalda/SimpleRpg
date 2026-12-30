import type { GameState } from '../game/types';
import type { CharacterData } from '../game/character';

export function heroArtId(character: CharacterData) {
  if (character.specialization === 'necromancer') return 'wizard';
  return character.specialization ?? character.classId;
}

export function heroPortraitUrl(character: CharacterData) {
  return `${import.meta.env.BASE_URL}sprites/classes/${heroArtId(character)}-portrait.png`;
}

export function battleHeroArtId(state: Extract<GameState, { kind: 'battle' | 'defeat' | 'victory' }>) {
  if (state.checkpoint.character.specialization === 'necromancer') return 'necromancer';
  const action = state.kind === 'battle' ? state.battle.classAction : undefined;
  return action?.kind === 'exploit' && action.wolf ? 'scout-wolf' : heroArtId(state.checkpoint.character);
}
