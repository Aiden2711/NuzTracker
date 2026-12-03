import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { api } from './api';
import { CompareView } from './components/CompareView';
import { DiffBanner } from './components/DiffBanner';
import { GuidesView } from './components/GuidesView';
import { LifeCounterBar } from './components/LifeCounterBar';
import { PokedexView } from './components/PokedexView';
import type { DiffEvent, Run, TrackedPokemon } from './types';

const makeMon = (id: string, speciesId: number, speciesName: string, status: TrackedPokemon['status'] = 'Dead', level = 20): TrackedPokemon => ({
  id,
  fingerprint: `fp-${id}`,
  speciesId,
  speciesName,
  nickname: speciesName,
  form: 0,
  level,
  currentHp: 0,
  maxHp: 50,
  status,
  boxIndex: null,
  slotIndex: 0,
  metLocationId: 16,
  metLocationName: 'Route 201',
  nature: 'Hardy',
  ability: 'Run Away',
  heldItem: null,
  moves: [],
  ivs: [15, 15, 15, 15, 15, 15],
  evs: [0, 0, 0, 0, 0, 0],
  types: ['Normal'],
  isShiny: false,
  gender: 'Male',
  ball: 'Poké Ball',
  evolutionLineKey: `line:${speciesId}`,
  deathCause: 'Crit',
  deathLocation: 'Route 201',
  diedAt: '2026-12-02T00:00:00Z',
});

const sampleRun: Run = {
  id: 'r1',
  name: 'Pt Run',
  gameVersion: 'Pt',
  gameTitle: 'Pokémon Platinum',
  generation: 4,
  trainerName: 'Lucas',
  badgesCount: 2,
  playTime: '10:00',
  watchedSavePath: null,
  lastSaveHash: null,
  lastSyncedAt: null,
  ruleset: { mode: 'Hardcore', dupesClause: true, shinyClause: true, levelCaps: true, graveyardBoxIndex: null, maxLives: 5 },
  pokemon: [makeMon('d1', 399, 'Bidoof', 'Dead', 10), makeMon('d2', 396, 'Starly', 'Dead', 14)],
  encounters: [],
  diffEvents: [],
  deadOrder: ['d1', 'd2'],
  bossNotes: {},
  createdAt: '',
  updatedAt: '',
};

describe('DiffBanner', () => {
  it('renders unresolved actionable events and forwards death resolution', async () => {
    const onResolve = vi.fn().mockResolvedValue(undefined);
    const events: DiffEvent[] = [
      {
        id: 'ev1',
        eventType: 'FaintDetected',
        message: 'Kippy (Mudkip) dropped to 0 HP in party.',
        pokemonId: 'p1',
        speciesName: 'Mudkip',
        nickname: 'Kippy',
        locationId: 16,
        locationName: 'Route 101',
        isDupe: false,
        requiresAction: true,
        isResolved: false,
        createdAt: new Date().toISOString(),
      },
    ];

    render(<DiffBanner events={events} onResolve={onResolve} />);
    expect(screen.getByText(/Kippy \(Mudkip\) dropped to 0 HP/i)).toBeTruthy();

    const input = screen.getByPlaceholderText(/Cause of death/i);
    fireEvent.change(input, { target: { value: 'Crit Bite' } });
    fireEvent.click(screen.getByRole('button', { name: /Mark Dead/i }));

    expect(onResolve).toHaveBeenCalledWith('ev1', 'mark_dead', 'Crit Bite');
  });
});

describe('LifeCounterBar', () => {
  it('renders remaining lives, dead pokemon over crossed hearts, and reorders', async () => {
    const onSetMaxLives = vi.fn().mockResolvedValue(undefined);
    const onSetDeadOrder = vi.fn().mockResolvedValue(undefined);

    render(<LifeCounterBar run={sampleRun} onSetMaxLives={onSetMaxLives} onSetDeadOrder={onSetDeadOrder} />);
    expect(screen.getByText('3 / 5 Lives Left')).toBeTruthy();
    expect(screen.getByAltText('Bidoof')).toBeTruthy();
    expect(screen.getByAltText('Starly')).toBeTruthy();

    fireEvent.click(screen.getByLabelText('Move Bidoof right'));
    expect(onSetDeadOrder).toHaveBeenCalledWith(['d2', 'd1']);
  });
});

