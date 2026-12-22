import { World } from '../game/world';
import { Character } from '../game/character';
import { adventureCharacter } from '../game/consumable-effects';
import { BOSSES, TUTORIAL_BOSS_ID } from '../game/bosses';
import { canReachShop } from '../game/shop-placement';
import { canOpenChest } from '../game/map-features';
import { GameStateKind, type GameState, type Checkpoint } from '../game/types';

export function characterVitals(checkpoint: Checkpoint) {
  const { maxHp, resourceCapacity } = new Character(adventureCharacter(checkpoint)).stats;
  return { maxHp, resourceCapacity };
}

type AdventureState = Exclude<GameState, { kind: 'title' | 'shopping' }>;

export function adventureViewModel(state: AdventureState, gatePending: boolean) {
  const { checkpoint } = state;
  const world = new World(checkpoint);
  const remaining = world.remainingMonsterCount;
  const remainingText = `${remaining} ${remaining === 1 ? 'monster remains' : 'monsters remain'}.`;
  const roomStatus = world.bossRoom.status;
  const findLabel = world.willFindChangeBiome ? 'Find in next biome' : 'Find more monsters';
  const exploring = state.kind === GameStateKind.Exploring;
  const nearbyShops = exploring
    ? checkpoint.shops.filter((shop) => canReachShop(checkpoint.position, shop))
    : [];
  return {
    remaining,
    remainingText,
    roomStatus,
    findLabel,
    roomNotice: bossRoomNotice(checkpoint.world.bossRoom, roomStatus, gatePending, findLabel),
    nearbyShops,
    canFind: exploring && !gatePending && world.canFindMoreMonsters,
    canFindInNextBiome: exploring && world.canFindInNextBiome,
    chestAvailable: exploring && canOpenChest(checkpoint),
  };
}

function bossRoomNotice(
  room: Checkpoint['world']['bossRoom'],
  roomStatus: World['bossRoom']['status'],
  gatePending: boolean,
  findLabel: string,
) {
  if (!room) return '';
  const optionalBoss = room.bossId === TUTORIAL_BOSS_ID;

  const entranceLocation = `Entrance at ${room.entrance.x}, ${room.entrance.y}.`;
  if (gatePending) return `Retry save to unlock the boss room. ${entranceLocation}`;
  if (roomStatus === 'sealed') return `Boss room sealed. ${entranceLocation}`;
  if (roomStatus === 'open')
    return `Boss room unlocked. ${entranceLocation}${optionalBoss ? ` Fight Slymok or choose ${findLabel} to move on.` : ''}`;
  return `${BOSSES[room.bossId].name} defeated.`;
}
