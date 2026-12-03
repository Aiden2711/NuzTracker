export type BallId =
  | 'poke' | 'great' | 'ultra' | 'master' | 'safari' | 'net' | 'nest' | 'dive'
  | 'repeat' | 'timer' | 'luxury' | 'premier' | 'level' | 'lure' | 'moon' | 'friend'
  | 'love' | 'fast' | 'park' | 'quick' | 'dusk' | 'heal' | 'dream' | 'heavy' | 'sport'
  | 'cherish' | 'gender' | 'boost' | 'ability' | 'virus' | 'glitter' | 'perfect'
  | 'toxic' | 'spark' | 'scorch' | 'frost' | 'pure' | 'status' | 'candy' | 'rocket'
  | 'fusion' | 'beast';

export type StatusId = 'none' | 'sleep' | 'freeze' | 'paralysis' | 'poison' | 'burn';
export const STATUS_IDS: StatusId[] = ['none', 'sleep', 'freeze', 'paralysis', 'poison', 'burn'];

const BALLS_GEN1: BallId[] = ['poke', 'great', 'ultra', 'master', 'safari'];
const BALLS_GEN2: BallId[] = ['poke', 'great', 'ultra', 'master', 'level', 'lure', 'moon', 'friend', 'love', 'fast', 'heavy', 'park'];
const BALLS_GEN3: BallId[] = ['poke', 'great', 'ultra', 'master', 'safari', 'net', 'nest', 'dive', 'repeat', 'timer', 'luxury', 'premier'];
const BALLS_GEN4: BallId[] = ['poke', 'great', 'ultra', 'master', 'safari', 'net', 'nest', 'dive', 'repeat', 'timer', 'quick', 'dusk', 'luxury', 'premier'];
const BALLS_GEN5: BallId[] = ['poke', 'great', 'ultra', 'master', 'net', 'nest', 'dive', 'repeat', 'timer', 'quick', 'dusk', 'luxury', 'premier', 'heal', 'dream', 'cherish'];
const BALLS_GEN6: BallId[] = BALLS_GEN5.filter((ball) => ball !== 'dream');
const BALLS_GEN7: BallId[] = [...BALLS_GEN6, 'level', 'lure', 'moon', 'friend', 'love', 'fast', 'heavy', 'beast'];
const BALLS_GEN8: BallId[] = [...BALLS_GEN7, 'dream', 'safari', 'sport'];
const BALLS_BDSP: BallId[] = [...BALLS_GEN4, 'heal', 'cherish'];
const BDSP_VERSION_GROUP = 'brilliant-diamond-and-shining-pearl';
const ULTRA_BEAST_IDS = new Set([793, 794, 795, 796, 797, 798, 799, 803, 804, 805, 806]);

export function isUltraBeast(speciesId: number): boolean {
  return ULTRA_BEAST_IDS.has(speciesId);
}

const BALLS_GEN4_HGSS: BallId[] = [...BALLS_GEN4, 'heal', 'park', 'level', 'lure', 'moon', 'friend', 'love', 'fast', 'heavy', 'sport', 'cherish'];

export const CFRU_ENGINE = 'cfru';
const BALLS_CFRU: BallId[] = [
  'poke', 'great', 'ultra', 'master', 'safari', 'net', 'nest', 'dive', 'repeat', 'timer', 'quick', 'dusk',
  'luxury', 'premier', 'heal', 'cherish', 'level', 'lure', 'moon', 'friend', 'love', 'fast', 'heavy', 'sport',
  'park', 'dream', 'beast',
];

export const EXPANSION_ENGINE = 'expansion';
export const INFINITE_FUSION_VERSION_GROUP = 'infinite-fusion';

