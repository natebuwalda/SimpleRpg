import { Equipment, starterGear } from '../game/gear';
import { equipmentSummary } from './equipment';
import { Character, type CharacterData } from '../game/character';
import {
  allocationRules,
  allocatePoint,
  createCharacterDraft,
  finishCharacter,
  remainingPoints,
  type AllocationChange,
  type AllocationGroup,
} from '../game/creation';
import {
  CLASS_ACTION_DEFINITIONS,
  CLASS_DEFINITIONS,
  OFFENSIVE_ACTIONS,
  getClericPool,
  getCombatPools,
  getNukeDamage,
  isClassId,
} from '../game/combat-actions';
import { unusedSkillSummary } from './unused-skills';
import {
  ACTIVE_SKILLS,
  SKILL_GROUPS,
  SKILL_DESCRIPTIONS,
  UNUSED_SKILLS,
  STARTING_SKILL_POINTS,
  emptySkills,
} from '../game/skills';
import type { Checkpoint } from '../game/types';
import { withElixir } from '../game/consumable-effects';

type Callbacks = {
  onBegin(character: CharacterData): void;
  onSave(character: CharacterData): void;
  onCancel(): void;
};
const descriptions: Record<string, string> = {
  ...SKILL_DESCRIPTIONS,
  prowess: 'Attack · Health · Initiative',
  cunning: 'Initiative · Nuke',
  resistance: 'Health · Defense · Heal and Smite',
};
const label = (key: string) => key[0].toUpperCase() + key.slice(1);

