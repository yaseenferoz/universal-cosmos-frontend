import { Vector3 } from "three";
import { ECLIPSE_2027_ELEMENTS } from "../../data/eclipses/eclipse2027";
import { TT_MINUS_UTC_SECONDS } from "../ephemeris/time";
import { besselianTime, shadowAt, withinElements, type BesselianElements } from "./besselian";

/**
 * The Moon's shadow on the drawn Earth, from published Besselian elements while they apply.
 *
 * The scene's own Sun, Moon and Earth (a truncated lunar theory, a spherical globe turned by
 * mean sidereal time) put the shadow tens of kilometres from where it will fall, a large share
 * of a 258 km path. While an eclipse's elements cover the clock, the Earth's shading uses them
 * instead and the Moon is not also counted as a generic occluder.
 *
 * ΔT: NASA's 2014 tables assumed 71.7 s; Earth's rotation has since run faster, and the app uses
 * its own TT − UTC (69.184 s, UT1 − UTC neglected). That moves the shadow about 1 km west and its
 * UTC times about 2.5 s later than the published tables.
 */
export const ECLIPSE_DELTA_T_SECONDS = TT_MINUS_UTC_SECONDS;

/** Eclipses the app has elements for. */
export const ECLIPSE_ELEMENTS: readonly BesselianElements[] = [ECLIPSE_2027_ELEMENTS];

export interface EclipseShadowFrame {
  /** Fundamental-plane axes in Earth's body-fixed engine axes (+X Greenwich, +Y north, −Z 90° E). */
  east: Vector3;
  north: Vector3;
  axis: Vector3;
  /** Shadow axis on the plane and the cones' radii there, Earth equatorial radii. */
  x: number;
  y: number;
  l1: number;
  l2: number;
  tanF1: number;
  tanF2: number;
}

export function createEclipseShadowFrame(): EclipseShadowFrame {
  return { east: new Vector3(), north: new Vector3(), axis: new Vector3(), x: 0, y: 0, l1: 0, l2: 0, tanF1: 0, tanF2: 0 };
}

const DEG = Math.PI / 180;

/**
 * Fills `target` for the eclipse whose elements cover `utcMs` and returns it, or null when none
 * does. Earth-fixed (ECEF) axes map to the engine's body axes as (x, y, z) → (x, z, −y).
 */
export function eclipseShadowAt(
  utcMs: number, target: EclipseShadowFrame, deltaTSeconds = ECLIPSE_DELTA_T_SECONDS,
  events: readonly BesselianElements[] = ECLIPSE_ELEMENTS,
): EclipseShadowFrame | null {
  if (!Number.isFinite(utcMs)) return null;
  for (const elements of events) {
    const t = besselianTime(elements, utcMs, deltaTSeconds);
    if (!withinElements(elements, t)) continue;
    const shadow = shadowAt(elements, t);
    // East longitude of the point under the axis.
    const lon = (-shadow.muDeg + 0.00417807 * deltaTSeconds) * DEG;
    const cosD = Math.cos(shadow.d), sinD = Math.sin(shadow.d);
    const cosL = Math.cos(lon), sinL = Math.sin(lon);
    target.axis.set(cosD * cosL, sinD, -cosD * sinL);
    target.north.set(-sinD * cosL, cosD, sinD * sinL);
    target.east.set(-sinL, 0, -cosL);
    target.x = shadow.x;
    target.y = shadow.y;
    target.l1 = shadow.l1;
    target.l2 = shadow.l2;
    target.tanF1 = elements.tanF1;
    target.tanF2 = elements.tanF2;
    return target;
  }
  return null;
}

/**
 * The shader's computation, for tests: fundamental-plane coordinates of the surface point whose
 * body-fixed direction is `direction`. Globe maps are drawn on a sphere with geodetic latitude
 * along the meridians, so the direction's latitude is taken as geodetic and the point placed on
 * the ellipsoid.
 */
export function fundamentalCoordinates(direction: Vector3, frame: EclipseShadowFrame): { xi: number; eta: number; zeta: number } {
  const n = direction.clone().normalize();
  const q = 0.99664719;
  const k = 1 / Math.sqrt(n.x * n.x + n.z * n.z + q * q * n.y * n.y);
  const p = new Vector3(n.x * k, q * q * n.y * k, n.z * k);
  return { xi: p.dot(frame.east), eta: p.dot(frame.north), zeta: p.dot(frame.axis) };
}

/** Body-fixed direction of a geodetic latitude and east longitude, as the globe maps draw it. */
export function bodyDirection(latDeg: number, lonDeg: number, target = new Vector3()): Vector3 {
  const lat = latDeg * DEG, lon = lonDeg * DEG;
  return target.set(Math.cos(lat) * Math.cos(lon), Math.sin(lat), -Math.cos(lat) * Math.sin(lon));
}

/** Geodetic latitude and east longitude of a body-fixed direction (the inverse of bodyDirection). */
export function geographicOf(direction: Vector3): { latDeg: number; lonDeg: number } {
  const n = direction.clone().normalize();
  return { latDeg: Math.asin(Math.max(-1, Math.min(1, n.y))) / DEG, lonDeg: Math.atan2(-n.z, n.x) / DEG };
}