const BALLS_INFINITE_FUSION: BallId[] = [
  'poke', 'great', 'safari', 'ultra', 'master', 'net', 'dive', 'nest', 'repeat', 'timer', 'luxury', 'premier',
  'dusk', 'heal', 'quick', 'cherish', 'fast', 'level', 'lure', 'heavy', 'love', 'friend', 'moon', 'sport', 'dream',
  'gender', 'boost', 'ability', 'virus', 'glitter', 'perfect', 'toxic', 'spark', 'scorch', 'frost', 'pure',
  'status', 'candy', 'rocket', 'fusion',
];

export function getBallIdsForGame(generation: number, versionGroup?: string, missingBalls: readonly string[] = []): BallId[] {
  const balls = getBallIdsForGeneration(generation, versionGroup);
  return missingBalls.length ? balls.filter((b) => !missingBalls.includes(b)) : balls;
}

export function getBallIdsForGeneration(generation: number, versionGroup?: string): BallId[] {
  if (versionGroup === INFINITE_FUSION_VERSION_GROUP) return BALLS_INFINITE_FUSION;
  if (versionGroup === CFRU_ENGINE || versionGroup === EXPANSION_ENGINE) return BALLS_CFRU;
  if (generation === 1) return BALLS_GEN1;
  if (generation === 2) return BALLS_GEN2;
  if (versionGroup === BDSP_VERSION_GROUP) return BALLS_BDSP;
  if (generation >= 8) return BALLS_GEN8;
  if (generation === 7) return BALLS_GEN7;
  if (generation === 6) return BALLS_GEN6;
  if (generation === 5) return BALLS_GEN5;
  if (generation === 4) {
    return versionGroup === 'heartgold-soulsilver' ? BALLS_GEN4_HGSS : [...BALLS_GEN4, 'heal', 'park', 'cherish'];
  }
  return BALLS_GEN3;
}

const CONDITIONAL_BALLS = new Set<BallId>(['repeat', 'dive', 'dusk', 'lure', 'moon', 'love', 'park']);
const CONDITIONAL_BALLS_SPECIAL = new Set<BallId>(['repeat', 'dive', 'dusk', 'lure', 'moon', 'love']);

export function levelBallMultiplier(ownLevel: number | undefined, wildLevel: number): number {
  if (ownLevel === undefined) return 1;
  if (ownLevel >= wildLevel * 4) return 8;
  if (ownLevel >= wildLevel * 2) return 4;
  if (ownLevel > wildLevel) return 2;
  return 1;
}

export function ballHasCondition(ball: BallId, versionGroup?: string): boolean {
  if (versionGroup === INFINITE_FUSION_VERSION_GROUP || versionGroup === CFRU_ENGINE || versionGroup === EXPANSION_ENGINE) {
    return CONDITIONAL_BALLS_SPECIAL.has(ball);
  }
  return CONDITIONAL_BALLS.has(ball);
}

const FAST_BALL_GEN2_SPECIES = new Set([81, 88, 114]);
export function fastBallGen2(speciesId: number | undefined): number {
  return speciesId !== undefined && FAST_BALL_GEN2_SPECIES.has(speciesId) ? 4 : 1;
}

export function fastBallBySpeed(baseSpeed: number | undefined): number {
  return (baseSpeed ?? 0) >= 100 ? 4 : 1;
}

const STATUS_MULTIPLIERS: Record<StatusId, number> = {
  none: 1, sleep: 2, freeze: 2, paralysis: 1.5, poison: 1.5, burn: 1.5,
};

const STATUS_MULTIPLIERS_GEN5: Record<StatusId, number> = {
  ...STATUS_MULTIPLIERS, sleep: 2.5, freeze: 2.5,
};