const creationSteps = ['attributes', 'skills', 'review'] as const;
type CreationStep = (typeof creationSteps)[number];
interface StepDefinition {
  heading: string;
  primary: string;
  next?: CreationStep;
  back?: CreationStep;
  ready: () => boolean;
  content: () => string;
}
function identityFields() {
  return `<p class="description">Give your hero a name and a starting build.</p><label class="creation-name">Character name<input type="text" id="character-name" maxlength="24" autocomplete="off" required></label><label class="creation-name">Class<select id="character-class" required aria-describedby="class-help"><option value="">Choose a class</option>${Object.entries(
    CLASS_DEFINITIONS,
  )
    .map(([id, definition]) => `<option value="${id}">${definition.label}</option>`)
    .join(
      '',
    )}</select></label><p class="creation-rule" id="class-help">Warriors start with Strike and build Momentum. Wizards start with Magic. Cunning + Arcana sets Nuke power and total Preparation. Rogues build Exploit stacks with any weapon attack. Clerics use Medicine for Heal and Arcana for Smite.</p>`;
}
export function mountCharacterCreation(root: HTMLElement, callbacks: Callbacks, respec?: Checkpoint) {
  let draft = respec
    ? ({ ...respec.character, skills: emptySkills() } as ReturnType<typeof createCharacterDraft>)
    : createCharacterDraft();
  let step: CreationStep = respec ? 'skills' : 'attributes';
  let pending = false,
    pointerAllowed = false;
  const controller = new AbortController();
  root.innerHTML = `<section class="creation" aria-label="${respec ? 'Skill respec' : 'Character creation'}"><div class="creation-body"></div><footer class="creation-actions"></footer></section><p class="sr-only" role="status" aria-label="Creation result" aria-atomic="true"></p>`;
  const body = root.querySelector<HTMLElement>('.creation-body')!,
    actions = root.querySelector<HTMLElement>('.creation-actions')!,
    live = root.querySelector<HTMLElement>('[role="status"]')!;
  function attackPreview(build = draft) {
    if (!draft.classId) return null;
    const offense = new Equipment(respec?.equipment ?? starterGear(draft.classId)).offense;
    return { ...getCombatPools(build, offense), label: OFFENSIVE_ACTIONS[offense].label };
  }
  function previewBuild() {
    if (!draft.classId) return { gear: null, build: draft };
    const gear = respec?.equipment ?? starterGear(draft.classId);
    const character = { ...draft, classId: draft.classId };
    return { gear, build: withElixir(new Equipment(gear).applyTo(character), respec?.activeElixir ?? null) };
  }
  function capacityLabel() {
    return (draft.classId ? CLASS_DEFINITIONS[draft.classId].resource : 'Resource') + ' capacity';
  }
  function stats() {
    const { build, gear } = previewBuild();
    const stats = new Character(build).stats,
      pools = attackPreview(build);
    const actions = draft.classId ? CLASS_DEFINITIONS[draft.classId].classActions : [];
    return `<section class="creation-derived" aria-label="Derived stats"><h2>Your build</h2><div class="creation-stats"><div>Health<strong aria-label="Maximum Health">${stats.maxHp}</strong></div><div>Initiative<strong aria-label="Creation initiative">${stats.initiative}</strong></div><div>${capacityLabel()}<strong aria-label="Creation resource capacity">${stats.resourceCapacity}</strong></div></div>${pools ? `<div class="creation-pools"><span>${pools.label} <strong aria-label="Creation attack pool">${pools.attack}d10</strong></span><span>Defense <strong aria-label="Creation defense pool">${pools.defense}d10</strong></span>${draft.classId === 'cleric' ? `<span>Heal and Smite <strong aria-label="Creation Heal and Smite pool">${getClericPool(build)}d10 · ${getClericPool(build, 'smite')}d10</strong></span>` : ''}${draft.classId === 'wizard' ? `<span>Nuke <strong aria-label="Creation Nuke damage">${getNukeDamage(build)} base damage</strong></span>` : ''}</div>` : ''}${actions
      .map((key) => {
        const { label, description } = CLASS_ACTION_DEFINITIONS[key];
        return `<p class="creation-rule"><strong>${label}</strong> · ${description}</p>`;
      })
      .join('')}${gear ? equipmentSummary(gear, respec?.gold ?? '0') : ''}</section>`;
  }
  function rows(group: AllocationGroup) {
    const row = (key: string) => {
      const value = (draft[group] as Record<string, number>)[key];
      return `<div class="allocation-row"><div><strong>${label(key)}</strong><small>${descriptions[key]}${key === 'cunning' || key === 'resistance' ? ' · <span data-capacity-label></span>' : ''}</small></div><button type="button" data-group="${group}" data-key="${key}" data-delta="-1" aria-label="Decrease ${key}">−</button><output aria-label="${label(key)} rating" data-rating="${key}">${value}</output><button type="button" data-group="${group}" data-key="${key}" data-delta="1" aria-label="Increase ${key}">+</button></div>`;
    };
    return group === 'attributes'
      ? Object.keys(draft.attributes).map(row).join('')
      : Object.entries(SKILL_GROUPS)
          .map(([name, keys]) => {
            const unused = UNUSED_SKILLS[name as keyof typeof SKILL_GROUPS];
            return `<section aria-label="${name}"><h3 class="creation-skill-group">${name}</h3>${keys.map(row).join('')}
          ${unused.map((skill) => `<div class="allocation-row"><div><strong>${skill}</strong><small>Unused</small></div></div>`).join('')}</section>`;
          })
          .join('');
  }
  function summary(group: AllocationGroup) {
    return `<section class="creation-summary"><h2>${label(group)}</h2>${(group === 'skills'
      ? ACTIVE_SKILLS.map((key) => [key, draft.skills[key]] as const)
      : Object.entries(draft.attributes)
    )
      .map(([key, value]) => `<p><span>${label(key)}</span><strong>${value}</strong></p>`)
      .join('')}${group === 'skills' ? unusedSkillSummary() : ''}</section>`;
  }
  function updateAllocation() {
    const focused = document.activeElement;
    root.querySelectorAll<HTMLButtonElement>('button[data-delta]').forEach((button) => {
      const group = button.dataset.group as AllocationGroup,
        key = button.dataset.key!,
        delta = Number(button.dataset.delta);
      const value = (draft[group] as Record<string, number>)[key];
      button.disabled =
        delta < 0
          ? value === allocationRules[group].minimum
          : value === 5 || remainingPoints(draft, group) === 0;
      root.querySelector(`[data-rating="${key}"]`)!.textContent = String(value);
    });
    const group = step === 'review' ? 'skills' : step;
    const counter = root.querySelector('[data-points]');
    if (counter) counter.textContent = `${remainingPoints(draft, group)} points left`;
    for (const element of root.querySelectorAll('[data-capacity-label]'))
      element.textContent = capacityLabel();
    const statsElement = root.querySelector('.creation-derived');
    if (statsElement) statsElement.outerHTML = stats();
    const next = root.querySelector<HTMLButtonElement>(
      '[data-creation-action="next"], [data-creation-action="begin"]',
    );
    if (next) next.disabled = !steps[step].ready();
    if (focused instanceof HTMLButtonElement && focused.disabled && focused.dataset.key) {
      root
        .querySelector<HTMLButtonElement>(
          `[data-key="${focused.dataset.key}"][data-delta="${focused.dataset.delta === '1' ? '-1' : '1'}"]`,
        )
        ?.focus({ preventScroll: true });
    }
  }
  function allocation(group: AllocationGroup) {
    const { minimum, points } = allocationRules[group];
    return `<div class="creation-group-title"><h2>${label(group)}</h2><span data-points aria-label="${group === 'attributes' ? 'Attribute' : 'Skill'} points remaining"></span></div><p class="creation-rule">Start at ${minimum}. Spend ${points} points. Maximum 5.</p>${rows(group)}`;
  }

  const steps: Record<CreationStep, StepDefinition> = {
    attributes: {
      heading: 'Who will you be?',
      primary: 'Next: skills',
      next: 'skills',
      ready: () =>
        draft.classId !== null &&
        !!draft.name.trim() &&
        draft.name.trim().length <= 24 &&
        remainingPoints(draft, 'attributes') === 0,
      content: () => identityFields() + allocation('attributes') + stats(),
    },
    skills: {
      heading: respec ? 'Choose your new Skills.' : 'Choose your skills.',
      primary: 'Review character',
      next: 'review',
      back: respec ? undefined : 'attributes',
      ready: () => remainingPoints(draft, 'skills') === 0,
      content: () => {
        const description = respec
          ? `Choose ${STARTING_SKILL_POINTS} starting Skill points. Earned advancement points are available afterward.`
          : 'Decide where your strengths will lie.';
        return `<p class="description">${description}</p>${allocation('skills')}${stats()}`;
      },
    },
    review: {
      heading: '',
      primary: respec ? 'Save Skills' : 'Begin adventure',
      back: 'skills',
      ready: () => !!finishCharacter(draft),
      content: () =>
        `<p class="description" aria-label="Character class">${draft.classId ? CLASS_DEFINITIONS[draft.classId].label : ''}</p>${stats()}${summary('attributes')}${summary('skills')}<p class="creation-rule">Your class is permanent once you save your character.</p>`,
    },
  };
  function render() {
    const page = steps[step];
    const progress = creationSteps
      .map(
        (name, index) =>
          `<span ${step === name ? 'aria-current="step"' : ''}>${index + 1} ${label(name)}</span>`,
      )
      .join('<span aria-hidden="true"> / </span>');
    body.innerHTML = `<nav class="creation-progress" aria-label="Creation progress">${progress}</nav><h1 tabindex="-1" data-review-name>${page.heading}</h1>${page.content()}`;
    if (step === 'review') body.querySelector('[data-review-name]')!.textContent = draft.name.trim();
    const input = body.querySelector<HTMLInputElement>('input');
    if (input) input.value = draft.name;
    const classSelect = body.querySelector<HTMLSelectElement>('#character-class');
    if (classSelect) classSelect.value = draft.classId ?? '';
    actions.innerHTML = `<button type="button" data-creation-action="${page.back ? 'back' : 'cancel'}">${page.back ? 'Back' : 'Cancel'}</button><button type="button" class="primary" data-creation-action="${page.next ? 'next' : 'begin'}">${page.primary}</button>${step === 'review' && !respec ? '<button type="button" data-creation-action="save">Save and choose mode</button>' : ''}`;
    updateAllocation();
    body.scrollTop = 0;
    (step === 'attributes' ? input : body.querySelector<HTMLElement>('h1'))?.focus({ preventScroll: true });
  }
  root.addEventListener(
    'input',
    (event) => {
      if (event.target instanceof HTMLInputElement && event.target.id === 'character-name') {
        draft = { ...draft, name: event.target.value };
        root.querySelector<HTMLButtonElement>('[data-creation-action="next"]')!.disabled =
          !steps[step].ready();
      }
    },
    { signal: controller.signal },
  );
  root.addEventListener(
    'change',
    (event) => {
      if (event.target instanceof HTMLSelectElement && event.target.id === 'character-class') {
        const value = event.target.value;
        draft = { ...draft, classId: isClassId(value) ? value : null };
        updateAllocation();
      }
    },
    { signal: controller.signal },
  );
  root.addEventListener(
    'pointerdown',
    (event) => {
      const button = (event.target as Element).closest<HTMLButtonElement>('button');
      pointerAllowed = !!button && !button.disabled && !pending;
    },
    { capture: true, signal: controller.signal },
  );
  root.addEventListener(
    'pointercancel',
    () => {
      pointerAllowed = false;
    },
    { signal: controller.signal },
  );
  function adjustRating(button: HTMLButtonElement) {
    const change = {
      group: button.dataset.group,
      key: button.dataset.key,
      delta: Number(button.dataset.delta),
    } as AllocationChange;
    const next = allocatePoint(draft, change);
    if (next === draft) return;
    draft = next;
    updateAllocation();
    const { build } = previewBuild();
    const preview = attackPreview(build);
    live.textContent = `${label(change.key)} ${(draft[change.group] as Record<string, number>)[change.key]}. ${remainingPoints(draft, change.group)} points left. Health ${new Character(build).stats.maxHp}.${preview ? ` ${preview.label} ${preview.attack} dice.` : ''}`;
  }
  root.addEventListener(
    'click',
    (event) => {
      const button = (event.target as Element).closest<HTMLButtonElement>('button');
      if (!button || button.disabled || pending || (event.detail > 0 && !pointerAllowed)) return;
      pointerAllowed = false;
      if (button.dataset.delta) return adjustRating(button);
      const page = steps[step];
      switch (button.dataset.creationAction) {
        case undefined:
          break;
        case 'next':
          if (page.next && page.ready()) {
            step = page.next;
            render();
          }
          break;
        case 'back':
          if (page.back) {
            step = page.back;
            render();
          }
          break;
        case 'cancel':
          callbacks.onCancel();
          break;
        case 'save': {
          const character = finishCharacter(draft);
          if (step === 'review' && character && !respec) callbacks.onSave(character);
          break;
        }
        case 'begin': {
          const character = finishCharacter(draft);
          if (step === 'review' && character) callbacks.onBegin(character);
          break;
        }
      }
    },
    { signal: controller.signal },
  );
  render();
  return {
    showMessage(message: string) {
      live.classList.remove('sr-only');
      live.textContent = message;
    },
    setPending(value: boolean) {
      pending = value;
      root.setAttribute('aria-busy', String(value));
      root
        .querySelectorAll<HTMLInputElement | HTMLButtonElement | HTMLSelectElement>('input,button,select')
        .forEach((element) => {
          element.disabled = value;
        });
      if (!value) updateAllocation();
    },
    destroy() {
      controller.abort();
      root.removeAttribute('aria-busy');
      root.replaceChildren();
    },
  };
}
