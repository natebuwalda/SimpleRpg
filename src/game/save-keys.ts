export function isAcceptanceBase(baseUrl: string): boolean {
  return baseUrl.startsWith('/SimpleRpg/acceptance/');
}

export const CURRENT_ROSTER_VERSION = 22;
const previousVersions = [21, 20, 19, 18, 17, 16] as const;
export type PreviousRosterVersion = typeof previousVersions[number];

export function previousSaveKeys(current: string) {
  if (!current.endsWith('.v22')) return [];
  return previousVersions.map(version => ({ version, key: current.replace(/\.v22$/, `.v${version}`) }));
}

export function getSaveKeys(baseUrl: string) {
  const prefix = isAcceptanceBase(baseUrl) ? 'simple-rpg.acceptance' : 'simple-rpg';
  const current = `${prefix}.save.v${CURRENT_ROSTER_VERSION}`;
  return { current, previous: previousSaveKeys(current) };
}