function ballMultiplierGen34(
  ball: BallId,
  ctx: { types: string[]; level: number; ownLevel?: number; turn: number; baseSpeed?: number },
): number {
  switch (ball) {
    case 'great':
    case 'safari': return 1.5;
    case 'ultra': return 2;
    case 'net': return ctx.types.includes('water') || ctx.types.includes('bug') ? 3 : 1;
    case 'nest': return ctx.level < 40 ? Math.max(1, (40 - ctx.level) / 10) : 1;
    case 'dive': return 3.5;
    case 'repeat': return 3;
    case 'timer': return Math.min(4, (ctx.turn + 10) / 10);
    case 'quick': return ctx.turn === 1 ? 4 : 1;
    case 'dusk': return 3.5;
    case 'level': return levelBallMultiplier(ctx.ownLevel, ctx.level);
    case 'lure': return 3;
    case 'moon': return 4;
    case 'fast': return fastBallBySpeed(ctx.baseSpeed);
    case 'love': return 8;
    default: return 1;
  }
}

function ballMultiplierGen2(ball: BallId, ctx: { level: number; ownLevel?: number; speciesId?: number }): number {
  switch (ball) {
    case 'great':
    case 'park': return 1.5;
    case 'ultra': return 2;
    case 'lure': return 3;
    case 'level': return levelBallMultiplier(ctx.ownLevel, ctx.level);
    case 'moon': return 4;
    case 'fast': return fastBallGen2(ctx.speciesId);
    case 'love': return 8;
    default: return 1;
  }
}

export function heavyBallModifier(weightKg: number | undefined): number {
  if (weightKg === undefined) return 0;
  if (weightKg <= 102.3) return -20;
  if (weightKg <= 204.7) return 0;
  if (weightKg <= 307.1) return 20;
  if (weightKg <= 409.5) return 30;
  return 40;
}

export function heavyBallModifierGen7(weightKg: number | undefined): number {
  if (weightKg === undefined) return 0;
  if (weightKg < 100) return -20;
  if (weightKg < 200) return 0;
  if (weightKg < 300) return 20;
  return 30;
}

export function effectiveBaseRate(input: CatchInput): number {
  if (input.ball !== 'heavy') return input.baseRate;
  return Math.min(255, Math.max(1, input.baseRate + heavyBallModifier(input.weight)));
}

export type CatchInput = {
  baseRate: number;
  weight?: number;
  hpPercent: number;
  level: number;
  ball: BallId;
  conditionMet?: boolean;
  status: StatusId;
  types: string[];
  turn: number;
  ownLevel?: number;
  isFusion?: boolean;
  baseSpeed?: number;
  speciesId?: number;
  lastBall?: boolean;
  dexOwned?: number;
  ultraBeast?: boolean;
  badges?: number;
  gameCleared?: boolean;
};

export type CatchResult = {
  guaranteed: boolean;
  chance: number;
  ballText: string;
  statusText: string;
  levelText?: string;
  penaltyText?: string;
  throwLimit?: number;
};

const multiplierText = (m: number) => `×${Number(m.toFixed(2))}`;

function computeGen1(input: CatchInput): CatchResult {
  if (input.ball === 'master') return { guaranteed: true, chance: 1, ballText: '×1', statusText: '×1' };
  const hpFrac = Math.min(100, Math.max(1, input.hpPercent)) / 100;
  const B = input.ball === 'great' ? 200 : input.ball === 'poke' ? 255 : 150;
  const S = input.status === 'sleep' || input.status === 'freeze' ? 25 : input.status === 'none' ? 0 : 12;
  const den = input.ball === 'great' ? 8 : 12;
  const f = Math.min(255, Math.floor((255 * 4) / (den * hpFrac)));
  const statusPart = Math.min(1, S / (B + 1));
  const ratePart = (Math.max(0, Math.min(input.baseRate, B - S) + 1) / (B + 1)) * ((f + 1) / 256);
  const chance = Math.min(1, statusPart + ratePart);
  return { guaranteed: false, chance, ballText: `≈×${(255 / B).toFixed(2)}`, statusText: `+${S}` };
}

