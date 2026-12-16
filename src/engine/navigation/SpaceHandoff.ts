import { KM_PER_AU } from "../coordinates/CoordinateSystem";

/**
 * The Solar System view (kilometre scale) and the star map (parsec scale) are one space: both
 * use the same axes (+X equinox, +Y ecliptic north, −Z ecliptic east), so a camera handed from
 * one engine to the other keeps its direction from the Sun exactly; only the unit changes.
 */
export interface SpaceHandoff {
  /** Unit vector from the Sun toward the camera, engine axes. */
  direction: readonly [number, number, number];
  /** Camera distance from the Sun, kilometres. */
  distanceKm: number;
  /** Where the camera looks (unit, engine axes), when the receiving view should keep it. */
  forward?: readonly [number, number, number];
}

/** IAU 2015 parsec: 648000/π au. */
export const KM_PER_PC = (648_000 / Math.PI) * KM_PER_AU;

/**
 * Zooming in on the Sun in the star map returns to the Solar System view inside this distance
 * (inside the Solar System view's ~67 au outer limit, so the arrival never sits at that edge).
 */
export const SOLAR_RETURN_KM = 40 * KM_PER_AU;

/** The overview is compressed, not to scale: leaving from it starts the star map this far out. */
export const OVERVIEW_DEPARTURE_KM = 100 * KM_PER_AU;

/** Pushing outward this many wheel notches against the outer limit leaves the Solar System. */
export const EDGE_PUSH_NOTCHES = 3;

/** A pause longer than this (ms) between outward inputs starts the push over. */
const PUSH_PAUSE_MS = 1200;

/**
 * Turns outward zoom input against the Solar System view's outer limit into a deliberate
 * "keep going": a few wheel notches (or the equivalent pinch) in one continuous gesture.
 * Inward input, input away from the limit, or a pause resets it, so reaching the edge by
 * accident never leaves.
 */
export class EdgePush {
  private push = 0;
  private lastInput = Number.NEGATIVE_INFINITY;

  constructor(private readonly threshold = EDGE_PUSH_NOTCHES) {}

  /** `notches`: outward amount (positive) or inward (negative). True once the push completes. */
  add(notches: number, atEdge: boolean, now: number): boolean {
    if (!Number.isFinite(notches) || notches <= 0 || !atEdge) {
      if (notches < 0 || !atEdge) this.push = 0;
      return false;
    }
    if (now - this.lastInput > PUSH_PAUSE_MS) this.push = 0;
    this.lastInput = now;
    this.push += notches;
    if (this.push < this.threshold) return false;
    this.push = 0;
    return true;
  }

  /** 0 to 1: how far through the push the current gesture is (for feedback). */
  get progress(): number {
    return Math.min(1, this.push / this.threshold);
  }

  reset(): void {
    this.push = 0;
  }
}

/** Wheel event → notches (100 px per notch; line-mode deltas scaled, one event capped). */
export function wheelNotches(deltaY: number, deltaMode: number): number {
  const pixels = deltaMode === 1 ? deltaY * 33 : deltaMode === 2 ? deltaY * 800 : deltaY;
  return Math.max(-2.4, Math.min(2.4, pixels / 100));
}

/** Pinch change → notches: closing the fingers by a factor 1.5 counts as one outward notch. */
export function pinchNotches(previousSpan: number, span: number): number {
  if (!(previousSpan > 0) || !(span > 0)) return 0;
  return Math.log(previousSpan / span) / Math.log(1.5);
}
