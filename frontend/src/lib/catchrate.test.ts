import { describe, expect, it } from 'vitest';
import {
  ballHasCondition,
  computeCatchChance,
  effectiveBaseRate,
  getBallIdsForGame,
  getBallIdsForGeneration,
  heavyBallModifier,
  INFINITE_FUSION_VERSION_GROUP,
  isUltraBeast,
  levelBallMultiplier,
} from './catchrate';

describe('catchrate engine', () => {
  it('computes Gen 1–4 formulas cleanly', () => {
    const g1 = computeCatchChance(1, { baseRate: 45, hpPercent: 25, level: 20, ball: 'ultra', status: 'sleep', types: ['normal'], turn: 1 });
    expect(g1.guaranteed).toBe(false);
    expect(g1.chance).toBeGreaterThan(0.15);

    const g2Full = computeCatchChance(2, { baseRate: 255, hpPercent: 100, level: 5, ball: 'poke', status: 'none', types: ['normal'], turn: 1 });
    expect(g2Full.chance).toBeCloseTo(85 / 256, 3);
    const g2Low = computeCatchChance(2, { baseRate: 255, hpPercent: 1, level: 5, ball: 'poke', status: 'none', types: ['normal'], turn: 1 });
    expect(g2Low.chance).toBeGreaterThan(0.98);

    const g3 = computeCatchChance(3, { baseRate: 45, hpPercent: 1, level: 30, ball: 'ultra', status: 'sleep', types: ['water'], turn: 1 });
    expect(g3.chance).toBeGreaterThan(0.5);

    const master = computeCatchChance(4, { baseRate: 3, hpPercent: 100, level: 70, ball: 'master', status: 'none', types: ['dragon'], turn: 1 });
    expect(master.guaranteed).toBe(true);
    expect(master.chance).toBe(1);
  });

  it('handles Gen 5 Dream Ball guarantee, Gen 7 Ultra Beasts, SwSh level cap block & SV badge penalty', () => {
    const g5Dream = computeCatchChance(5, { baseRate: 3, hpPercent: 100, level: 50, ball: 'dream', status: 'none', types: ['psychic'], turn: 1 });
    expect(g5Dream.guaranteed).toBe(true);

    expect(isUltraBeast(793)).toBe(true);
    expect(isUltraBeast(800)).toBe(false);
    const ubBeast = computeCatchChance(7, { baseRate: 45, hpPercent: 50, level: 60, ball: 'beast', status: 'none', types: ['rock'], turn: 1, ultraBeast: true });
    expect(ubBeast.ballText).toBe('×5');

    const swshBlocked = computeCatchChance(8, { baseRate: 190, hpPercent: 50, level: 30, ball: 'ultra', status: 'none', types: ['normal'], turn: 1, badges: 0 }, 'sword-shield');
    expect(swshBlocked.chance).toBe(0);
    expect(swshBlocked.throwLimit).toBe(20);

    const svPenalty = computeCatchChance(9, { baseRate: 120, hpPercent: 50, level: 40, ball: 'ultra', status: 'none', types: ['fire'], turn: 1, badges: 0 });
    expect(svPenalty.penaltyText).toBeDefined();
  });

  it('handles CFRU, Expansion (Run & Bun), and Infinite Fusion custom mechanics', () => {
    const cfruPenalized = computeCatchChance(3, { baseRate: 45, hpPercent: 50, level: 25, ownLevel: 20, ball: 'ultra', status: 'none', types: ['normal'], turn: 1, gameCleared: false }, 'cfru');
    expect(cfruPenalized.penaltyText).toBe('×0.1');

    const expLevel = computeCatchChance(3, { baseRate: 45, hpPercent: 50, level: 10, ownLevel: 25, ball: 'level', status: 'none', types: ['normal'], turn: 1 }, 'expansion');
    expect(expLevel.ballText).toBe('×4');

    const ifFusionBall = computeCatchChance(5, { baseRate: 45, hpPercent: 20, level: 20, ball: 'fusion', isFusion: true, status: 'none', types: ['steel'], turn: 1 }, INFINITE_FUSION_VERSION_GROUP);
    expect(ifFusionBall.ballText).toBe('×3');

    const ifFrostBall = computeCatchChance(5, { baseRate: 45, hpPercent: 50, level: 20, ball: 'frost', status: 'none', types: ['ice'], turn: 1 }, INFINITE_FUSION_VERSION_GROUP);
    expect(ifFrostBall.statusText).toBe('×2.5');
  });

  it('computes Heavy Ball modifiers, Level Ball steps, and missingBalls filtering', () => {
    expect(heavyBallModifier(50)).toBe(-20);
    expect(heavyBallModifier(350)).toBe(30);
    expect(effectiveBaseRate({ baseRate: 10, weight: 50, hpPercent: 100, level: 10, ball: 'heavy', status: 'none', types: ['steel'], turn: 1 })).toBe(1);
    expect(levelBallMultiplier(40, 10)).toBe(8);
    expect(ballHasCondition('repeat', 'emerald')).toBe(true);
    expect(ballHasCondition('park', INFINITE_FUSION_VERSION_GROUP)).toBe(false);
    expect(getBallIdsForGeneration(4, 'heartgold-soulsilver')).toContain('moon');
    expect(getBallIdsForGame(3, 'emerald', ['safari'])).not.toContain('safari');
  });
});
