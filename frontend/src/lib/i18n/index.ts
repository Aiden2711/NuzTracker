import { createContext, createElement, useContext, useState, type ReactNode } from 'react';

export const LANGS = ['en', 'de', 'fr', 'es', 'it'] as const;
export type Lang = (typeof LANGS)[number];

export const LANG_LABELS: Record<Lang, string> = {
  en: 'English',
  de: 'Deutsch',
  fr: 'Français',
  es: 'Español',
  it: 'Italiano',
};

export const LANG_STORAGE_KEY = 'nuztracker:lang';

export function isLang(v: unknown): v is Lang {
  return typeof v === 'string' && (LANGS as readonly string[]).includes(v);
}

export function getInitialLang(): Lang {
  try {
    const stored = localStorage.getItem(LANG_STORAGE_KEY);
    if (isLang(stored)) return stored;
    const nav = navigator.language?.slice(0, 2).toLowerCase();
    if (isLang(nav)) return nav;
  } catch {
    // ignore blocked storage
  }
  return 'en';
}

export const TYPE_LABELS: Record<Lang, Record<string, string>> = {
  en: {
    normal: 'Normal', fire: 'Fire', water: 'Water', electric: 'Electric', grass: 'Grass', ice: 'Ice',
    fighting: 'Fighting', poison: 'Poison', ground: 'Ground', flying: 'Flying', psychic: 'Psychic', bug: 'Bug',
    rock: 'Rock', ghost: 'Ghost', dragon: 'Dragon', dark: 'Dark', steel: 'Steel', fairy: 'Fairy', unknown: '???',
  },
  de: {
    normal: 'Normal', fire: 'Feuer', water: 'Wasser', electric: 'Elektro', grass: 'Pflanze', ice: 'Eis',
    fighting: 'Kampf', poison: 'Gift', ground: 'Boden', flying: 'Flug', psychic: 'Psycho', bug: 'Käfer',
    rock: 'Gestein', ghost: 'Geist', dragon: 'Drache', dark: 'Unlicht', steel: 'Stahl', fairy: 'Fee', unknown: '???',
  },
  fr: {
    normal: 'Normal', fire: 'Feu', water: 'Eau', electric: 'Électrik', grass: 'Plante', ice: 'Glace',
    fighting: 'Combat', poison: 'Poison', ground: 'Sol', flying: 'Vol', psychic: 'Psy', bug: 'Insecte',
    rock: 'Roche', ghost: 'Spectre', dragon: 'Dragon', dark: 'Ténèbres', steel: 'Acier', fairy: 'Fée', unknown: '???',
  },
  es: {
    normal: 'Normal', fire: 'Fuego', water: 'Agua', electric: 'Eléctrico', grass: 'Planta', ice: 'Hielo',
    fighting: 'Lucha', poison: 'Veneno', ground: 'Tierra', flying: 'Volador', psychic: 'Psíquico', bug: 'Bicho',
    rock: 'Roca', ghost: 'Fantasma', dragon: 'Dragón', dark: 'Siniestro', steel: 'Acero', fairy: 'Hada', unknown: '???',
  },
  it: {
    normal: 'Normale', fire: 'Fuoco', water: 'Acqua', electric: 'Elettro', grass: 'Erba', ice: 'Ghiaccio',
    fighting: 'Lotta', poison: 'Veleno', ground: 'Terra', flying: 'Volante', psychic: 'Psico', bug: 'Coleottero',
    rock: 'Roccia', ghost: 'Spettro', dragon: 'Drago', dark: 'Buio', steel: 'Acciaio', fairy: 'Folletto', unknown: '???',
  },
};

export const TYPE_COLORS: Record<string, string> = {
  normal: '#A8A878', fire: '#F08030', water: '#6890F0', electric: '#F8D030', grass: '#78C850', ice: '#98D8D8',
  fighting: '#C03028', poison: '#A040A0', ground: '#E0C068', flying: '#A890F0', psychic: '#F85888', bug: '#A8B820',
  rock: '#B8A038', ghost: '#705898', dragon: '#7038F8', dark: '#705848', steel: '#B8B8D0', fairy: '#EE99AC',
  unknown: '#68A090',
};

