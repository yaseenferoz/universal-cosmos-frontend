import type { Quality } from "../../types/celestial";

export interface QualityConfig {
  pixelRatio: number;
  stars: number;
  textureSize: number;
  shadowMapSize: number;
}
/**
 * Auto on a touch device: the Low preset's content (stars, texture sizes, no shadows), drawn
 * sharper than Low's 1×, which a 3× phone screen magnified to a soft image. It starts at
 * MOBILE_AUTO_START_RATIO and climbs to the maximum while frames stay fast. Anything above
 * MOBILE_AUTO_SHARP_FROM (Low's own ratio) is kept only while frames stay at
 * ADAPTIVE_SHARP_SLOW_FPS or more, so a phone too slow for it ends where Low would be.
 */
export const MOBILE_AUTO_MAX_RATIO = 2;
export const MOBILE_AUTO_START_RATIO = 1.5;
export const MOBILE_AUTO_SHARP_FROM = 1;

export function qualityConfig(
  quality: Quality,
  devicePixelRatio = 1,
  mobile = false,
): QualityConfig {
  const resolved = quality === "auto" ? (mobile ? "low" : "medium") : quality;
  const maxRatio = quality === "auto" && mobile ? MOBILE_AUTO_MAX_RATIO : undefined;
  const presets = {
    low: { pixelRatio: 1, stars: 3000, textureSize: 512, shadowMapSize: 0 },
    medium: {
      pixelRatio: 1.5,
      stars: 8000,
      textureSize: 1024,
      shadowMapSize: 1024,
    },
    high: {
      pixelRatio: 2,
      stars: 12000,
      textureSize: 2048,
      shadowMapSize: 2048,
    },
  };
  return {
    ...presets[resolved],
    pixelRatio: Math.min(
      Math.max(devicePixelRatio, 0.5),
      maxRatio ?? presets[resolved].pixelRatio,
    ),
  };
}

/** Where automatic resolution starts: below the preset on a touch device, else at it. */
export function adaptiveStartRatio(quality: Quality, mobile: boolean): number {
  return quality === "auto" && mobile ? MOBILE_AUTO_START_RATIO : Infinity;
}

/** The ratio above which sharpness must stay free (see nextAdaptiveResolution); none off touch devices. */
export function sharpFromRatio(quality: Quality, mobile: boolean): number {
  return quality === "auto" && mobile ? MOBILE_AUTO_SHARP_FROM : Infinity;
}

/** Adaptive-resolution state for the "auto" preset (pure; see nextAdaptiveResolution). */
export interface AdaptiveResolutionState {
  /** Upper bound on the render pixel ratio; Infinity means "preset maximum". */
  limit: number;
  /** Ratio that last proved too slow, and when (ms). */
  failedRatio: number;
  failedAt: number;
  /** Consecutive adaptation intervals at comfortable frame rates. */
  fastIntervals: number;
  /** Consecutive adaptation intervals below ADAPTIVE_SLOW_FPS. */
  slowIntervals: number;
}

export const ADAPTIVE_STARTUP_GRACE_MS = 8000;
export const ADAPTIVE_SLOW_FPS = 28;
/** Above the sharp-from ratio, frames slower than this step the resolution back towards it. */
export const ADAPTIVE_SHARP_SLOW_FPS = 45;
export const ADAPTIVE_FAST_FPS = 50;
export const ADAPTIVE_STEP = 0.15;
export const ADAPTIVE_MIN_RATIO = 0.5;
/**
 * Slow intervals in a row before a step down. One long frame (a catalogue parsed, a shader
 * linked, a texture uploaded) fills one interval; a ratio that drops for it stays down for a
 * minute, which on a phone made the zoomed-out star map look blurry after its files loaded.
 */
export const ADAPTIVE_SLOW_INTERVALS = 2;
const RETRY_AFTER_MS = 60_000;

/** `startLimit`: where resolution starts, when below the preset (see adaptiveStartRatio). */
export function initialAdaptiveResolution(startLimit = Infinity): AdaptiveResolutionState {
  return { limit: startLimit, failedRatio: Infinity, failedAt: -Infinity, fastIntervals: 0, slowIntervals: 0 };
}

/**
 * One adaptation step (called a few times a second). Drops resolution under sustained
 * slow frames, but — unlike a one-way ratchet — ignores start-up hitches and single long
 * frames, and climbs back after two fast intervals, never retrying a ratio that failed in
 * the last minute. Above `sharpFrom` (see sharpFromRatio) the extra sharpness is kept only
 * while frames stay at ADAPTIVE_SHARP_SLOW_FPS or more, and losing it steps back no lower than
 * `sharpFrom`.
 */
export function nextAdaptiveResolution(
  state: AdaptiveResolutionState,
  fps: number,
  currentRatio: number,
  presetRatio: number,
  nowMs: number,
  startedMs: number,
  sharpFrom = Infinity,
): AdaptiveResolutionState {
  if (!Number.isFinite(fps) || nowMs - startedMs < ADAPTIVE_STARTUP_GRACE_MS) return state;
  const sharp = currentRatio > sharpFrom + 1e-6;
  if (fps < (sharp ? ADAPTIVE_SHARP_SLOW_FPS : ADAPTIVE_SLOW_FPS)) {
    const slowIntervals = state.slowIntervals + 1;
    if (slowIntervals < ADAPTIVE_SLOW_INTERVALS || currentRatio <= ADAPTIVE_MIN_RATIO) return { ...state, fastIntervals: 0, slowIntervals };
    const floor = fps < ADAPTIVE_SLOW_FPS ? ADAPTIVE_MIN_RATIO : sharpFrom;
    return {
      limit: Math.max(floor, currentRatio - ADAPTIVE_STEP),
      failedRatio: currentRatio,
      failedAt: nowMs,
      fastIntervals: 0,
      slowIntervals: 0,
    };
  }
  const steady = { ...state, slowIntervals: 0 };
  if (fps < ADAPTIVE_FAST_FPS || state.limit === Infinity) return { ...steady, fastIntervals: 0 };
  const fastIntervals = state.fastIntervals + 1;
  if (fastIntervals < 2) return { ...steady, fastIntervals };
  const next = Math.min(presetRatio, currentRatio + ADAPTIVE_STEP);
  const recentlyFailed = next >= state.failedRatio - 1e-6 && nowMs - state.failedAt < RETRY_AFTER_MS;
  if (recentlyFailed) return { ...steady, fastIntervals };
  return { ...steady, limit: next >= presetRatio - 1e-6 ? Infinity : next, fastIntervals: 0 };
}