function computeGen2(input: CatchInput): CatchResult {
  if (input.ball === 'master') return { guaranteed: true, chance: 1, ballText: '×1', statusText: '+0' };
  const hpFrac = Math.min(100, Math.max(1, input.hpPercent)) / 100;
  const conditionOff = ballHasCondition(input.ball) && input.conditionMet === false;
  const mult = conditionOff ? 1 : ballMultiplierGen2(input.ball, input);
  if (input.ball === 'level') {
    const levelValue = Math.min(255, Math.max(1, Math.floor(effectiveBaseRate(input) * mult)));
    return { guaranteed: false, chance: levelValue / 256, ballText: `×${mult}`, statusText: '+0' };
  }
  const bonus = input.status === 'sleep' || input.status === 'freeze' ? 10 : 0;
  const value = Math.min(255, Math.max(1, Math.floor(((3 - 2 * hpFrac) / 3) * effectiveBaseRate(input) * mult)) + bonus);
  return { guaranteed: false, chance: value / 256, ballText: `×${mult}`, statusText: `+${bonus}` };
}

function computeGen34(input: CatchInput): CatchResult {
  const hpFrac = Math.min(100, Math.max(1, input.hpPercent)) / 100;
  const conditionOff = ballHasCondition(input.ball) && input.conditionMet === false;
  const ballBonus = conditionOff
    ? 1
    : ballMultiplierGen34(input.ball, {
        types: input.types,
        level: input.level,
        ownLevel: input.ownLevel,
        turn: input.turn,
        baseSpeed: input.baseSpeed,
      });
  const statusBonus = STATUS_MULTIPLIERS[input.status];
  const ballText = `×${ballBonus}`;
  const statusText = `×${statusBonus}`;

  if (input.ball === 'master') return { guaranteed: true, chance: 1, ballText: '×1', statusText };
  const a = Math.max(1, ((3 - 2 * hpFrac) / 3) * effectiveBaseRate(input) * ballBonus * statusBonus);
  if (a >= 255) return { guaranteed: true, chance: 1, ballText, statusText };
  const b = Math.min(65535, Math.floor(1048560 / Math.sqrt(Math.sqrt(16711680 / a))));
  return { guaranteed: false, chance: Math.pow(b / 65536, 4), ballText, statusText };
}

const ONE_TENTH = 410 / 4096;

function nestBallMultiplier(generation: number, level: number): number {
  if (generation >= 6 && level >= 30) return 1;
  return Math.max(1, Math.floor(((41 - level) * 4096) / 10) / 4096);
}

function ballMultiplierModern(ball: BallId, input: CatchInput, generation: number, versionGroup: string | undefined): number {
  if (generation >= 7 && input.ultraBeast) return ball === 'beast' ? 5 : ONE_TENTH;
  const conditionOff = ballHasCondition(ball, versionGroup) && input.conditionMet === false;
  if (conditionOff) return 1;
  const waterOrBug = input.types.includes('water') || input.types.includes('bug');
  switch (ball) {
    case 'great': return 1.5;
    case 'ultra': return 2;
    case 'safari': return generation < 8 || versionGroup === BDSP_VERSION_GROUP ? 1.5 : 1;
    case 'sport': return generation < 8 ? 1.5 : 1;
    case 'net': return waterOrBug ? (generation >= 7 ? 3.5 : 3) : 1;
    case 'nest': return nestBallMultiplier(generation, input.level);
    case 'dive': return 3.5;
    case 'repeat': return generation >= 7 ? 3.5 : 3;
    case 'timer': return Math.min(4, 1 + ((input.turn - 1) * 1229) / 4096);
    case 'quick': return input.turn === 1 ? 5 : 1;
    case 'dusk': return generation >= 7 ? 3 : 3.5;
    case 'level': return levelBallMultiplier(input.ownLevel, input.level);
    case 'lure': return generation === 7 ? 5 : 4;
    case 'moon': return 4;
    case 'love': return 8;
    case 'fast': return fastBallBySpeed(input.baseSpeed);
    case 'dream': return input.status === 'sleep' ? 4 : 1;
    case 'beast': return ONE_TENTH;
    default: return 1;
  }
}

