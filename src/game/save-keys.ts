export function isAcceptanceBase(baseUrl: string): boolean {
  return baseUrl.startsWith('/SimpleRpg/acceptance/');
}

export function getSaveKeys(baseUrl: string) {
  const prefix = isAcceptanceBase(baseUrl) ? 'simple-rpg.acceptance' : 'simple-rpg';
  return { current: `${prefix}.save.v17`, previous: `${prefix}.save.v16` };
}