describe('PokedexView', () => {
  it('renders base stats, separate Level-Up/TM selectors, full evo chain, and natures', async () => {
    vi.spyOn(api, 'listSpecies').mockResolvedValue([
      {
        speciesId: 258,
        name: 'Mudkip',
        types: ['Water'],
        baseStats: { hp: 50, atk: 70, def: 50, spA: 50, spD: 50, spe: 40, bst: 310 },
      },
    ]);
    vi.spyOn(api, 'getSpeciesDetail').mockResolvedValue({
      speciesId: 258,
      name: 'Mudkip',
      form: 0,
      gameVersion: 'E',
      generation: 3,
      levelUpGameVersion: 'E',
      levelUpGeneration: 3,
      tmGameVersion: 'SL',
      tmGeneration: 9,
      types: ['Water'],
      abilities: ['Torrent'],
      baseStats: { hp: 50, atk: 70, def: 50, spA: 50, spD: 50, spe: 40, bst: 310 },
      levelUpMoves: [{ level: 1, move: 'Tackle' }, { level: 10, move: 'Water Gun' }],
      tmMoves: ['Ice Beam', 'Surf'],
      evolvesFrom: null,
      evolvesTo: [{ speciesId: 259, speciesName: 'Marshtomp', form: 0, method: 'LevelUp', level: 16, condition: 'Level 16' }],
      evolutionChain: [
        { speciesId: 258, speciesName: 'Mudkip', form: 0, stage: 0, fromSpeciesId: null, condition: 'Base' },
        { speciesId: 259, speciesName: 'Marshtomp', form: 0, stage: 1, fromSpeciesId: 258, condition: 'Level 16' },
      ],
      defensiveMatchups: { Fire: 0.5, Grass: 2 },
    });
    vi.spyOn(api, 'getNatures').mockResolvedValue([
      { name: 'Adamant', increasedStat: 'Atk', decreasedStat: 'SpA', isNeutral: false, summary: '+10% Atk / -10% SpA' },
    ]);

    render(<PokedexView gameVersion="E" />);
    await waitFor(() => expect(screen.getByText('#258 Mudkip')).toBeTruthy());
    expect(screen.getByLabelText('Level-Up Gen')).toBeTruthy();
    expect(screen.getByLabelText('TM / HM Gen')).toBeTruthy();
    expect(screen.getByText('Marshtomp')).toBeTruthy();
    expect(screen.getByText('Water Gun')).toBeTruthy();
    expect(screen.getByText('Ice Beam')).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: /Natures/i }));
    await waitFor(() => expect(screen.getByText('Adamant')).toBeTruthy());
  });
});

describe('CompareView & GuidesView', () => {
  it('renders stat deltas and defensive effectiveness in CompareView', async () => {
    vi.spyOn(api, 'listSpecies').mockResolvedValue([
      { speciesId: 258, name: 'Mudkip', types: ['Water'], baseStats: { hp: 50, atk: 70, def: 50, spA: 50, spD: 50, spe: 40, bst: 310 } },
      { speciesId: 6, name: 'Charizard', types: ['Fire', 'Flying'], baseStats: { hp: 78, atk: 84, def: 78, spA: 109, spD: 85, spe: 100, bst: 534 } },
    ]);
    vi.spyOn(api, 'getSpeciesDetail').mockImplementation(async (id) => ({
      speciesId: id,
      name: id === 399 ? 'Bidoof' : 'Starly',
      form: 0,
      gameVersion: 'Pt',
      generation: 4,
      levelUpGameVersion: 'Pt',
      levelUpGeneration: 4,
      tmGameVersion: 'Pt',
      tmGeneration: 4,
      types: id === 399 ? ['Normal'] : ['Normal', 'Flying'],
      abilities: ['Simple'],
      baseStats: id === 399
        ? { hp: 59, atk: 45, def: 40, spA: 35, spD: 40, spe: 31, bst: 250 }
        : { hp: 40, atk: 55, def: 30, spA: 30, spD: 30, spe: 60, bst: 245 },
      levelUpMoves: [],
      tmMoves: [],
      evolvesFrom: null,
      evolvesTo: [],
      evolutionChain: [],
      defensiveMatchups: { Rock: id === 399 ? 1 : 2 },
    }));

    render(<CompareView run={sampleRun} />);
    await waitFor(() => {
      expect(screen.getByText('+19')).toBeTruthy();
      expect(screen.getAllByRole('option', { name: /Mudkip/i }).length).toBeGreaterThan(0);
    });

    fireEvent.click(screen.getByRole('button', { name: /Add Pokémon/i }));
    await waitFor(() => expect(screen.getByText('Pokémon 3')).toBeTruthy());

    fireEvent.click(screen.getByLabelText('Remove Pokémon 3'));
    expect(screen.queryByText('Pokémon 3')).toBeNull();
  });

  it('filters HM / MO items in GuidesView', async () => {
    vi.spyOn(api, 'getGuides').mockResolvedValue({
      hasPack: true,
      gameTitle: 'Pokémon Platinum',
      guides: [
        { category: 'HM / MO', name: 'HM03 Surf', location: 'Celestic Town', notes: 'From Cynthia grandmother' },
        { category: 'Held Item', name: 'Exp. Share', location: 'Eterna Gate', notes: '35+ seen' },
      ],
    });

    render(<GuidesView run={sampleRun} />);
    await waitFor(() => expect(screen.getByText('HM03 Surf')).toBeTruthy());
    fireEvent.click(screen.getByRole('button', { name: 'HM / MO' }));
    expect(screen.queryByText('Exp. Share')).toBeNull();
  });
});
