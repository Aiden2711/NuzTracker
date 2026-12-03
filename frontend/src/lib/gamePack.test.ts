import { describe, expect, it } from 'vitest';
import { buildPackFromText, hasErrors, validateBundle } from './gamePack';

describe('custom game pack builder & validator', () => {
  it('builds a valid bundle from text lines and enforces custom- prefix', () => {
    const bundle = buildPackFromText({
      id: 'kaizo-lite',
      name: 'Kaizo Lite',
      generation: 3,
      dexLimit: 386,
      spriteSet: 'emerald',
      versionGroup: 'emerald',
      routesText: 'Starter (static)\nRoute 101',
      capsText: 'Roxanne @ Rustboro [15] (Stone Badge)',
    });
    expect(bundle.game.id).toBe('custom-kaizo-lite');
    expect(bundle.routes).toHaveLength(2);
    expect(bundle.routes[0].type).toBe('static');
    expect(bundle.levelcaps[0].max_level).toBe(15);

    const issues = validateBundle(bundle, { builtInIds: ['emerald'], custom: true });
    expect(hasErrors(issues)).toBe(false);

    const bad = { ...bundle, game: { ...bundle.game, id: 'emerald' } };
    const badIssues = validateBundle(bad, { builtInIds: ['emerald'], custom: true });
    expect(hasErrors(badIssues)).toBe(true);
  });
});
