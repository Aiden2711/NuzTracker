import { fireEvent, render, screen, within } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import { api } from '../api';
import type { BossFight, TrackedPokemon, TypeCoverageResult } from '../types';
import { DamageCalculator } from './DamageCalculator';
import { TeamCoverage } from './TeamCoverage';

const mon = { id: 'm1', speciesId: 260, speciesName: 'Swampert', nickname: 'Mud', level: 36, moves: ['Surf'], form: 0 } as TrackedPokemon;

it('shows individual coverage with a sprite and multiplier on hover and keyboard focus', () => {
  const coverage: TypeCoverageResult = {
    generation: 3,
    defensive: [{
      type: 'Grass', weak4x: 1, weak2x: 0, neutral: 0, resistHalf: 0, resistQuarter: 0, immune: 0,
      netScore: -2, members: [{ pokemonId: mon.id, multiplier: 4 }],
    }],
    offensive: [],
  };
  render(<TeamCoverage coverage={coverage} team={[mon]} />);
  const tile = screen.getByRole('button', { name: /grass/i });
  fireEvent.mouseEnter(tile);
  expect(screen.getByText('Mud')).toBeTruthy();
  expect(screen.getByText('4×')).toBeTruthy();
  expect(screen.getByText('Mud').parentElement?.querySelector('img')?.getAttribute('src')).toContain('260');
  fireEvent.mouseLeave(tile);
  expect(screen.queryByText('Mud')).toBeNull();
  fireEvent.focus(tile);
  expect(screen.getByText('Mud')).toBeTruthy();
  fireEvent.keyDown(tile, { key: 'Escape' });
  expect(screen.queryByText('Mud')).toBeNull();
});

it('filters the learnset and fills the selected move’s power and category', async () => {
  const getMoves = vi.spyOn(api, 'getDamageMoves').mockResolvedValue([
    { name: 'Surf', type: 'water', category: 'special', power: 95 },
    { name: 'Earthquake', type: 'ground', category: 'physical', power: 100 },
  ]);
  try {
    const boss: BossFight = {
      id: 'champion', name: 'Champion', title: 'League', badgeIndex: 9, levelCap: 50,
      team: [{ species: 'Aggron', level: 50, ability: 'Sturdy', item: null, moves: [] }],
    };
    render(<DamageCalculator runId="run" boss={boss} living={[mon]} hideBossMoves={false} />);
    const select = screen.getByLabelText('Move');
    await within(select).findByRole('option', { name: /earthquake/i });
    fireEvent.change(screen.getByRole('searchbox'), { target: { value: 'surf' } });
    expect(within(select).queryByRole('option', { name: /earthquake/i })).toBeNull();
    fireEvent.change(select, { target: { value: 'Surf' } });
    expect((screen.getByLabelText('Base power') as HTMLInputElement).value).toBe('95');
    expect((screen.getByLabelText('Category') as HTMLSelectElement).value).toBe('Special');
  } finally {
    getMoves.mockRestore();
  }
});
