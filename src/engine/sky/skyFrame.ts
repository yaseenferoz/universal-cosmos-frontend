import { earthOrientationAt } from "../coordinates/EarthOrientation";
import { tdbJulianCenturies, utcToTdbMs } from "../ephemeris/time";

/**
 * The observer's sky: directions in the J2000 equatorial frame (x to the equinox, z to the
 * celestial pole) turned into the local east, north, up frame for a place and an instant.
 *
 * Measured models: IAU 1976 precession (Meeus, Astronomical Algorithms, 2nd ed., ch. 21) and the
 * USNO approximation of Greenwich mean sidereal time (engine/coordinates/EarthOrientation.ts,
 * UTC standing in for UT1). Left out: nutation (under 20″), aberration (under 21″) and polar
 * motion. Refraction (Sæmundsson 1986) and airmass (Kasten & Young 1989) are standard
 * empirical formulas for an average atmosphere, not a measurement at the place.
 */

export type Vec3 = [number, number, number];
/** Row-major 3 × 3 matrix. */
export type Mat3 = [number, number, number, number, number, number, number, number, number];

export const DEG = Math.PI / 180;
/** IAU 1976 mean obliquity of the ecliptic at J2000. */
export const OBLIQUITY_J2000 = 23.4392911 * DEG;

