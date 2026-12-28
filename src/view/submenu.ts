type Choice<T> = {
  value: T;
  label: string;
  detail: string;
  status?: string;
  confirm: string;
  amount?: { label: string; max: number; min?: number; initial?: number };
  preview(amount: number): { text: string; reason?: string | null; danger?: boolean };
};

export interface Submenu<T> {
  title: string;
  summary: string;
  hint: string;
  choices: Choice<T>[];
  onConfirm(value: T, amount?: number): void;
}

// One modal per game surface. Callers own the choices and the action they dispatch.
export function mountSubmenu(root: HTMLElement) {
  const dialog = document.createElement('dialog');
  dialog.className = 'submenu';
  dialog.setAttribute('aria-labelledby', 'submenu-title');
  root.append(dialog);
  dialog.addEventListener('click', (event) => event.stopPropagation());
  dialog.addEventListener('cancel', (event) => {
    event.preventDefault();
    close();
  });
  let trigger: HTMLElement | undefined;
  function close() {
    if (!dialog.open) return;
    dialog.close();
    dialog.replaceChildren();
    trigger?.focus({ preventScroll: true });
    trigger = undefined;
  }

  function open<T>(opener: HTMLElement, menu: Submenu<T>) {
    const first = menu.choices[0];
    if (dialog.open || !first) return;
    trigger = opener;
    dialog.innerHTML = `
      <div class="submenu-top"><h2 id="submenu-title"></h2><strong></strong></div>
      <div class="submenu-body">
        <div class="submenu-options" role="radiogroup" aria-labelledby="submenu-title"></div>
        <div class="submenu-editor">
          <div class="submenu-quantity">
            <label for="submenu-amount"></label>
            <div><button type="button" aria-label="Decrease amount">−</button>
            <input type="number" inputmode="numeric" min="1" step="1" id="submenu-amount" aria-describedby="submenu-preview">
            <button type="button" aria-label="Increase amount">+</button></div>
          </div>
          <p id="submenu-preview" role="status"></p>
        </div>
      </div>
      <div class="submenu-bottom"><small></small>
        <button type="button" data-cancel>Cancel</button>
        <button type="button" class="primary" data-confirm></button>
      </div>`;
    dialog.querySelector('h2')!.textContent = menu.title;
    dialog.querySelector('strong')!.textContent = menu.summary;
    dialog.querySelector('small')!.textContent = menu.hint;
    const list = dialog.querySelector('.submenu-options')!;
    const quantity = dialog.querySelector<HTMLElement>('.submenu-quantity')!;
    const amount = quantity.querySelector('input')!;
    const less = quantity.querySelector('button')!;
    const more = quantity.querySelector<HTMLButtonElement>('button:last-child')!;
    const confirm = dialog.querySelector<HTMLButtonElement>('[data-confirm]')!;
    const preview = dialog.querySelector<HTMLElement>('#submenu-preview')!;
    let selected: Choice<T> = first;

    function refresh() {
      const value = amount.valueAsNumber;
      const { text, reason, danger } = selected.preview(value);
      confirm.disabled = !!reason;
      preview.textContent = reason || text;
      preview.classList.toggle('invalid', !!reason || !!danger);
      amount.setAttribute('aria-invalid', String(!!reason));
      less.disabled = value <= Number(amount.min);
      more.disabled = value >= Number(amount.max);
    }
    function select(choice: Choice<T>) {
      selected = choice;
      confirm.textContent = choice.confirm;
      quantity.hidden = !choice.amount;
      quantity.querySelector('label')!.textContent = choice.amount?.label ?? '';
      amount.max = String(choice.amount?.max ?? 1);
      amount.min = String(choice.amount?.min ?? 1);
      amount.value = String(choice.amount?.initial ?? 1);
      refresh();
    }
    for (const [index, choice] of menu.choices.entries()) {
      const card = document.createElement('label');
      card.innerHTML = '<input type="radio" name="submenu-option"><b></b><span></span><small></small>';
      const radio = card.querySelector('input')!;
      radio.setAttribute('aria-label', choice.label);
      radio.checked = index === 0;
      const detail = card.querySelector('small')!;
      detail.id = 'submenu-detail-' + index;
      radio.addEventListener('change', () => select(choice));
      card.querySelector('b')!.textContent = choice.label;
      const status = card.querySelector('span')!;
      status.textContent = choice.status ?? '';
      status.id = 'submenu-status-' + index;
      radio.setAttribute('aria-describedby', status.id + ' ' + detail.id);
      detail.textContent = choice.detail;
      list.append(card);
    }
    less.onclick = () => {
      amount.stepDown();
      refresh();
    };
    more.onclick = () => {
      amount.stepUp();
      refresh();
    };
    amount.oninput = refresh;
    dialog.querySelector<HTMLButtonElement>('[data-cancel]')!.onclick = close;
    confirm.onclick = () => {
      if (!dialog.open || confirm.disabled) return;
      const value = selected.amount ? amount.valueAsNumber : undefined;
      close();
      menu.onConfirm(selected.value, value);
    };
    select(selected);
    dialog.showModal();
    list.scrollTop = 0;
  }
  return {
    open,
    close,
    get isOpen() {
      return dialog.open;
    },
  };
}
