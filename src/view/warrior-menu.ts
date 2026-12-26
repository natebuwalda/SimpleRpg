import { WARRIOR_PATHS, type WarriorPath } from '../game/specialization';
import type { Submenu } from './submenu';

export function warriorMenu(
  current: WarriorPath | undefined,
  onConfirm: (path: WarriorPath) => void,
): Submenu<WarriorPath> {
  const paths: WarriorPath[] = ['champion', 'berserker'];
  return {
    title: 'Warrior path',
    summary: 'Playtest',
    hint: 'Cancel to decide later. Switch here between fights.',
    choices: paths.map((value) => ({
      value,
      label: WARRIOR_PATHS[value],
      status: current === value ? 'Current' : undefined,
      detail:
        value === 'champion'
          ? 'Keep Execute and balanced Momentum. Every 10 on attack or Defense rolls two more dice, even on bonus rolls.'
          : 'Trade Execute for Bloodlust and Second Wind. Each stack adds two Strike dice and no Defense.',
      confirm: 'Choose ' + WARRIOR_PATHS[value],
      preview: () => ({
        text:
          value === 'champion'
            ? 'Rally spends all Momentum to restore 5% of max Health per stack.'
            : 'Bloodlust spends all Resources to inflict Harm on any attack success, even if blocked. Second Wind trades all stacks for 10% Health each. Interruptions halve stacks.',
        reason: current === value ? 'You already follow this path.' : null,
      }),
    })),
    onConfirm,
  };
}