function modernBaseRate(input: CatchInput, generation: number, versionGroup: string | undefined): number {
  if (input.ball !== 'heavy' || generation < 7) return input.baseRate;
  const rate = Math.min(255, input.baseRate + heavyBallModifierGen7(input.weight));
  if (rate > 0) return rate;
  return versionGroup === 'sun-moon' ? 0 : 1;
}

function levelBonus(generation: number, level: number): number {
  if (generation === 8) return Math.max((30 - level) / 10, 1);
  if (generation >= 9) return level < 13 ? Math.max((36 - 2 * level) / 10, 1) : 1;
  return 1;
}

function badgeLevelLimit(badges: number): number {
  return badges >= 8 ? 100 : 20 + 5 * badges;
}

function badgePenalty(generation: number, input: CatchInput): number {
  const badges = Math.min(8, Math.max(0, input.badges ?? 8));
  if (generation === 8) {
    return badges < 8 && input.ownLevel !== undefined && input.level > input.ownLevel ? ONE_TENTH : 1;
  }
  if (generation >= 9) {
    if (input.level <= badgeLevelLimit(badges) + 5) return 1;
    let needed = 1;
    while (badges + needed < 8 && badgeLevelLimit(badges + needed) < input.level) needed++;
    return Math.pow(0.8, needed);
  }
  return 1;
}

function computeModern(generation: number, input: CatchInput, versionGroup: string | undefined): CatchResult {
  const hpFrac = Math.min(100, Math.max(1, input.hpPercent)) / 100;
  const ballBonus = ballMultiplierModern(input.ball, input, generation, versionGroup);
  const statusBonus = STATUS_MULTIPLIERS_GEN5[input.status];
  const level = levelBonus(generation, input.level);
  const penalty = badgePenalty(generation, input);
  const ballText = multiplierText(ballBonus);
  const statusText = `×${statusBonus}`;
  const extra = {
    ...(level !== 1 ? { levelText: multiplierText(level) } : {}),
    ...(penalty !== 1 ? { penaltyText: multiplierText(penalty) } : {}),
  };

  if (versionGroup === 'sword-shield') {
    const limit = badgeLevelLimit(Math.min(8, Math.max(0, input.badges ?? 8)));
    if (input.level > limit) return { guaranteed: false, chance: 0, ballText, statusText, throwLimit: limit };
  }

  if (input.ball === 'master' || (input.ball === 'dream' && generation === 5)) {
    return { guaranteed: true, chance: 1, ballText: '×1', statusText };
  }

  const rate = modernBaseRate(input, generation, versionGroup);
  if (rate === 0) return { guaranteed: false, chance: 0, ballText, statusText, ...extra };

  const a = ((3 - 2 * hpFrac) / 3) * rate * ballBonus * statusBonus * level * penalty;
  if (a >= 255) return { guaranteed: true, chance: 1, ballText, statusText, ...extra };

  const chance =
    generation === 5
      ? Math.pow(Math.floor(65536 * Math.pow(a / 255, 1 / 4)) / 65536, 3)
      : Math.pow(Math.floor(65536 * Math.pow(a / 255, 3 / 16)) / 65536, 4);
  return { guaranteed: false, chance, ballText, statusText, ...extra };
}

const STATUS_BALLS_INFINITE_FUSION: Partial<Record<BallId, StatusId>> = {
  dream: 'sleep', toxic: 'poison', spark: 'paralysis', scorch: 'burn', frost: 'freeze',
};

export function heavyBallModifierInfiniteFusion(weightKg: number | undefined): number {
  if (weightKg === undefined) return 0;
  const hg = weightKg * 10;
  if (hg >= 4096) return 40;
  if (hg >= 3072) return 30;
  if (hg >= 2048) return 20;
  return -20;
}

const floorToTenth = (n: number) => Math.floor(n * 10) / 10;

