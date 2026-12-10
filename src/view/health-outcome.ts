export type HealthOutcomeKind = 'player-damage' | 'player-healing' | 'monster-damage' | 'monster-healing';

export function healthOutcome(kind: HealthOutcomeKind, text: string): string {
  return `<strong class="health-outcome ${kind}">${text}</strong>`;
}
