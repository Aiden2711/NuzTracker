export const SPRITE_SET_IDS = [
  'red-blue',
  'crystal',
  'emerald',
  'firered-leafgreen',
  'platinum',
  'heartgold-soulsilver',
  'black-white',
  'modern',
] as const;

export const PACK_KINDS = ['official', 'romhack', 'fangame'] as const;
export const CUSTOM_PACK_PREFIX = 'custom-';
export const BUNDLE_FORMAT = 'lockstep-game-pack';

export type PackFile =
  | 'bundle'
  | 'game'
  | 'routes'
  | 'levelcaps'
  | 'evolution-overrides'
  | 'encounters'
  | 'trainers'
  | 'locations';

export type PackIssue = {
  level: 'error' | 'warning';
  file: PackFile;
  at: string;
  message: string;
};

export type GamePackBundle = {
  format: typeof BUNDLE_FORMAT;
  version: 1;
  game: Record<string, unknown>;
  routes: Record<string, unknown>[];
  levelcaps: Record<string, unknown>[];
  evolutionOverrides?: Record<string, unknown>[];
  encounters?: Record<string, unknown>;
  trainers?: Record<string, unknown>;
};

const isObj = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v);
const isInt = (v: unknown): v is number => typeof v === 'number' && Number.isInteger(v);
const isNonEmpty = (v: unknown): v is string => typeof v === 'string' && v.trim().length > 0;

export function isCustomPackId(id: string): boolean {
  return id.startsWith(CUSTOM_PACK_PREFIX);
}

export function validateBundle(
  bundle: unknown,
  opts: { maxDexId?: number; builtInIds?: readonly string[]; custom?: boolean } = {},
): PackIssue[] {
  const maxDex = opts.maxDexId ?? 1025;
  const issues: PackIssue[] = [];
  const error = (file: PackFile, at: string, message: string) =>
    issues.push({ level: 'error', file, at, message });
  const warn = (file: PackFile, at: string, message: string) =>
    issues.push({ level: 'warning', file, at, message });

  if (!isObj(bundle) || bundle.format !== BUNDLE_FORMAT) {
    error('bundle', 'format', `Expected "format": "${BUNDLE_FORMAT}".`);
    return issues;
  }
  if (bundle.version !== 1) {
    error('bundle', 'version', 'Supported bundle version is 1.');
  }

  const game = bundle.game;
  if (!isObj(game)) {
    error('game', '', 'Game metadata must be an object.');
  } else {
    const id = game.id;
    if (typeof id !== 'string' || !/^[a-z0-9]+(-[a-z0-9]+)*$/.test(id)) {
      error('game', 'id', 'id must be lowercase letters, digits and dashes.');
    } else {
      if (opts.custom !== false && !id.startsWith(CUSTOM_PACK_PREFIX)) {
        error('game', 'id', `Must start with "${CUSTOM_PACK_PREFIX}" (e.g. "${CUSTOM_PACK_PREFIX}${id}").`);
      }
      if (opts.builtInIds?.includes(id)) {
        error('game', 'id', `"${id}" collides with a built-in pack.`);
      }
    }
    if (!isInt(game.generation) || game.generation < 1 || game.generation > 9) {
      error('game', 'generation', 'generation must be an integer 1..9.');
    }
    if (!isInt(game.dexLimit) || game.dexLimit < 1 || game.dexLimit > maxDex) {
      error('game', 'dexLimit', `dexLimit must be between 1 and ${maxDex}.`);
    }
    if (!(SPRITE_SET_IDS as readonly unknown[]).includes(game.spriteSet)) {
      error('game', 'spriteSet', `spriteSet must be one of ${SPRITE_SET_IDS.join(', ')}.`);
    }
    if (!isObj(game.names) || !isNonEmpty(game.names.en)) {
      error('game', 'names.en', 'English game name is required.');
    }
  }

  const routeIds = new Set<number>();
  if (!Array.isArray(bundle.routes) || bundle.routes.length === 0) {
    error('routes', '', 'routes must be a non-empty array.');
  } else {
    bundle.routes.forEach((r, i) => {
      if (!isObj(r)) {
        error('routes', `routes[${i}]`, 'Route must be an object.');
        return;
      }
      if (!isInt(r.id) || r.id < 1) {
        error('routes', `routes[${i}].id`, 'Must be a positive integer.');
      } else if (routeIds.has(r.id)) {
        error('routes', `routes[${i}].id`, `Duplicate route id ${r.id}.`);
      } else {
        routeIds.add(r.id);
      }
      if (!isObj(r.names) || !isNonEmpty(r.names.en)) {
        error('routes', `routes[${i}].names.en`, 'Route English name is required.');
      }
      if (r.type !== 'route' && r.type !== 'static') {
        error('routes', `routes[${i}].type`, 'Route type must be "route" or "static".');
      }
    });
  }

  if (!Array.isArray(bundle.levelcaps)) {
    error('levelcaps', '', 'levelcaps must be an array.');
  } else if (bundle.levelcaps.length === 0) {
    warn('levelcaps', '', 'No level caps defined.');
  } else {
    const capIds = new Set<number>();
    bundle.levelcaps.forEach((cap, i) => {
      if (!isObj(cap)) {
        error('levelcaps', `levelcaps[${i}]`, 'Cap must be an object.');
        return;
      }
      if (!isInt(cap.id) || cap.id < 1 || capIds.has(cap.id)) {
        error('levelcaps', `levelcaps[${i}].id`, 'Must be a unique positive integer.');
      } else {
        capIds.add(cap.id);
      }
      if (!isObj(cap.names) || !isNonEmpty(cap.names.en)) {
        error('levelcaps', `levelcaps[${i}].names.en`, 'English boss name is required.');
      }
      if (cap.max_level !== null && cap.max_level !== undefined && (!isInt(cap.max_level) || cap.max_level < 1 || cap.max_level > 100)) {
        error('levelcaps', `levelcaps[${i}].max_level`, 'max_level must be 1..100 or null.');
      }
    });
  }

  return issues;
}