function modifiedRateInfiniteFusion(input: CatchInput): { rate: number; ballText: string } {
  const rate = input.baseRate;
  const conditionOff = ballHasCondition(input.ball, INFINITE_FUSION_VERSION_GROUP) && input.conditionMet === false;
  const times = (m: number, capped = false) => ({ rate: capped ? Math.min(255, rate * m) : rate * m, ballText: multiplierText(m) });
  switch (input.ball) {
    case 'great':
    case 'safari':
    case 'sport': return times(1.5);
    case 'ultra': return times(2);
    case 'net': return times(input.types.includes('water') || input.types.includes('bug') ? 3 : 1);
    case 'dive': return times(conditionOff ? 1 : 3.5);
    case 'nest': return times(input.level <= 30 ? Math.max((41 - input.level) / 10, 1) : 1);
    case 'repeat': return times(conditionOff ? 1 : 3);
    case 'timer': return times(Math.min(1 + 0.3 * (input.turn - 1), 4));
    case 'dusk': return times(conditionOff ? 1 : 3.5);
    case 'quick': return times(input.turn === 1 ? 5 : 1);
    case 'fast': return times((input.baseSpeed ?? 0) >= 100 ? 4 : 1, true);
    case 'level': return times(levelBallMultiplier(input.ownLevel, input.level), true);
    case 'lure': return times(conditionOff ? 1 : 3, true);
    case 'love': return times(conditionOff ? 1 : 8, true);
    case 'moon': return times(conditionOff ? 1 : 4, true);
    case 'heavy': {
      if (rate === 0) return { rate: 0, ballText: '+0' };
      const modifier = heavyBallModifierInfiniteFusion(input.weight);
      return { rate: Math.min(255, Math.max(1, rate + modifier)), ballText: modifier >= 0 ? `+${modifier}` : `${modifier}` };
    }
    case 'boost': return { rate: floorToTenth(rate * 0.8), ballText: '×0.8' };
    case 'ability': return { rate: floorToTenth(rate * 0.6), ballText: '×0.6' };
    case 'virus': return { rate: floorToTenth(rate * 0.4), ballText: '×0.4' };
    case 'glitter': return { rate: floorToTenth(rate * 0.2), ballText: '×0.2' };
    case 'perfect': return { rate: floorToTenth(rate * 0.1), ballText: '×0.1' };
    case 'candy': return { rate: Math.floor(rate * 0.8), ballText: '×0.8' };
    case 'pure': return times(1);
    case 'status': return { rate: Math.floor((rate * 5) / 2), ballText: '×2.5' };
    case 'fusion': return times(input.isFusion ? 3 : 1);
    default: return times(1);
  }
}

function computeInfiniteFusion(input: CatchInput): CatchResult {
  const { rate, ballText } = modifiedRateInfiniteFusion(input);
  const status = STATUS_BALLS_INFINITE_FUSION[input.ball] ?? input.status;
  const statusBonus = status === 'sleep' || status === 'freeze' ? 2.5 : status === 'none' ? 1 : 1.5;
  const statusText = `×${statusBonus}`;

  if (input.ball === 'master') return { guaranteed: true, chance: 1, ballText: '×1', statusText };

  const hpFrac = Math.min(100, Math.max(1, input.hpPercent)) / 100;
  const x = Math.max(1, Math.floor(((3 - 2 * hpFrac) / 3) * rate * statusBonus));
  if (x >= 255) return { guaranteed: true, chance: 1, ballText, statusText };

  const y = Math.floor(65536 / Math.pow(255 / x, 0.1875));
  const allFourShakes = Math.pow(y / 65536, 4);
  if (!input.lastBall) return { guaranteed: false, chance: allFourShakes, ballText, statusText };

  const owned = input.dexOwned ?? 0;
  const n = owned > 600 ? 5 : owned > 450 ? 4 : owned > 300 ? 3 : 2;
  const c = Math.floor((x * n) / 12);
  const critical = Math.min(c, 256) / 256;
  return {
    guaranteed: false,
    chance: critical * (y / 65536) + (1 - critical) * allFourShakes,
    ballText,
    statusText,
  };
}

