import { TYPE_LABELS } from './i18n';

export const GEN3_TYPES = [
  'normal', 'fighting', 'flying', 'poison', 'ground', 'rock', 'bug', 'ghost', 'steel',
  'fire', 'water', 'grass', 'electric', 'psychic', 'ice', 'dragon', 'dark',
];

export const GEN1_TYPES = GEN3_TYPES.filter((t) => t !== 'dark' && t !== 'steel');
export const GEN6_TYPES = [...GEN3_TYPES, 'fairy'];

export function getTypesForGeneration(generation: number): string[] {
  if (generation === 1) return GEN1_TYPES;
  if (generation >= 6) return GEN6_TYPES;
  return GEN3_TYPES;
}

export type EffectivenessTable = Record<string, Record<string, number>>;
const toGerman = TYPE_LABELS.de;

export function singleTypeMultiplier(table: EffectivenessTable, attackType: string, defenseType: string): number {
  const atk = attackType.toLowerCase();
  const def = defenseType.toLowerCase();
  const deDef = toGerman[def] ?? defenseType;
  const deAtk = toGerman[atk] ?? attackType;
  return table[deDef]?.[deAtk] ?? table[def]?.[atk] ?? 1;
}

export function teamOffensiveCoverage(
  table: EffectivenessTable,
  teamAttackTypes: string[],
  defenderTypes: string[] = GEN3_TYPES,
): { best: Record<string, number>; gaps: string[] } {
  const best: Record<string, number> = {};
  for (const def of defenderTypes) {
    let max = 0;
    for (const atk of teamAttackTypes) {
      const m = singleTypeMultiplier(table, atk, def);
      if (m > max) max = m;
    }
    best[def] = max;
  }
  const gaps = defenderTypes.filter((def) => best[def] < 2);
  return { best, gaps };
}

export function computeDefenseMultipliers(
  table: EffectivenessTable,
  defenderTypes: string[],
  attackTypes: string[] = GEN3_TYPES,
): Record<string, number> {
  const unique = [...new Set(defenderTypes.map((t) => t.toLowerCase()))];
  const result: Record<string, number> = {};
  for (const attack of attackTypes) {
    result[attack] = unique.reduce((acc, def) => acc * singleTypeMultiplier(table, attack, def), 1);
  }
  return result;
}