export function hasErrors(issues: PackIssue[]): boolean {
  return issues.some((i) => i.level === 'error');
}

export function buildPackFromText(opts: {
  id: string;
  name: string;
  generation: number;
  dexLimit: number;
  spriteSet: string;
  versionGroup: string;
  routesText: string;
  capsText: string;
}): GamePackBundle {
  const cleanId = opts.id.startsWith(CUSTOM_PACK_PREFIX) ? opts.id : `${CUSTOM_PACK_PREFIX}${opts.id}`;
  const routes = opts.routesText
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean)
    .map((line, i) => {
      const isStatic = /\(static\)$/i.test(line) || /\(starter\)$/i.test(line);
      const name = line.replace(/\s*\(static\)$/i, '').trim();
      return {
        id: i + 1,
        type: isStatic ? 'static' : 'route',
        names: { en: name, de: name },
      };
    });

  const levelcaps = opts.capsText
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean)
    .map((line, i) => {
      // Syntax: "Roxanne @ Rustboro [15] (Stone Badge)" or "Roxanne: 15"
      const m = line.match(/^([^:@[\]]+?)(?:\s*@\s*([^[\]]+?))?(?:\s*[:[\]]\s*(\d+)\]?)?(?:\s*\(([^)]+)\))?$/);
      const name = (m?.[1] ?? line).trim();
      const loc = (m?.[2] ?? 'Gym').trim();
      const level = m?.[3] ? Number(m[3]) : null;
      const badge = m?.[4]?.trim() || null;
      return {
        id: i + 1,
        names: { en: name, de: name },
        location: { en: loc, de: loc },
        max_level: level,
        badge: badge ? { en: badge, de: badge } : null,
        kind: badge ? 'gym' : loc.toLowerCase().includes('elite') ? 'league' : 'other',
      };
    });

  return {
    format: BUNDLE_FORMAT,
    version: 1,
    game: {
      id: cleanId,
      sort: 900,
      kind: 'romhack',
      generation: opts.generation,
      dexLimit: opts.dexLimit,
      spriteSet: opts.spriteSet,
      versionGroup: opts.versionGroup,
      names: { en: opts.name, de: opts.name },
    },
    routes,
    levelcaps,
  };
}
