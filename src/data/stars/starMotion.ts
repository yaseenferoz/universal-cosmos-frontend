/**
 * Space motions of the HYG stars, prepared by scripts/prepare-stars.py (hyg-v41-motion.bin):
 * heliocentric velocities in parsecs per year, in the engine's axes and the catalogue's star
 * order. They come from HYG v4.1's vx, vy, vz (proper motion, radial velocity and distance), with
 * Barnard's Star's from Gaia DR3. About 4 stars in 5 have no measured radial velocity (HYG puts
 * zero), so they move only across the sky. Companions in multiple systems move with their primary
 * star; their orbits about each other are not modelled.
 *
 * The motion is applied in straight lines from J2000.0. Over ±100,000 years that stays close to
 * the stars' real paths relative to the Sun: the Galaxy's tidal pull bends them by under a
 * hundredth of a parsec within a kiloparsec, less than the measured motions' own errors carry
 * them (about 1 mas/yr, so 100″ in 100,000 years). It is a model, not an ephemeris.
 */
import { celestialService } from "../../services/api";
import type { StarCatalog } from "./starCatalog";

/** Flag: the star's radial velocity is measured (otherwise it moves only across the sky). */
export const MOTION_RADIAL_MEASURED = 1;
/** Flag: a companion given its system's primary star's velocity. */
export const MOTION_WITH_PRIMARY = 2;
export const J2000_JD = 2451545.0;
export const DAYS_PER_JULIAN_YEAR = 365.25;
/** The star map's clock is kept within this many years of the present. */
export const STAR_MOTION_LIMIT_YEARS = 100_000;

const HEADER_BYTES = 16;
const RECORD_BYTES = 12;

export interface StarMotion {
  count: number;
  /** vx, vy, vz per star, parsecs per year (heliocentric, engine axes). */
  velocities: Float32Array;
  /** MOTION_* flags per star. */
  flags: Uint8Array;
}

export function parseStarMotion(buffer: ArrayBuffer): StarMotion {
  const view = new DataView(buffer);
  if (buffer.byteLength < HEADER_BYTES || String.fromCharCode(...new Uint8Array(buffer, 0, 4)) !== "UCSM")
    throw new Error("Not a Universal Cosmos star motion file.");
  const version = view.getUint32(4, true), count = view.getUint32(8, true), record = view.getUint32(12, true);
  if (version !== 1 || record !== RECORD_BYTES || buffer.byteLength !== HEADER_BYTES + count * (RECORD_BYTES + 1))
    throw new Error("Unsupported or truncated star motion file.");
  const velocities = new Float32Array(count * 3);
  for (let i = 0; i < count * 3; i++) velocities[i] = view.getFloat32(HEADER_BYTES + i * 4, true);
  const flags = new Uint8Array(buffer.slice(HEADER_BYTES + count * RECORD_BYTES));
  return { count, velocities, flags };
}

let pending: Promise<StarMotion> | null = null;

/** Loaded on first need (1.4 MB), through the CelestialService. */
export function loadStarMotion(): Promise<StarMotion> {
  pending ??= celestialService.getCatalogueFile("stars/hyg-v41-motion.bin")
    .then(parseStarMotion)
    .catch((error: unknown) => {
      pending = null;
      throw error;
    });
  return pending;
}

/** Julian years after J2000.0. */
export function yearsFromJ2000(jd: number): number {
  return (jd - J2000_JD) / DAYS_PER_JULIAN_YEAR;
}

/** Speed relative to the Sun, km/s. */
export function starSpeedKms(motion: StarMotion, index: number): number {
  const v = motion.velocities;
  return Math.hypot(v[index * 3], v[index * 3 + 1], v[index * 3 + 2]) * 977_792.22;
}

/**
 * Moves a catalogue's star positions (in place, so every view reads the same sky) to an epoch:
 * J2000 position plus velocity × years. Stars after the HYG ones (planet hosts placed from the
 * exoplanet archive) have no motion and stay where they are.
 */
export class StarEpoch {
  private readonly j2000: Float64Array;
  private appliedYears = 0;

  constructor(private readonly catalog: StarCatalog, readonly motion: StarMotion) {
    if (motion.count !== catalog.hygCount) throw new Error(`Star motions for ${motion.count} stars, catalogue has ${catalog.hygCount}.`);
    this.j2000 = catalog.positions.slice(0, motion.count * 3);
  }

  /** Years after J2000.0 the positions are for. */
  get years(): number {
    return this.appliedYears;
  }

  apply(years: number): void {
    const positions = this.catalog.positions, base = this.j2000, velocity = this.motion.velocities;
    for (let i = 0; i < base.length; i++) positions[i] = base[i] + velocity[i] * years;
    this.appliedYears = years;
  }
}
