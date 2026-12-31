const speeds = ['Normal', 'Fast', 'Off'] as const;
type Speed = (typeof speeds)[number];
const key = 'simple-rpg.combat-motion';
let chosen: Speed | undefined;

export function setSpeed(value: string) {
  const speed = speeds.find((option) => option === value);
  if (!speed) return;
  chosen = speed;
  try {
    localStorage.setItem(key, speed);
  } catch {
    /* Session preference still applies. */
  }
}

function preference(): Speed {
  if (chosen) return chosen;
  try {
    const saved = localStorage.getItem(key);
    chosen = speeds.find((option) => option === saved);
  } catch {
    /* Storage may be disabled. */
  }
  return (chosen ??= 'Normal');
}
export function motionSpeed(): Speed {
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'Off' : preference();
}
export function motionControl() {
  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  return (
    '<label class="combat-motion">Combat animations <select data-motion-speed ' +
    (reduced ? 'disabled' : '') +
    '>' +
    speeds.map((s) => '<option ' + (s === motionSpeed() ? 'selected' : '') + '>' + s + '</option>').join('') +
    '</select>' +
    (reduced ? '<small>Reduced motion</small>' : '') +
    '</label>'
  );
}
