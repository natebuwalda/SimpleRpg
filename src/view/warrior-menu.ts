import { WARRIOR_PATHS, type WarriorPath } from '../game/specialization';
import type { Submenu } from './submenu';

export function warriorMenu(
  current: WarriorPath | undefined,
  onConfirm: (path: WarriorPath) => void,
): Submenu<WarriorPath> {
  const paths: WarriorPath[] = ['champion', 'berserker'];
  return {
    title: 'Warrior path',
    summary: 'Acceptance',
    hint: 'Cancel to decide later. Switch here between fights.',
    choices: paths.map((value) => ({
      value,
      label: WARRIOR_PATHS[value],
      status: current === value ? 'Current' : undefined,
      detail:
        value === 'champion'
          ? 'Keep Execute and balanced Momentum. Every 10 on attack or Defense rolls two more dice, even on bonus rolls.'
          : 'Replace Execute with Second Wind. Each stack adds two Strike dice and no Defense.',
      confirm: 'Choose ' + WARRIOR_PATHS[value],
      preview: () => ({
        text:
          value === 'champion'
            ? 'Rally spends all Momentum to restore 5% of max Health per stack.'
            : 'Second Wind spends all Momentum to restore 10% of max Health per stack. Other interruptions cost half your stacks, rounded up.',
        reason: current === value ? 'You already follow this path.' : null,
      }),
    })),
    onConfirm,
  };
}
