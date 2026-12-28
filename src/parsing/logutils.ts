import { UnitFlags } from '../main/types';

export const hasFlag = (flags: number, flag: number) => {
  return (flags & flag) !== 0;
};

export const isUnitFriendly = (flags: number) => {
  return hasFlag(flags, UnitFlags.REACTION_FRIENDLY);
};

export const isUnitSelf = (flags: number) => {
  const isFriendly = hasFlag(flags, UnitFlags.REACTION_FRIENDLY);
  const isMine = hasFlag(flags, UnitFlags.AFFILIATION_MINE);
  return isFriendly && isMine;
};

export const isUnitPlayer = (flags: number) => {
  const isPlayerControlled = hasFlag(flags, UnitFlags.CONTROL_PLAYER);
  const isPlayerType = hasFlag(flags, UnitFlags.TYPE_PLAYER);
  return isPlayerControlled && isPlayerType;
};

export const ambiguate = (nameRealm: string): string[] => {
  const split = nameRealm.split('-');
  const name = split[0];
  const realm = split[1];
  const region = split[3];
  return [name, realm, region];
};

const regions = ['US', 'EU', 'KR', 'TW', 'CN'];

/**
 * As above, but for Forever where players can have a last name, which we
 * include in the name. The format is First-Last-Realm-Region, where the last
 * name and region are treated as optional.
 */
export const ambiguateForever = (
  nameRealm: string,
): [name: string, realm?: string, region?: string] => {
  const split = nameRealm.split('-');

  // Take the region off first. Without it, a third part means a last name.
  const hasRegion =
    split.length > 2 && regions.includes(split[split.length - 1]);
  const region = hasRegion ? split.pop() : undefined;

  const realm = split.length > 1 ? split.pop() : undefined;
  return [split.join(' '), realm, region];
};