export const dot = (a: Readonly<Vec3>, b: Readonly<Vec3>) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const cross = (a: Readonly<Vec3>, b: Readonly<Vec3>): Vec3 =>
  [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export function normalize(v: Readonly<Vec3>): Vec3 {
  const length = Math.hypot(v[0], v[1], v[2]) || 1;
  return [v[0] / length, v[1] / length, v[2] / length];
}
export const applyMat3 = (m: Readonly<Mat3>, v: Readonly<Vec3>): Vec3 =>
  [m[0] * v[0] + m[1] * v[1] + m[2] * v[2], m[3] * v[0] + m[4] * v[1] + m[5] * v[2], m[6] * v[0] + m[7] * v[1] + m[8] * v[2]];
/** Transpose times vector (the inverse, for a rotation). */
export const applyTransposed = (m: Readonly<Mat3>, v: Readonly<Vec3>): Vec3 =>
  [m[0] * v[0] + m[3] * v[1] + m[6] * v[2], m[1] * v[0] + m[4] * v[1] + m[7] * v[2], m[2] * v[0] + m[5] * v[1] + m[8] * v[2]];
export function multiplyMat3(a: Readonly<Mat3>, b: Readonly<Mat3>): Mat3 {
  const out = new Array<number>(9) as Mat3;
  for (let r = 0; r < 3; r++)
    for (let c = 0; c < 3; c++) out[r * 3 + c] = a[r * 3] * b[c] + a[r * 3 + 1] * b[3 + c] + a[r * 3 + 2] * b[6 + c];
  return out;
}
export const angleBetweenDeg = (a: Readonly<Vec3>, b: Readonly<Vec3>) =>
  Math.atan2(Math.hypot(...cross(a, b)), dot(a, b)) / DEG;

/** Unit vector for right ascension and declination, degrees. */
export function equatorialUnit(raDeg: number, decDeg: number): Vec3 {
  const ra = raDeg * DEG, dec = decDeg * DEG;
  return [Math.cos(dec) * Math.cos(ra), Math.cos(dec) * Math.sin(ra), Math.sin(dec)];
}

/** Right ascension (0–360) and declination of a direction, degrees. */
export function raDecOf(v: Readonly<Vec3>): { raDeg: number; decDeg: number } {
  const n = normalize(v);
  return { raDeg: ((Math.atan2(n[1], n[0]) / DEG) + 360) % 360, decDeg: Math.asin(Math.max(-1, Math.min(1, n[2]))) / DEG };
}

/** J2000 ecliptic (astronomical axes: z to the ecliptic pole) → J2000 equatorial. */
export function eclipticToEquatorial(v: Readonly<Vec3>): Vec3 {
  const c = Math.cos(OBLIQUITY_J2000), s = Math.sin(OBLIQUITY_J2000);
  return [v[0], v[1] * c - v[2] * s, v[1] * s + v[2] * c];
}

/** J2000 equatorial → equator and equinox of date: IAU 1976 precession angles ζ, z, θ (Meeus 21.2). */
export function precessionMatrix(utcMs: number): Mat3 {
  const t = tdbJulianCenturies(utcToTdbMs(utcMs));
  const zeta = (2306.2181 * t + 0.30188 * t * t + 0.017998 * t ** 3) / 3600 * DEG;
  const z = (2306.2181 * t + 1.09468 * t * t + 0.018203 * t ** 3) / 3600 * DEG;
  const theta = (2004.3109 * t - 0.42665 * t * t - 0.041833 * t ** 3) / 3600 * DEG;
  const cZeta = Math.cos(zeta), sZeta = Math.sin(zeta), cZ = Math.cos(z), sZ = Math.sin(z);
  const cTheta = Math.cos(theta), sTheta = Math.sin(theta);
  return [
    cZeta * cTheta * cZ - sZeta * sZ, -sZeta * cTheta * cZ - cZeta * sZ, -sTheta * cZ,
    cZeta * cTheta * sZ + sZeta * cZ, -sZeta * cTheta * sZ + cZeta * cZ, -sTheta * sZ,
    cZeta * sTheta, -sZeta * sTheta, cTheta,
  ];
}

/** Local sidereal angle (radians): Greenwich mean sidereal time plus east longitude. */
export function localSiderealRadians(utcMs: number, lonDeg: number): number {
  return earthOrientationAt(utcMs).spinRadians + lonDeg * DEG;
}

/** Equator of date → local east, north, up (rows E, N, U). */
export function horizonMatrix(latDeg: number, siderealRadians: number): Mat3 {
  const phi = latDeg * DEG, c = Math.cos(siderealRadians), s = Math.sin(siderealRadians);
  const cPhi = Math.cos(phi), sPhi = Math.sin(phi);
  return [
    -s, c, 0,
    -sPhi * c, -sPhi * s, cPhi,
    cPhi * c, cPhi * s, sPhi,
  ];
}

export interface SkyFrame {
  utcMs: number;
  latDeg: number;
  lonDeg: number;
  /** J2000 equatorial → equator of date. */
  precession: Mat3;
  /** J2000 equatorial → local east, north, up: what the renderer uses. */
  toHorizon: Mat3;
  siderealRadians: number;
}

export function skyFrame(utcMs: number, latDeg: number, lonDeg: number): SkyFrame {
  const precession = precessionMatrix(utcMs);
  const siderealRadians = localSiderealRadians(utcMs, lonDeg);
  return { utcMs, latDeg, lonDeg, precession, toHorizon: multiplyMat3(horizonMatrix(latDeg, siderealRadians), precession), siderealRadians };
}

/** WGS 84 flattening; the Moon's parallax needs the observer's place on the ellipsoid. */
const EARTH_RADIUS_KM = 6378.137;
const POLAR_RATIO = 1 - 1 / 298.257223563;

/** The observer's geocentric position, km, in the J2000 equatorial frame (sea level; Meeus 11). */
export function observerGeocentricKm(frame: SkyFrame): Vec3 {
  const phi = frame.latDeg * DEG;
  const u = Math.atan(POLAR_RATIO * Math.tan(phi));
  const rhoCos = Math.cos(u), rhoSin = POLAR_RATIO * Math.sin(u);
  const ofDate: Vec3 = [
    EARTH_RADIUS_KM * rhoCos * Math.cos(frame.siderealRadians),
    EARTH_RADIUS_KM * rhoCos * Math.sin(frame.siderealRadians),
    EARTH_RADIUS_KM * rhoSin,
  ];
  return applyTransposed(frame.precession, ofDate);
}

/** East, north, up unit vector for an altitude and an azimuth (from north through east), degrees. */
export function enuOf(altitudeDeg: number, azimuthDeg: number): Vec3 {
  const alt = altitudeDeg * DEG, az = azimuthDeg * DEG;
  return [Math.cos(alt) * Math.sin(az), Math.cos(alt) * Math.cos(az), Math.sin(alt)];
}

export function altAzOf(enu: Readonly<Vec3>): { altitudeDeg: number; azimuthDeg: number } {
  const n = normalize(enu);
  return {
    altitudeDeg: Math.asin(Math.max(-1, Math.min(1, n[2]))) / DEG,
    azimuthDeg: ((Math.atan2(n[0], n[1]) / DEG) + 360) % 360,
  };
}

/** Geometric altitude and azimuth of a J2000 direction for the frame. */
export function horizontalOfJ2000(frame: SkyFrame, direction: Readonly<Vec3>): { altitudeDeg: number; azimuthDeg: number } {
  return altAzOf(applyMat3(frame.toHorizon, direction));
}

/**
 * Refraction, degrees, for a true (airless) altitude: Sæmundsson (1986), 10 °C and 1010 hPa.
 * About 0.48° at the horizon and 1′ at 45°. Below −1° it is held at its −1° value.
 */
export function refractionDeg(trueAltitudeDeg: number): number {
  const h = Math.max(-1, trueAltitudeDeg);
  return 1.02 / Math.tan((h + 10.3 / (h + 5.11)) * DEG) / 60;
}

/** Relative airmass for an apparent altitude, degrees (Kasten & Young 1989; about 38 at the horizon). */
export function airmass(apparentAltitudeDeg: number): number {
  const h = Math.max(0, apparentAltitudeDeg);
  return 1 / (Math.sin(h * DEG) + 0.50572 * (h + 6.07995) ** -1.6364);
}

/** V-band extinction for a low-altitude site in clear air, magnitudes per airmass. */
export const EXTINCTION_PER_AIRMASS = 0.25;

/** How much fainter an object looks at this apparent altitude than it would at the zenith, magnitudes. */
export function extinctionMag(apparentAltitudeDeg: number, k = EXTINCTION_PER_AIRMASS): number {
  return k * (airmass(apparentAltitudeDeg) - 1);
}

/** Extinction per airmass in red, green and blue light (Rayleigh scattering grows toward blue), magnitudes. */
const EXTINCTION_RGB = [0.6, 1, 1.5].map((share) => share * EXTINCTION_PER_AIRMASS);

/**
 * Display colour and dimming of a bright disc (the Sun, the Moon) at an apparent altitude:
 * per-channel extinction, scaled to 1 in the strongest channel, times an overall dimming.
 * Both are compressed (×0.3 and ×0.12 of the full magnitudes) because a screen cannot show
 * the eye's range; the result reddens a rising Moon or a setting Sun without hiding it.
 */
export function discTint(apparentAltitudeDeg: number): [number, number, number] {
  const extra = airmass(apparentAltitudeDeg) - 1;
  const channels = EXTINCTION_RGB.map((k) => 10 ** (-0.4 * k * extra * 0.3));
  const strongest = Math.max(...channels);
  const dim = 10 ** (-0.4 * EXTINCTION_PER_AIRMASS * extra * 0.12);
  return [channels[0] / strongest * dim, channels[1] / strongest * dim, channels[2] / strongest * dim];
}

/** Where the view points and how wide it is. */
export interface SkyView {
  altitudeDeg: number;
  azimuthDeg: number;
  /** Field across the screen's shorter side, degrees. */
  fovDeg: number;
}

export interface ViewAxes {
  forward: Vec3;
  right: Vec3;
  up: Vec3;
}

/** The view's axes in east, north, up, with the zenith up the screen (right stays horizontal). */
export function viewAxes(altitudeDeg: number, azimuthDeg: number): ViewAxes {
  const forward = enuOf(altitudeDeg, azimuthDeg);
  const az = azimuthDeg * DEG;
  const right: Vec3 = [Math.cos(az), -Math.sin(az), 0];
  return { forward, right, up: cross(right, forward) };
}

/** Pixels per unit of stereographic radius, for a view `shortPx` pixels across its shorter side. */
export function projectionScale(fovDeg: number, shortPx: number): number {
  return shortPx / 2 / (2 * Math.tan((fovDeg / 4) * DEG));
}

/**
 * Stereographic projection (conformal: shapes and angles stay true across the field), as pixel
 * offsets from the view centre, x right and y up. Null for directions too far behind the view.
 */
export function project(axes: ViewAxes, scale: number, direction: Readonly<Vec3>): { x: number; y: number } | null {
  const cz = dot(direction, axes.forward);
  if (cz < -0.95) return null;
  const k = (2 * scale) / (1 + cz);
  return { x: dot(direction, axes.right) * k, y: dot(direction, axes.up) * k };
}

/** The direction (east, north, up) under a pixel offset from the view centre: the inverse of `project`. */
export function unproject(axes: ViewAxes, scale: number, x: number, y: number): Vec3 {
  const X = x / scale, Y = y / scale, rho2 = X * X + Y * Y;
  const cz = (4 - rho2) / (4 + rho2), cx = (4 * X) / (4 + rho2), cy = (4 * Y) / (4 + rho2);
  return normalize([
    cx * axes.right[0] + cy * axes.up[0] + cz * axes.forward[0],
    cx * axes.right[1] + cy * axes.up[1] + cz * axes.forward[1],
    cx * axes.right[2] + cy * axes.up[2] + cz * axes.forward[2],
  ]);
}
