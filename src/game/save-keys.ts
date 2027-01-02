export function isAcceptanceBase(baseUrl: string): boolean {
  return baseUrl.startsWith('/SimpleRpg/acceptance/');
}

export const CURRENT_ROSTER_VERSION = 30;
const previousVersions = [29, 28, 27, 26, 25, 24, 23, 22, 21, 20, 19, 18, 17, 16] as const;
export type PreviousRosterVersion = (typeof previousVersions)[number];

export function previousSaveKeys(current: string) {
  const suffix = `.v${CURRENT_ROSTER_VERSION}`;
  if (!current.endsWith(suffix)) return [];
  return previousVersions.map((version) => ({
    version,
    key: `${current.slice(0, -suffix.length)}.v${version}`,
  }));
}

export function getSaveKeys(baseUrl: string) {
  const prefix = isAcceptanceBase(baseUrl) ? 'simple-rpg.acceptance' : 'simple-rpg';
  const current = `${prefix}.save.v${CURRENT_ROSTER_VERSION}`;
  return { current, previous: previousSaveKeys(current) };
}
