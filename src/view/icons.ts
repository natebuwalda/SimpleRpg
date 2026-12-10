const paths = {
  map: 'M1.5 3.5l4-2 5 2 4-2v11l-4 2-5-2-4 2zM5.5 1.5v11m5-9v11',
  chevron: 'm4 6 4 4 4-4',
  sword: 'm6 9 6-7 2 0v2l-7 6m-4-2 5 5m-4-2-2 2',
  shield: 'M8 1.5 14 4v4c0 3-2.5 5.5-6 7-3.5-1.5-6-4-6-7V4z',
  flask: 'M6 2h4M7 2v5l-4 6c-.4.6 0 1.5 1 1.5h8c1 0 1.4-.9 1-1.5l-4-6V2M5 10h6',
} as const;

export function iconMarkup(name: keyof typeof paths): string {
  return `<svg class="ui-icon ui-icon-${name}" width="16" height="16" viewBox="0 0 16 16" aria-hidden="true" focusable="false"><path d="${paths[name]}" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="square" stroke-linejoin="miter"/></svg>`;
}
