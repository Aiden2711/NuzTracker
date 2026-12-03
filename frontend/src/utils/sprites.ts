export function getSpriteUrl(speciesId: number, isShiny = false, spriteSet?: string): string {
  if (!spriteSet || spriteSet === 'modern') {
    return isShiny
      ? `/api/sprites/pokemon/shiny/${speciesId}.png`
      : `/api/sprites/pokemon/${speciesId}.png`;
  }
  return isShiny
    ? `/api/sprites/pokemon/${spriteSet}/shiny/${speciesId}.png`
    : `/api/sprites/pokemon/${spriteSet}/${speciesId}.png`;
}

export function getFusionSpriteUrl(headId: number, bodyId: number, packId = 'infinite-fusion-classic'): string {
  return `/api/sprites/fusion/${headId}.${bodyId}.png?packId=${encodeURIComponent(packId)}`;
}

export function getBallSpriteUrl(ballId: string): string {
  const normalized = ballId.toLowerCase().replace(/\s*ball$/i, '').replace(/[^a-z-]/g, '') || 'poke';
  return `/api/sprites/balls/${normalized}.png`;
}

export function getExternalPokeApiFallback(speciesId: number, isShiny = false): string {
  const base = 'https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon';
  return isShiny ? `${base}/shiny/${speciesId}.png` : `${base}/${speciesId}.png`;
}

export const TYPE_COLORS: Record<string, string> = {
  Normal: 'bg-stone-500/20 text-stone-200 border-stone-500/40',
  Fire: 'bg-orange-500/20 text-orange-300 border-orange-500/40',
  Water: 'bg-sky-500/20 text-sky-300 border-sky-500/40',
  Electric: 'bg-yellow-500/20 text-yellow-300 border-yellow-500/40',
  Grass: 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40',
  Ice: 'bg-cyan-400/20 text-cyan-200 border-cyan-400/40',
  Fighting: 'bg-red-600/20 text-red-300 border-red-600/40',
  Poison: 'bg-purple-500/20 text-purple-300 border-purple-500/40',
  Ground: 'bg-amber-600/20 text-amber-300 border-amber-600/40',
  Flying: 'bg-indigo-400/20 text-indigo-200 border-indigo-400/40',
  Psychic: 'bg-pink-500/20 text-pink-300 border-pink-500/40',
  Bug: 'bg-lime-500/20 text-lime-300 border-lime-500/40',
  Rock: 'bg-yellow-700/25 text-yellow-200 border-yellow-700/50',
  Ghost: 'bg-violet-600/25 text-violet-300 border-violet-600/50',
  Dragon: 'bg-indigo-600/25 text-indigo-300 border-indigo-600/50',
  Dark: 'bg-neutral-700/40 text-neutral-200 border-neutral-500/50',
  Steel: 'bg-slate-400/20 text-slate-200 border-slate-400/40',
  Fairy: 'bg-rose-400/20 text-rose-200 border-rose-400/40',
};