function relativeLuminance(hex: string): number {
  const ch = (offset: number) => {
    const c = parseInt(hex.slice(offset, offset + 2), 16) / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * ch(1) + 0.7152 * ch(3) + 0.0722 * ch(5);
}

export function contrastRatio(a: string, b: string): number {
  const [hi, lo] = [relativeLuminance(a), relativeLuminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

export function typeChipStyle(type: string): { backgroundColor: string; color: string } {
  const backgroundColor = TYPE_COLORS[type.toLowerCase()] ?? '#666666';
  const color = contrastRatio(backgroundColor, '#ffffff') >= 4.5 ? '#ffffff' : '#18181b';
  return { backgroundColor, color };
}

export function locName(names: Record<string, string> | null | undefined, lang: Lang, fallback = ''): string {
  if (!names) return fallback;
  return names[lang] || names.en || names.de || Object.values(names)[0] || fallback;
}

const en = {
  nav: {
    home: 'Home', party: 'Party', encounters: 'Encounters', box: 'Box & Graveyard',
    battle: 'Battle & Catch', journey: 'Journey', strategy: 'Matchup & Calc',
    pokedex: 'Pokédex', tms: 'TMs & Tutors', compare: 'Compare', guides: 'Guides',
    rules: 'Rules', stats: 'Stats', settings: 'Settings',
  },
  header: {
    badges: 'Badges', cap: 'Cap', won: 'Won', lost: 'Lost', active: 'Active',
    lives: 'Lives', dead: 'Dead', party: 'Party', noRun: 'No active run',
    newRun: 'New Run', blindFlight: 'Blind Flight', blindLocked: 'Locked in Rules',
    saveWatcher: 'Save File', importSave: 'Import Save',
  },
  common: {
    save: 'Save', cancel: 'Cancel', delete: 'Delete', close: 'Close',
    search: 'Search…', loading: 'Loading…', edit: 'Edit', add: 'Add',
    confirm: 'Confirm', dismiss: 'Dismiss', reset: 'Reset', copy: 'Copy',
    copied: 'Copied!', export: 'Export', import: 'Import', none: 'None',
    machineTranslatedNotice: 'Community/machine translation — official Pokémon names remain authentic.',
    showdownExport: 'Export Showdown',
  },
  home: {
    title: 'Your Nuzlocke Runs',
    subtitle: 'Manage active journeys, import save files or start from 49+ official games & ROM hacks.',
    hallOfFame: 'Hall of Fame Seal',
    lostStamp: 'Run Lost',
    continueRun: 'Open Run',
    finishWon: 'Mark Won',
    finishLost: 'Mark Lost',
    reopenRun: 'Reopen Run',
    evolutionItems: 'Evolution Items Needed',
    noEvoItems: 'No item-based evolutions queued for living Pokémon.',
    recentEvents: 'Recent Journey Events',
  },
  fusion: {
    title: 'Fuse Pokémon',
    head: 'Head (contributes primary type & HP / Sp.Atk / Sp.Def)',
    body: 'Body (contributes secondary type & Atk / Def / Speed)',
    fuseBtn: 'Fuse', swapBtn: 'Swap Head/Body', splitBtn: 'Split Fusion',
    consumeBody: 'Remove body Pokémon from available box after fusing',
    predictedStats: 'Predicted Fused Stats',
  },
  battle: {
    title: 'Battle Scout & Catch Calculator',
    scoutTitle: 'Type Effectiveness & Threat Scout',
    calcTitle: 'Catch Rate Calculator',
    liveFollow: 'Live Emulator Target',
    selfDestructWarning: 'Self-Destruct / Explosion risk!',
    hpPct: 'Target HP %', wildLevel: 'Wild Level', ownLevel: 'Your Level',
    turn: 'Turn', status: 'Status', ball: 'Poké Ball',
    conditionMet: 'Ball condition met (night, water, repeat, etc.)',
    lastBall: 'Last ball in bag (Critical Capture)', dexOwned: 'Dex Species Caught',
    badges: 'Badges Held', gameCleared: 'League Cleared (postgame)',
    chancePerThrow: 'Per-throw chance', guaranteed: 'Guaranteed!',
    throws90: 'Throws for 90%', throws99: 'Throws for 99%',
  },
  journey: {
    title: 'Boss Journey & Route Trainers',
    defeated: 'Defeated', markDefeated: 'Mark Defeated', unmark: 'Unmark',
    nextCap: 'Next Cap', teamDistance: 'Level Cap Distance',
    bosses: 'Level-Cap Fights', trainers: 'Route Trainers',
  },
  tms: {
    title: 'Reverse TM / HM / Tutor Lookup',
    searchMove: 'Search a move (TM, HM, or Move Tutor)…',
    learnersTitle: 'Compatible Living Pokémon',
    noLearners: 'No living party or boxed Pokémon learn this move in your current run pack.',
  },
  rules: {
    title: 'Ruleset, Presets & House Rules',
    mode: 'Mode', presets: 'Rule Presets', savePreset: 'Save Current as Preset',
    houseRules: 'House Rules (Markdown)', preview: 'Preview', edit: 'Edit',
    blindFlightTitle: 'Blind Flight',
    blindFlightDesc: 'Hide unreached boss teams, move spoilers, and future encounters.',
    blindFlightLock: 'Lock Blind Flight',
    blindFlightHideTypes: 'Also hide opponent types in Blind Flight',
    randomizerTitle: 'Randomizer & Evolution Toggles',
    impossibleEvos: 'Fix Impossible Evolutions (trade → level)',
    easierEvos: 'Easier Evolutions', removeTimeEvos: 'Remove Time/Happiness Conditions',
    fuseEverything: 'Infinite Fusion: Fuse Everything Mode',
    capDistance: 'Team Cap Distance (+levels)', includeKanto: 'Include Kanto Postgame',
    exportEncounterOrder: 'Export Encounter Order',
  },
  settings: {
    title: 'Preferences, Auto-Tracking, Stream Overlay & Backup',
    appearance: 'Appearance', theme: 'Theme', themeLight: 'Light', themeDark: 'Dark', themeSystem: 'System',
    shellColor: 'Shell Color', uiScale: 'UI Scale', language: 'Language',
    autoTracking: 'Emulator RAM Auto-Tracking (Gen 3 & 4)',
    overlay: 'OBS Stream Overlay Builder',
    customPacks: 'Custom Game Packs (JSON)',
    backup: 'Full SQLite / JSON Backup',
  },
  stats: {
    title: 'Run Statistics & Timeline',
    caught: 'Caught', missed: 'Missed / Fled', deaths: 'Deaths', catchRate: 'Catch Rate',
    segments: 'Progress by Boss Segment', hallOfFame: 'Hall of Fame & Defeated Bosses',
    timeline: 'Run Event Timeline',
  },
};

type Dict = typeof en;

const de: Dict = {
  nav: {
    home: 'Start', party: 'Team', encounters: 'Encounter', box: 'Box & Friedhof',
    battle: 'Kampf & Fang', journey: 'Reise', strategy: 'Matchup & Rechner',
    pokedex: 'Pokédex', tms: 'TMs & Tutoren', compare: 'Vergleich', guides: 'Guides',
    rules: 'Regeln', stats: 'Statistik', settings: 'Einstellungen',
  },
  header: {
    badges: 'Orden', cap: 'Cap', won: 'Gewonnen', lost: 'Verloren', active: 'Aktiv',
    lives: 'Leben', dead: 'Tot', party: 'Team', noRun: 'Kein aktiver Run',
    newRun: 'Neuer Run', blindFlight: 'Blindflug', blindLocked: 'In Regeln gesperrt',
    saveWatcher: 'Savegame', importSave: 'Save importieren',
  },
  common: {
    save: 'Speichern', cancel: 'Abbrechen', delete: 'Löschen', close: 'Schließen',
    search: 'Suchen…', loading: 'Lädt…', edit: 'Bearbeiten', add: 'Hinzufügen',
    confirm: 'Bestätigen', dismiss: 'Verwerfen', reset: 'Zurücksetzen', copy: 'Kopieren',
    copied: 'Kopiert!', export: 'Exportieren', import: 'Importieren', none: 'Keine',
    machineTranslatedNotice: 'Maschinelle/Community-Übersetzung — offizielle Pokémon-Namen bleiben erhalten.',
    showdownExport: 'Showdown-Export',
  },
  home: {
    title: 'Deine Nuzlocke-Runs',
    subtitle: 'Verwalte aktive Runs, importiere Spielstände oder starte aus über 49 Spielen & ROM-Hacks.',
    hallOfFame: 'Ruhmeshalle',
    lostStamp: 'Run verloren',
    continueRun: 'Run öffnen',
    finishWon: 'Gewonnen markieren',
    finishLost: 'Verloren markieren',
    reopenRun: 'Wieder öffnen',
    evolutionItems: 'Benötigte Entwicklungs-Items',
    noEvoItems: 'Keine Item-Entwicklungen für lebende Pokémon offen.',
    recentEvents: 'Letzte Ereignisse',
  },
  fusion: {
    title: 'Pokémon fusionieren',
    head: 'Kopf (Ersttyp & KP / Sp.-A. / Sp.-V.)',
    body: 'Körper (Zweittyp & Ang. / Vert. / Init.)',
    fuseBtn: 'Fusionieren', swapBtn: 'Kopf/Körper tauschen', splitBtn: 'Fusion trennen',
    consumeBody: 'Körper-Pokémon nach der Fusion aus der Box entfernen',
    predictedStats: 'Berechnete Fusions-Werte',
  },
  battle: {
    title: 'Kampf-Scout & Fangrechner',
    scoutTitle: 'Typ-Effektivität & Gefahren-Scout',
    calcTitle: 'Fangraten-Rechner',
    liveFollow: 'Live-Emulator-Ziel',
    selfDestructWarning: 'Finale / Explosion möglich!',
    hpPct: 'Ziel-KP %', wildLevel: 'Wild-Level', ownLevel: 'Eigenes Level',
    turn: 'Runde', status: 'Status', ball: 'Pokéball',
    conditionMet: 'Ball-Bedingung erfüllt (Nacht, Wasser, etc.)',
    lastBall: 'Letzter Ball im Beutel (Volltreffer-Fang)', dexOwned: 'Gefangene Dex-Arten',
    badges: 'Orden', gameCleared: 'Liga besiegt',
    chancePerThrow: 'Chance pro Wurf', guaranteed: 'Garantiert!',
    throws90: 'Würfe für 90 %', throws99: 'Würfe für 99 %',
  },
  journey: {
    title: 'Boss-Reise & Routen-Trainer',
    defeated: 'Besiegt', markDefeated: 'Als besiegt markieren', unmark: 'Zurücknehmen',
    nextCap: 'Nächstes Cap', teamDistance: 'Level-Cap-Abstand',
    bosses: 'Level-Cap-Kämpfe', trainers: 'Routen-Trainer',
  },
  tms: {
    title: 'TM / VM / Tutor-Rückwärtssuche',
    searchMove: 'Attacke suchen (TM, VM oder Tutor)…',
    learnersTitle: 'Lernfähige lebende Pokémon',
    noLearners: 'Kein lebendes Pokémon im Team oder in der Box lernt diese Attacke.',
  },
  rules: {
    title: 'Regelsatz, Vorlagen & Hausregeln',
    mode: 'Modus', presets: 'Regel-Vorlagen', savePreset: 'Als Vorlage speichern',
    houseRules: 'Hausregeln (Markdown)', preview: 'Vorschau', edit: 'Bearbeiten',
    blindFlightTitle: 'Blindflug',
    blindFlightDesc: 'Unbekannte Bosse, Attacken-Spoiler und künftige Encounter ausblenden.',
    blindFlightLock: 'Blindflug sperren',
    blindFlightHideTypes: 'Gegner-Typen im Blindflug verbergen',
    randomizerTitle: 'Randomizer & Entwicklungen',
    impossibleEvos: 'Unmögliche Entwicklungen beheben',
    easierEvos: 'Leichtere Entwicklungen', removeTimeEvos: 'Zeit/Zuneigung entfernen',
    fuseEverything: 'Infinite Fusion: Alles fusionierbar',
    capDistance: 'Team-Cap-Abstand (+Level)', includeKanto: 'Kanto-Postgame einbeziehen',
    exportEncounterOrder: 'Encounter-Reihenfolge exportieren',
  },
  settings: {
    title: 'Darstellung, Auto-Tracking, Stream-Overlay & Backup',
    appearance: 'Darstellung', theme: 'Design', themeLight: 'Hell', themeDark: 'Dunkel', themeSystem: 'System',
    shellColor: 'Leistenfarbe', uiScale: 'UI-Größe', language: 'Sprache',
    autoTracking: 'Emulator-RAM-Auto-Tracking (Gen 3 & 4)',
    overlay: 'OBS-Stream-Overlay',
    customPacks: 'Eigene Spiel-Packs (JSON)',
    backup: 'Vollständiges JSON-Backup',
  },
  stats: {
    title: 'Run-Statistik & Zeitverlauf',
    caught: 'Gefangen', missed: 'Verpasst / Geflohen', deaths: 'Verluste', catchRate: 'Fangquote',
    segments: 'Verlauf nach Boss-Abschnitt', hallOfFame: 'Ruhmeshalle & Bosse',
    timeline: 'Ereignis-Verlauf',
  },
};

const fr: Dict = {
  ...en,
  nav: {
    home: 'Accueil', party: 'Équipe', encounters: 'Rencontres', box: 'PC & Cimetière',
    battle: 'Combat & Capture', journey: 'Parcours', strategy: 'Stratégie & Calc',
    pokedex: 'Pokédex', tms: 'CT / CS / Tuteurs', compare: 'Comparer', guides: 'Guides',
    rules: 'Règles', stats: 'Stats', settings: 'Paramètres',
  },
  header: { ...en.header, badges: 'Badges', cap: 'Cap', won: 'Gagné', lost: 'Perdu', active: 'Actif', lives: 'Vies', dead: 'K.O.', party: 'Équipe', newRun: 'Nouvelle Run', blindFlight: 'Vol à l’aveugle' },
  common: { ...en.common, save: 'Enregistrer', cancel: 'Annuler', delete: 'Supprimer', close: 'Fermer', search: 'Rechercher…', copy: 'Copier', copied: 'Copié !' },
  stats: { ...en.stats, title: 'Statistiques & Chronologie', caught: 'Capturés', missed: 'Ratés', deaths: 'Pertes', catchRate: 'Taux' },
};

const es: Dict = {
  ...en,
  nav: {
    home: 'Inicio', party: 'Equipo', encounters: 'Encuentros', box: 'PC y Cementerio',
    battle: 'Combate y Captura', journey: 'Viaje', strategy: 'Estrategia y Calc',
    pokedex: 'Pokédex', tms: 'MT / MO / Tutores', compare: 'Comparar', guides: 'Guías',
    rules: 'Reglas', stats: 'Estadísticas', settings: 'Ajustes',
  },
  header: { ...en.header, badges: 'Medallas', cap: 'Tope', won: 'Ganada', lost: 'Perdida', active: 'Activa', lives: 'Vidas', dead: 'Debilitados', party: 'Equipo', newRun: 'Nueva Run', blindFlight: 'Vuelo a ciegas' },
  common: { ...en.common, save: 'Guardar', cancel: 'Cancelar', delete: 'Eliminar', close: 'Cerrar', search: 'Buscar…', copy: 'Copiar', copied: '¡Copiado!' },
  stats: { ...en.stats, title: 'Estadísticas y Línea Temporal', caught: 'Capturados', missed: 'Fallidos', deaths: 'Bajas', catchRate: 'Ratio' },
};

const it: Dict = {
  ...en,
  nav: {
    home: 'Home', party: 'Squadra', encounters: 'Incontri', box: 'Box e Cimitero',
    battle: 'Lotta & Cattura', journey: 'Viaggio', strategy: 'Strategia & Calc',
    pokedex: 'Pokédex', tms: 'MT / MN / Esperti', compare: 'Confronta', guides: 'Guide',
    rules: 'Regole', stats: 'Statistiche', settings: 'Impostazioni',
  },
  header: { ...en.header, badges: 'Medaglie', cap: 'Cap', won: 'Vinta', lost: 'Persa', active: 'Attiva', lives: 'Vite', dead: 'Caduti', party: 'Squadra', newRun: 'Nuova Run', blindFlight: 'Volo alla cieca' },
  common: { ...en.common, save: 'Salva', cancel: 'Annulla', delete: 'Elimina', close: 'Chiudi', search: 'Cerca…', copy: 'Copia', copied: 'Copiato!' },
  stats: { ...en.stats, title: 'Statistiche & Cronologia', caught: 'Catturati', missed: 'Persi', deaths: 'Caduti', catchRate: 'Tasso' },
};

const DICTS: Record<Lang, Dict> = { en, de, fr, es, it };

type I18nCtx = {
  lang: Lang;
  setLang: (lang: Lang) => void;
  t: Dict;
};

const Ctx = createContext<I18nCtx>({ lang: 'en', setLang: () => {}, t: en });

export function I18nProvider({ children }: { children: ReactNode }) {
  const [lang, setLangState] = useState<Lang>(() => getInitialLang());

  const setLang = (next: Lang) => {
    setLangState(next);
    try {
      localStorage.setItem(LANG_STORAGE_KEY, next);
      document.documentElement.lang = next;
    } catch {
      // ignore
    }
  };

  return createElement(Ctx.Provider, { value: { lang, setLang, t: DICTS[lang] } }, children);
}

export function useI18n() {
  return useContext(Ctx);
}
