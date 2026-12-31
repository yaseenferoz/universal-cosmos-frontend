/** Below this altitude of the star's centre, a landing is at night (sunrise is near −0.8°). */
export const NIGHT_ALTITUDE_DEG = -1;

/**
 * Vertical offset of the star on the horizon instrument, in the dial's units (up is negative,
 * as in SVG): the horizon through the centre, −90° at the bottom of the dial, +90° at the top.
 */
export function horizonOffset(altitudeDeg: number, radius: number): number {
  const clamped = Math.max(-90, Math.min(90, altitudeDeg));
  return clamped === 0 ? 0 : -clamped / 90 * radius;
}

/** The instrument's reading: how far below the horizon at night, how high after sunrise. */
export function horizonReading(starName: string, altitudeDeg: number): string {
  if (altitudeDeg < NIGHT_ALTITUDE_DEG) return `${starName} ${Math.abs(altitudeDeg).toFixed(1)}° below the horizon`;
  if (altitudeDeg < 2) return `${starName} on the horizon`;
  return `${starName} ${altitudeDeg.toFixed(1)}° up`;
}
