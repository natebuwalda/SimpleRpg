export function rarityTextMarkup(label: string, rarity: 'common' | 'rare' | 'epic'): string {
  if (rarity === 'common') return label;
  const word = rarity === 'rare' ? 'Rare' : 'Epic';
  return label.replace(word, `<span class="rarity-${rarity}">${word}</span>`);
}

export function rarityFrameClass(rarity: 'common' | 'rare' | 'epic'): string {
  return `item-frame item-frame-${rarity}`;
}