function ballMultiplierCfru(ball: BallId, input: CatchInput): number {
  if (input.ultraBeast) return ball === 'beast' ? 50 : 1;
  if (ballHasCondition(ball, CFRU_ENGINE) && input.conditionMet === false) return 10;
  switch (ball) {
    case 'great':
    case 'safari':
    case 'sport': return 15;
    case 'ultra': return 20;
    case 'net': return input.types.includes('water') || input.types.includes('bug') ? 35 : 10;
    case 'dive':
    case 'repeat': return 35;
    case 'nest': return input.level < 31 ? 41 - input.level : 10;
    case 'timer': return Math.min(40, 10 + (input.turn - 1) * 3);
    case 'quick': return input.turn === 1 ? 50 : 10;
    case 'dusk': return 30;
    case 'level': return levelBallMultiplier(input.ownLevel, input.level) * 10;
    case 'lure':
    case 'moon': return 40;
    case 'love': return 80;
    case 'fast': return fastBallBySpeed(input.baseSpeed) * 10;
    case 'dream': return input.status === 'sleep' ? 40 : 10;
    case 'beast': return 1;
    default: return 10;
  }
}

export const CFRU_DEX_BRACKETS = [30, 150, 300, 450, 600];
function cfruDexFactor(owned: number): number {
  const [b1, b2, b3, b4, b5] = CFRU_DEX_BRACKETS;
  if (owned <= b1) return 0;
  if (owned <= b2) return 5;
  if (owned <= b3) return 10;
  if (owned <= b4) return 15;
  if (owned <= b5) return 20;
  return 25;
}

function computeCfru(input: CatchInput): CatchResult {
  const statusBonus = input.status === 'sleep' || input.status === 'freeze' ? 2.5 : input.status === 'none' ? 1 : 1.5;
  const statusText = `×${statusBonus}`;
  if (input.ball === 'master' || input.ball === 'park') return { guaranteed: true, chance: 1, ballText: '×1', statusText };
  const multiplier = ballMultiplierCfru(input.ball, input);
  const ballText = multiplierText(multiplier / 10);
  const rate =
    input.ball === 'heavy'
      ? Math.min(255, Math.max(1, input.baseRate + heavyBallModifierGen7(input.weight)))
      : input.baseRate;
  const hpFrac = Math.min(100, Math.max(1, input.hpPercent)) / 100;

  let odds = Math.floor(Math.floor((rate * multiplier) / 10) * ((3 - 2 * hpFrac) / 3));
  const lowLevel = input.level <= 20 ? (30 - input.level) / 10 : 1;
  odds = Math.floor(odds * lowLevel);
  odds = Math.floor(odds * statusBonus);
  const penalised = !input.gameCleared && input.ownLevel !== undefined && input.ownLevel < input.level;
  if (penalised) odds = Math.floor(odds / 10);
  const extra = {
    ...(lowLevel !== 1 ? { levelText: multiplierText(lowLevel) } : {}),
    ...(penalised ? { penaltyText: '×0.1' } : {}),
  };

  if (odds >= 255) return { guaranteed: true, chance: 1, ballText, statusText, ...extra };
  if (odds <= 0) return { guaranteed: false, chance: 0, ballText, statusText, ...extra };

  const b = Math.floor(0xffff0 / Math.floor(Math.sqrt(Math.floor(Math.sqrt(Math.floor(0xff0000 / odds))))));
  const shake = Math.min(1, b / 65536);
  const critical = Math.min(256, Math.floor(Math.floor((odds * cfruDexFactor(input.dexOwned ?? 0)) / 10) / 6)) / 256;
  const chance = critical * Math.pow(shake, 2) + (1 - critical) * Math.pow(shake, 4);
  return { guaranteed: false, chance, ballText, statusText, ...extra };
}

