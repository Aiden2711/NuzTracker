export type LsPokemonStats = {
  KP: number;
  'Ang.': number;
  'Vert.': number;
  'Sp.-A.': number;
  'Sp.-V.': number;
  'Init.': number;
  Summe: number;
};

export type LsPokemonLike = {
  id: number;
  names: Record<string, string>;
  types: string[];
  stats: LsPokemonStats;
};

const blend = (dominant: number, other: number): number => Math.floor((2 * dominant + other) / 3);

export function computeFusionStats(head: LsPokemonLike, body: LsPokemonLike): LsPokemonStats {
  const h = head.stats;
  const b = body.stats;
  const KP = blend(h.KP, b.KP);
  const Ang = blend(b['Ang.'], h['Ang.']);
  const Vert = blend(b['Vert.'], h['Vert.']);
  const SpA = blend(h['Sp.-A.'], b['Sp.-A.']);
  const SpV = blend(h['Sp.-V.'], b['Sp.-V.']);
  const Init = blend(b['Init.'], h['Init.']);
  return {
    KP,
    'Ang.': Ang,
    'Vert.': Vert,
    'Sp.-A.': SpA,
    'Sp.-V.': SpV,
    'Init.': Init,
    Summe: KP + Ang + Vert + SpA + SpV + Init,
  };
}

const TYPE_ORDER_SWAPS: Record<number, [string, string]> = {
  81: ['steel', 'electric'],
  82: ['steel', 'electric'],
  442: ['dark', 'ghost'],
  462: ['steel', 'electric'],
  597: ['steel', 'grass'],
  598: ['steel', 'grass'],
  708: ['grass', 'ghost'],
  709: ['grass', 'ghost'],
  769: ['ground', 'ghost'],
  770: ['ground', 'ghost'],
};

function effectiveTypeOrder(pokemon: LsPokemonLike): { primary: string; secondary?: string } {
  const swap = TYPE_ORDER_SWAPS[pokemon.id];
  if (swap) return { primary: swap[0], secondary: swap[1] };
  const [primary, secondary] = pokemon.types;
  return { primary, secondary };
}

function dominantFlying(pokemon: LsPokemonLike): string | undefined {
  return pokemon.types.includes('normal') && pokemon.types.includes('flying') ? 'flying' : undefined;
}

export function computeFusionTypes(head: LsPokemonLike, body: LsPokemonLike): [string, string] {
  const headOrder = effectiveTypeOrder(head);
  const bodyOrder = effectiveTypeOrder(body);
  const headDominant = dominantFlying(head);
  const bodyDominant = dominantFlying(body);

  const headType = headDominant ?? headOrder.primary;
  if (bodyDominant && bodyDominant === headType) return [headType, bodyOrder.primary];
  if (bodyDominant) return [headType, bodyDominant];

  const desiredBody = bodyOrder.secondary ?? bodyOrder.primary;
  if (desiredBody === headType) return [headType, bodyOrder.primary];
  return [headType, desiredBody];
}

export function fusionCatchBaseRate(headRate: number, bodyRate: number): number {
  return Math.min(headRate, bodyRate);
}
