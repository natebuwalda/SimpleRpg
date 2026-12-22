export const restartNote =
  'Start again on the original map at Wave 1 with full Health. You keep your XP, levels, gear, items, and gold.';

export function saveRecovery(saveStatus: string, retry: boolean, canLeave: boolean, inBattle = false) {
  const changed =
    saveStatus.includes('changed in another tab') || saveStatus.includes('deleted in another tab');
  const heading = changed ? 'Saved character changed' : retry ? 'Save pending' : 'Progress is unsaved';
  const detail = changed
    ? 'Return to characters to load the latest saved roster.'
    : retry
      ? 'Your latest progress is still in this tab. Retry save before closing it.'
      : inBattle
        ? 'Finish the fight before retrying your save.'
        : 'Your latest progress is in this tab. Returning to characters loads the last saved progress.';
  return `<section class="save-recovery" aria-labelledby="save-recovery-title">
    <h2 id="save-recovery-title">${heading}</h2>
    <p class="outcome-pending">${detail}</p>
    ${
      retry || canLeave
        ? `<div class="actions">
      ${retry ? '<button type="button" class="primary" data-action="retrySave">Retry save</button>' : ''}
      ${canLeave ? '<button type="button" data-action="returnToRoster">Return to characters</button>' : ''}
    </div>`
        : ''
    }
  </section>`;
}
