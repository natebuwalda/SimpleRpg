import { wildSenses } from './character';
import { adventureCharacter } from './consumable-effects';
import { featureRandom, MAX_COMBAT_POOL, rollPool } from './dice';
import type { ClassId } from './combat-actions';
import { baseGearTier } from './gear';
import type { Checkpoint, Position, WorldDefinition } from './types';

export type SecretSearch = { dice: number; successes: number; opened: boolean };
type SecretRoom = NonNullable<WorldDefinition['secretRoom']>;
const same = (a: Position, b: Position) => a.x === b.x && a.y === b.y;

export function rollSearch(room: SecretRoom, dice: number): SecretSearch {
  const { successes } = rollPool(dice, featureRandom(room.seed));
  return { dice, successes, opened: false };
}

export function revealedRoom({
  world,
  secretSearch,
  wave,
}: Pick<Checkpoint, 'world' | 'secretSearch' | 'wave'>) {
  return secretSearch && secretSearch.successes >= baseGearTier(wave) ? world.secretRoom : undefined;
}

export const SANCTUARIES = {
  warrior: 'Weapon Master',
  wizard: 'Ancient Library',
  cleric: 'Holy Shrine',
  rogue: 'Thieves’ Guild',
} satisfies Record<ClassId, string>;

export function revealedSanctuary({
  world,
  sanctuarySearch,
  wave,
}: Pick<Checkpoint, 'world' | 'sanctuarySearch' | 'wave'>) {
  return sanctuarySearch && sanctuarySearch.successes >= baseGearTier(wave) + 1 ? world.sanctuary : undefined;
}

export function recordSanctuary(checkpoint: Checkpoint, sanctuarySearch: SecretSearch): Checkpoint {
  return {
    ...checkpoint,
    sanctuarySearch,
    ...(checkpoint.wave === 1 && { initialSanctuarySearch: sanctuarySearch }),
  };
}

export function roomFrame(room: SecretRoom | undefined, { x, y }: Position) {
  if (!room) return undefined;
  if (same(room.entrance, { x, y })) return 2;
  return Math.abs(room.center.x - x) <= 1 && Math.abs(room.center.y - y) <= 1 ? 0 : undefined;
}

export function recordSearch(checkpoint: Checkpoint, secretSearch: SecretSearch): Checkpoint {
  return { ...checkpoint, secretSearch, ...(checkpoint.wave === 1 && { initialSecretSearch: secretSearch }) };
}

export function isSearchApproach(checkpoint: Checkpoint, position: Position) {
  const room = checkpoint.world.secretRoom;
  const { sanctuary } = checkpoint.world;
  return (
    (!!room && !checkpoint.secretSearch && same(room.approach, position)) ||
    (!!sanctuary && !checkpoint.sanctuarySearch && same(sanctuary.approach, position))
  );
}

export function searchOnApproach(checkpoint: Checkpoint) {
  if (!isSearchApproach(checkpoint, checkpoint.position)) return checkpoint;
  const hero = adventureCharacter(checkpoint);
  const dice = Math.min(MAX_COMBAT_POOL, hero.attributes.cunning + hero.skills.navigation + wildSenses(hero));
  const { sanctuary, secretRoom } = checkpoint.world;
  return sanctuary && same(sanctuary.approach, checkpoint.position)
    ? recordSanctuary(checkpoint, rollSearch(sanctuary, dice))
    : recordSearch(checkpoint, rollSearch(secretRoom!, dice));
}

export function canOpenSecret(checkpoint: Checkpoint) {
  const room = revealedRoom(checkpoint);
  if (!room || checkpoint.secretSearch?.opened) return false;
  return (
    Math.abs(room.center.x - checkpoint.position.x) + Math.abs(room.center.y - checkpoint.position.y) <= 1
  );
}

export function searchMessage(checkpoint: Checkpoint) {
  const sanctuary =
    checkpoint.world.sanctuary && same(checkpoint.world.sanctuary.approach, checkpoint.position);
  const search = sanctuary ? checkpoint.sanctuarySearch : checkpoint.secretSearch;
  if (!search) return '';
  const entry = (sanctuary ? revealedSanctuary(checkpoint) : revealedRoom(checkpoint))?.entrance;
  const name = sanctuary ? SANCTUARIES[checkpoint.character.classId] : 'Secret room';
  const result = entry
    ? name + ' found! Entrance at ' + entry.x + ', ' + entry.y + '.'
    : sanctuary
      ? 'No sanctuary found. No retries this wave.'
      : 'No secret passage found. No retries this wave.';
  return (
    'Cunning + Navigation · ' +
    search.dice +
    'd10 · ' +
    search.successes +
    (search.successes === 1 ? ' success (' : ' successes (') +
    (baseGearTier(checkpoint.wave) + (sanctuary ? 1 : 0)) +
    ' needed). ' +
    result
  );
}
