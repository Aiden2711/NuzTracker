import { describe, expect, it } from 'vitest';
import { overlayQuery, parseOverlayView } from './overlay';

describe('overlay URL view parser', () => {
  it('parses widgets, layout, and clamped scale percentages', () => {
    const parsed = parseOverlayView(new URLSearchParams('w=team,badges&layout=column&scale=150'));
    expect(parsed.widgets).toEqual(['team', 'badges']);
    expect(parsed.layout).toBe('column');
    expect(parsed.scale).toBe(1.5);

    const invalid = parseOverlayView(new URLSearchParams('w=bogus&layout=grid&scale=999'));
    expect(invalid.widgets.length).toBeGreaterThan(1);
    expect(invalid.layout).toBe('row');
    expect(invalid.scale).toBe(1);
  });

  it('serializes minimal query strings omitting defaults', () => {
    const qDefault = overlayQuery(parseOverlayView(new URLSearchParams('')));
    expect(qDefault).toBe('');

    const qCustom = overlayQuery({ widgets: ['team', 'counters'], layout: 'column', scale: 1.2 });
    expect(qCustom).toBe('?w=team,counters&layout=column&scale=120');
  });
});
