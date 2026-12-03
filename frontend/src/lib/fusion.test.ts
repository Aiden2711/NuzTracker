import { describe, expect, it } from 'vitest';
import { computeFusionStats, computeFusionTypes, fusionCatchBaseRate, type LsPokemonLike } from './fusion';

const makeMon = (id: number, name: string, types: string[], kp = 60, atk = 60, def = 60, spa = 60, spd = 60, spe = 60): LsPokemonLike => ({
  id,
  names: { en: name },
  types,
  stats: { KP: kp, 'Ang.': atk, 'Vert.': def, 'Sp.-A.': spa, 'Sp.-V.': spd, 'Init.': spe, Summe: kp + atk + def + spa + spd + spe },
});

describe('fusion math', () => {
  it('blends head-dominant HP/SpA/SpD and body-dominant Atk/Def/Spe with floor', () => {
    const head = makeMon(1, 'Alakazam', ['psychic'], 55, 50, 45, 135, 95, 120);
    const body = makeMon(2, 'Machamp', ['fighting'], 90, 130, 80, 65, 85, 55);
    const stats = computeFusionStats(head, body);
    expect(stats.KP).toBe(Math.floor((2 * 55 + 90) / 3));
    expect(stats['Ang.']).toBe(Math.floor((2 * 130 + 50) / 3));
    expect(stats['Sp.-A.']).toBe(Math.floor((2 * 135 + 65) / 3));
    expect(stats['Init.']).toBe(Math.floor((2 * 55 + 120) / 3));
    expect(stats.Summe).toBe(stats.KP + stats['Ang.'] + stats['Vert.'] + stats['Sp.-A.'] + stats['Sp.-V.'] + stats['Init.']);
  });

  it('applies TYPE_ORDER_SWAPS and DOMINANT_FLYING rules accurately', () => {
    const magnemite = makeMon(81, 'Magnemite', ['electric', 'steel']);
    const pidgey = makeMon(16, 'Pidgey', ['normal', 'flying']);
    expect(computeFusionTypes(magnemite, pidgey)).toEqual(['steel', 'flying']);
    expect(computeFusionTypes(pidgey, magnemite)).toEqual(['flying', 'electric']);

    const arbok = makeMon(24, 'Arbok', ['poison']);
    const grimer = makeMon(88, 'Grimer', ['poison']);
    expect(computeFusionTypes(arbok, grimer)).toEqual(['poison', 'poison']);
  });

  it('computes fusion catch rate as the minimum component rate', () => {
    expect(fusionCatchBaseRate(255, 45)).toBe(45);
  });
});
