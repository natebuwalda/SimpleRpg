import type { StatusChit } from './status-chits';
import { DESKTOP_BATTLE_QUERY, PORTRAIT_BATTLE_QUERY } from './stage-layout';

export function mountBattleLayout(root: HTMLElement, inBattle: () => boolean) {
  const desktopCombat = window.matchMedia(DESKTOP_BATTLE_QUERY);
  const portraitCombat = window.matchMedia(PORTRAIT_BATTLE_QUERY);
  function arrangeBattleDetails(): void {
    if (!inBattle()) return;
    const screen = root.querySelector('#screen')!;
    const details = screen.querySelector('.detail-region');
    const character = screen.querySelector('[data-character-sheet]');
    const commandInfo = screen.querySelector('.combat-command-info');
    const hero = screen.querySelector('.hero-region');
    if (!details || !character || !commandInfo || !hero) return;

    const detailParent = desktopCombat.matches ? commandInfo : screen;
    const characterParent = desktopCombat.matches ? hero : details;
    const items = screen.querySelector('[data-items-panel]');
    const phoneTools = screen.querySelector('.phone-combat-tools');
    const itemParent = portraitCombat.matches && phoneTools ? phoneTools : details;
    if (
      details.parentNode === detailParent &&
      character.parentNode === characterParent &&
      (!items || items.parentNode === itemParent)
    )
      return;
    const focused = document.activeElement;
    if (details.parentNode !== detailParent) detailParent.append(details);
    const placeItems = () => {
      if (items && items.parentNode !== itemParent) {
        const before =
          itemParent === phoneTools
            ? phoneTools?.querySelector('button')
            : details.querySelector('[data-roll-details], [data-character-sheet], [data-combat-log]');
        itemParent.insertBefore(items, before ?? null);
      }
    };
    placeItems();
    if (character.parentNode !== characterParent) {
      characterParent.insertBefore(
        character,
        desktopCombat.matches ? null : details.querySelector('[data-combat-log]'),
      );
    }
    if (focused instanceof HTMLElement && screen.contains(focused)) focused.focus({ preventScroll: true });
  }

  function revealNewHeroStatus(previous: StatusChit[]) {
    if (!inBattle() || !portraitCombat.matches) return;
    const added = Array.from(root.querySelectorAll<HTMLElement>('[data-status-side="hero"]')).find(
      (button) => !previous.some((status) => status.id === button.dataset.statusId),
    );
    const gaze = root.querySelector('.basilisk-notice:has([data-action="avertEyes"])');
    if (gaze) {
      gaze.scrollIntoView({ block: 'nearest' });
      return;
    }
    if (!added) return;
    // Murk and other effects can arrive alongside a warning. Keep the tell and the
    // primary action in view even when the item shortcuts need a little scrolling.
    const warning = root.querySelector('.hero-region > .boss-notice');
    const primary = root.querySelector('.four-combat-actions .primary');
    if (warning && primary) {
      const start = Math.floor(warning.getBoundingClientRect().top);
      const end = Math.ceil(primary.getBoundingClientRect().bottom) - window.innerHeight;
      if (end <= start) {
        const tools = root.querySelector('.phone-combat-tools')?.getBoundingClientRect();
        window.scrollBy(0, Math.min(start, Math.max(0, Math.ceil(tools?.bottom ?? 0) - window.innerHeight)));
        return;
      }
    }
    const top = Math.floor(added.getBoundingClientRect().top);
    const controls = root.querySelector('.phone-combat-tools')?.getBoundingClientRect();
    if (!controls) return;
    // Keep both the new badge and the commands visible with the smallest possible scroll.
    const bottom = Math.ceil(controls.bottom) - window.innerHeight;
    if (bottom > top) return;
    if (top < 0 || bottom > 0) window.scrollBy(0, top < 0 ? top : bottom);
  }

  function fitTurnAboveInspection(inspection: HTMLDetailsElement) {
    if (!inBattle() || desktopCombat.matches || !inspection.open) return;
    const result = root.querySelector('.result-region')?.getBoundingClientRect();
    const command = root.querySelector('.four-combat-actions .primary')?.getBoundingClientRect();
    if (!result || !command) return;
    const top = Math.min(result.top, command.top) - 8;
    const bottom = Math.max(result.bottom, command.bottom) - inspection.getBoundingClientRect().top + 8;
    if (top < 0 || bottom > 0) {
      window.scrollBy(0, Math.min(top, bottom));
    }
  }
  root.addEventListener(
    'toggle',
    (event) => {
      if (
        event.target instanceof HTMLDetailsElement &&
        event.target.classList.contains('combat-inspection')
      ) {
        const inspection = event.target;
        requestAnimationFrame(() => {
          if (inspection.isConnected) fitTurnAboveInspection(inspection);
        });
      }
    },
    true,
  );
  // A portrait scroll offset can put commands above the viewport after rotating.
  const layout = () => (desktopCombat.matches ? 'desktop' : portraitCombat.matches ? 'portrait' : 'compact');
  let previousLayout = layout();
  window.addEventListener('resize', () => {
    const changed = previousLayout !== layout();
    previousLayout = layout();
    arrangeBattleDetails();
    const inspection = root.querySelector<HTMLDetailsElement>('.combat-inspection[open]');
    if (inspection) fitTurnAboveInspection(inspection);
    else if (changed && inBattle() && !root.querySelector('dialog[open]')) {
      requestAnimationFrame(() =>
        root.querySelector('.four-combat-actions')?.scrollIntoView({ block: 'nearest' }),
      );
    }
  });
  return { arrangeBattleDetails, portraitCombat, revealNewHeroStatus };
}
