import { render, screen, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { api } from '../api';
import { BlindFlightProvider, useBlindFlight } from '../lib/BlindFlightContext';
import { I18nProvider, useI18n } from '../lib/i18n';
import type { ReferenceBundle, Run } from '../types';
import { BattleCatchView } from './BattleCatchView';
import { OverlayPage } from './OverlayPage';
import { SafeMarkdown } from './SafeMarkdown';

describe('SafeMarkdown, I18n, BlindFlight, OverlayPage & BattleCatchView', () => {
  it('renders SafeMarkdown lists and bold formatting safely without raw HTML injection', () => {
    render(<SafeMarkdown markdown={'## House Rules\n- **Set** battle style\n- <script>alert(1)</script>'} />);
    expect(screen.getByText('House Rules')).toBeTruthy();
    expect(screen.getByText('Set')).toBeTruthy();
    expect(screen.getByText('<script>alert(1)</script>')).toBeTruthy();
  });

  it('provides I18n translations and BlindFlight masking state', () => {
    function Probe() {
      const { t } = useI18n();
      const bf = useBlindFlight();
      return (
        <div>
          <span>{t.nav.battle}</span>
          <span>{bf.canRevealCap(false) ? 'visible' : 'hidden'}</span>
        </div>
      );
    }

    render(
      <I18nProvider>
        <BlindFlightProvider ruleset={{ mode: 'Hardcore', dupesClause: true, shinyClause: true, levelCaps: true, blindFlight: true, graveyardBoxIndex: null }}>
          <Probe />
        </BlindFlightProvider>
      </I18nProvider>,
    );
    expect(screen.getByText('hidden')).toBeTruthy();
  });

  it('renders OverlayPage from /api/overlay/{key}', async () => {
    vi.spyOn(api, 'getOverlay').mockResolvedValue({
      name: 'Emerald OBS',
      gameTitle: 'Pokémon Emerald',
      packId: 'emerald',
      spriteSet: 'emerald',
      generation: 3,
      outcome: 'Active',
      badgesCount: 3,
      badges: [],
      attempt: 2,
      best: 5,
      team: [],
      graveyard: [],
      counters: { caught: 7, missed: 1, dead: 0, living: 7, maxLives: 10, remainingLives: 10 },
      updatedAt: '',
    });

    // Stub EventSource globally for jsdom
    (globalThis as unknown as { EventSource: unknown }).EventSource = class {
      onmessage = null;
      onerror = null;
      close() {}
    };

    render(<OverlayPage overlayKey="abc123" />);
    await waitFor(() => expect(screen.getByText('Emerald OBS')).toBeTruthy());
    expect(screen.getByText('Run 2 / Best 5')).toBeTruthy();
    expect(screen.getByText('Caught 7')).toBeTruthy();
  });

  it('computes live catch probability & Self-Destruct warning in BattleCatchView', () => {
    const bundle: ReferenceBundle = {
      game: {
        id: 'emerald',
        sort: 1,
        kind: 'official',
        generation: 3,
        dataGeneration: 3,
        dexLimit: 386,
        spriteSet: 'emerald',
        versionGroup: 'emerald',
        missingBalls: [],
        regionalForms: false,
        speciesAllowlist: false,
        names: { en: 'Emerald' },
        gameVersion: 'E',
        evolutionOverrideCategories: [],
        hasEncounters: true,
        hasTrainers: true,
        hasLocations: true,
        isCustom: false,
      },
      dataGeneration: 3,
      routes: [],
      levelCaps: [],
      encounters: {},
      trainers: {},
      locations: {},
      pokemon: [
        {
          id: 100,
          names: { en: 'Voltorb', de: 'Voltobal' },
          types: ['electric'],
          family_id: 100,
          stats: { KP: 40, 'Ang.': 30, 'Vert.': 50, 'Sp.-A.': 55, 'Sp.-V.': 55, 'Init.': 100, Summe: 330 },
          legendary: false,
        },
      ],
      evolutions: [],
      catchRates: { '100': 190 },
      moves: {},
      tmCompat: {},
      items: {},
      abilities: {},
      natures: {},
      effectiveness: { Elektro: { Boden: 2 } },
    };
    const run: Run = {
      id: 'r1',
      name: 'Em',
      gameVersion: 'E',
      gameTitle: 'Emerald',
      generation: 3,
      trainerName: 'Brendan',
      badgesCount: 1,
      playTime: '1:00',
      watchedSavePath: null,
      lastSaveHash: null,
      lastSyncedAt: null,
      ruleset: { mode: 'Hardcore', dupesClause: true, shinyClause: true, levelCaps: true, graveyardBoxIndex: null },
      pokemon: [],
      encounters: [],
      diffEvents: [],
      deadOrder: [],
      bossNotes: {},
      createdAt: '',
      updatedAt: '',
    };

    render(<BattleCatchView run={run} bundle={bundle} liveOpponent={null} />);
    expect(screen.getByText(/Self-Destruct \/ Explosion risk/i)).toBeTruthy();
    expect(screen.getByText(/Catch Rate Calculator/i)).toBeTruthy();
  });
});
