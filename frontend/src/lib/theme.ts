import { createContext, createElement, useContext, useEffect, useState, type ReactNode } from 'react';

export const THEME_STORAGE_KEY = 'nuztracker:theme';
export const SHELL_COLOR_KEY = 'nuztracker:shellColor';
export const UI_SCALE_KEY = 'nuztracker:uiScale';

export const THEMES = ['dark', 'light', 'system'] as const;
export type ThemeMode = (typeof THEMES)[number];

export const SHELL_COLORS = ['green', 'red', 'blue', 'yellow'] as const;
export type ShellColor = (typeof SHELL_COLORS)[number];
export const SHELL_HEX: Record<ShellColor, string> = {
  green: '#0f3d30',
  red: '#b8101b',
  blue: '#1e3a8a',
  yellow: '#ffcb05',
};

export const UI_SCALE_STEPS = ['87.5%', '93.75%', '100%', '112.5%', '125%'] as const;
export const UI_SCALE_DEFAULT = 2;

export function parseShellColor(v: unknown): ShellColor {
  return SHELL_COLORS.includes(v as ShellColor) ? (v as ShellColor) : 'green';
}

export function clampScaleIndex(v: unknown): number {
  return typeof v === 'number' && Number.isInteger(v) && v >= 0 && v < UI_SCALE_STEPS.length ? v : UI_SCALE_DEFAULT;
}

export function applyAppearance(theme: ThemeMode, shell: ShellColor, scaleIdx: number) {
  const root = document.documentElement;
  const prefersDark = typeof window !== 'undefined' && typeof window.matchMedia === 'function'
    ? window.matchMedia('(prefers-color-scheme: dark)').matches
    : true;
  const isDark = theme === 'dark' || (theme === 'system' && prefersDark);
  root.classList.toggle('dark', isDark);
  root.classList.toggle('light', !isDark);
  root.style.colorScheme = isDark ? 'dark' : 'light';

  if (shell === 'green') root.removeAttribute('data-shell');
  else root.setAttribute('data-shell', shell);

  root.style.fontSize = UI_SCALE_STEPS[clampScaleIndex(scaleIdx)];
}

type ThemeCtx = {
  theme: ThemeMode;
  setTheme: (m: ThemeMode) => void;
  shellColor: ShellColor;
  setShellColor: (c: ShellColor) => void;
  scaleIndex: number;
  setScaleIndex: (idx: number) => void;
};

const Ctx = createContext<ThemeCtx>({
  theme: 'dark',
  setTheme: () => {},
  shellColor: 'green',
  setShellColor: () => {},
  scaleIndex: UI_SCALE_DEFAULT,
  setScaleIndex: () => {},
});

function readStored<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}

export function ThemeProvider({ children }: { children: ReactNode }) {
  const [theme, setThemeState] = useState<ThemeMode>(() => {
    const t = readStored<string>(THEME_STORAGE_KEY, 'dark');
    return THEMES.includes(t as ThemeMode) ? (t as ThemeMode) : 'dark';
  });
  const [shellColor, setShellState] = useState<ShellColor>(() => parseShellColor(readStored(SHELL_COLOR_KEY, 'green')));
  const [scaleIndex, setScaleState] = useState<number>(() => clampScaleIndex(readStored(UI_SCALE_KEY, UI_SCALE_DEFAULT)));

  useEffect(() => {
    applyAppearance(theme, shellColor, scaleIndex);
  }, [theme, shellColor, scaleIndex]);

  const setTheme = (next: ThemeMode) => {
    setThemeState(next);
    try { localStorage.setItem(THEME_STORAGE_KEY, JSON.stringify(next)); } catch { /* ignore */ }
  };

  const setShellColor = (next: ShellColor) => {
    setShellState(next);
    try { localStorage.setItem(SHELL_COLOR_KEY, JSON.stringify(next)); } catch { /* ignore */ }
  };

  const setScaleIndex = (idx: number) => {
    const clamped = clampScaleIndex(idx);
    setScaleState(clamped);
    try { localStorage.setItem(UI_SCALE_KEY, JSON.stringify(clamped)); } catch { /* ignore */ }
  };

  return createElement(
    Ctx.Provider,
    { value: { theme, setTheme, shellColor, setShellColor, scaleIndex, setScaleIndex } },
    children,
  );
}

export function useThemePreferences() {
  return useContext(Ctx);
}