function ballMultiplierExpansion(ball: BallId, input: CatchInput): number {
  if (input.ultraBeast) return ball === 'beast' ? 500 : 10;
  if (ballHasCondition(ball, EXPANSION_ENGINE) && input.conditionMet === false) return 100;
  switch (ball) {
    case 'great':
    case 'safari': return 150;
    case 'ultra': return 200;
    case 'net': return input.types.includes('water') || input.types.includes('bug') ? 350 : 100;
    case 'dive':
    case 'repeat': return 350;
    case 'nest': return input.level < 30 ? 410 - input.level * 10 : 100;
    case 'timer': return Math.min(400, (input.turn - 1) * 30 + 100);
    case 'quick': return input.turn === 1 ? 500 : 100;
    case 'dusk': return 300;
    case 'level': {
      const own = input.ownLevel;
      if (own === undefined) return 100;
      if (own >= 4 * input.level) return 800;
      if (own > 2 * input.level) return 400;
      return own > input.level ? 200 : 100;
    }
    case 'lure': return 500;
    case 'moon': return 400;
    case 'love': return 800;
    case 'fast': return fastBallBySpeed(input.baseSpeed) * 100;
    case 'dream': return input.status === 'sleep' ? 400 : 100;
    case 'beast': return 10;
    default: return 100;
  }
}

export const EXPANSION_DEX_BRACKETS = [41, 208, 417, 626, 835];
function expansionDexFactor(owned: number): number {
  const [b1, b2, b3, b4, b5] = EXPANSION_DEX_BRACKETS;
  if (owned <= b1) return 0;
  if (owned <= b2) return 50;
  if (owned <= b3) return 100;
  if (owned <= b4) return 150;
  if (owned <= b5) return 200;
  return 250;
}

function computeExpansion(input: CatchInput): CatchResult {
  const statusBonus = input.status === 'sleep' || input.status === 'freeze' ? 2 : input.status === 'none' ? 1 : 1.5;
  const statusText = `×${statusBonus}`;
  if (input.ball === 'master') return { guaranteed: true, chance: 1, ballText: '×1', statusText };
  const multiplier = ballMultiplierExpansion(input.ball, input);
  const ballText = multiplierText(multiplier / 100);
  let rate = input.baseRate;
  if (input.ball === 'heavy') {
    const addition = heavyBallModifierGen7(input.weight);
    rate = rate < 21 && addition === -20 ? 1 : Math.min(255, rate + addition);
  }
  const hpFrac = Math.min(100, Math.max(1, input.hpPercent)) / 100;

  let odds = Math.floor(Math.floor((rate * multiplier) / 100) * ((3 - 2 * hpFrac) / 3));
  odds = Math.floor(odds * statusBonus);
  if (odds > 254) return { guaranteed: true, chance: 1, ballText, statusText };
  if (odds <= 0) return { guaranteed: false, chance: 0, ballText, statusText };

  const b = Math.floor(1048560 / Math.floor(Math.sqrt(Math.floor(Math.sqrt(Math.floor(16711680 / odds))))));
  const shake = Math.min(1, b / 65536);
  const critical = Math.min(255, Math.floor(Math.floor((odds * expansionDexFactor(input.dexOwned ?? 0)) / 100) / 6)) / 255;
  const chance = critical * shake + (1 - critical) * Math.pow(shake, 4);
  return { guaranteed: false, chance, ballText, statusText };
}

export function computeCatchChance(generation: number, input: CatchInput, versionGroup?: string): CatchResult {
  if (versionGroup === INFINITE_FUSION_VERSION_GROUP) return computeInfiniteFusion(input);
  if (versionGroup === CFRU_ENGINE) return computeCfru(input);
  if (versionGroup === EXPANSION_ENGINE) return computeExpansion(input);
  if (generation === 1) return computeGen1(input);
  if (generation === 2) return computeGen2(input);
  if (generation >= 5) return computeModern(generation, input, versionGroup);
  return computeGen34(input);
}
