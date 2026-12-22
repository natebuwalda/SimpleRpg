import { World } from '../game/world';
import { Character } from '../game/character';
import { adventureCharacter } from '../game/consumable-effects';
import { BossRoomAccess } from '../game/boss-room';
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
  const roomStatus = new BossRoomAccess(state.checkpoint).status;
  const room = state.checkpoint.world.bossRoom;
  const optionalBoss = room?.bossId === TUTORIAL_BOSS_ID;
  const findLabel = world.willFindChangeBiome ? 'Find in next biome' : 'Find more monsters';
  const entranceLocation = room ? `Entrance at ${room.entrance.x}, ${room.entrance.y}.` : '';
  const roomNotice = !room
    ? ''
    : gatePending
      ? `Retry save to unlock the boss room. ${entranceLocation}`
      : roomStatus === 'sealed'
        ? `Boss room sealed. ${entranceLocation}`
        : roomStatus === 'open'
          ? `Boss room unlocked. ${entranceLocation}${optionalBoss ? ` Fight Slymok or choose ${findLabel} to move on.` : ''}`
          : `${BOSSES[room.bossId].name} defeated.`;

  const exploring = state.kind === GameStateKind.Exploring;
  const nearbyShops = exploring
    ? checkpoint.shops.filter((shop) => canReachShop(checkpoint.position, shop))
    : [];
  return {
    remaining,
    remainingText,
    roomStatus,
    findLabel,
    roomNotice,
    nearbyShops,
    canFind: exploring && !gatePending && world.canFindMoreMonsters,
    canFindInNextBiome: exploring && world.canFindInNextBiome,
    chestAvailable: exploring && canOpenChest(checkpoint),
  };
}
