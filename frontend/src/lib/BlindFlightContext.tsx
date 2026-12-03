import { createContext, createElement, useContext, type ReactNode } from 'react';
import type { Ruleset } from '../types';

export type BlindFlightState = {
  active: boolean;
  locked: boolean;
  hideTypes: boolean;
  canRevealCap: (isDefeated: boolean) => boolean;
};

const defaultState: BlindFlightState = {
  active: false,
  locked: false,
  hideTypes: false,
  canRevealCap: () => true,
};

const Ctx = createContext<BlindFlightState>(defaultState);

export function BlindFlightProvider({ ruleset, children }: { ruleset?: Ruleset | null; children: ReactNode }) {
  const active = Boolean(ruleset?.blindFlight);
  const locked = Boolean(ruleset?.blindFlightLocked);
  const hideTypes = active && Boolean(ruleset?.blindFlightHideTypes);

  const value: BlindFlightState = {
    active,
    locked,
    hideTypes,
    canRevealCap: (isDefeated: boolean) => !active || isDefeated,
  };

  return createElement(Ctx.Provider, { value }, children);
}

export function useBlindFlight() {
  return useContext(Ctx);
}
