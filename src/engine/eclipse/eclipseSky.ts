import { earthOrientationAt } from "../coordinates/EarthOrientation";
import { heliocentricEclipticKm } from "../ephemeris/analyticEphemeris";
import { tdbJulianCenturies, utcToTdbMs } from "../ephemeris/time";
import { KM_PER_AU } from "../ephemeris/planets";
import { ECLIPSE_BRIGHT_STARS } from "../../data/eclipses/brightStars";
import {
  besselianTime, discsFor, observerShadow, obscurationAt, sunPosition, withinElements,
  type BesselianElements,
} from "./besselian";

/**
 * The sky an observer sees during the eclipse. Measured inputs: the Sun and Moon from the
 * published Besselian elements (besselian.ts), the planets from the app's analytic ephemeris
 * (JPL approximate Keplerian elements; the same positions the 3D view draws) and bright stars
 * from SIMBAD J2000 positions, all precessed to the date. Not modelled: refraction, nutation,
 * aberration, light time and proper motion (each well under 0.1° here). Sky brightness and the
 * magnitude limit for seeing stars are illustrative models, not measurements.
 */

const DEG = Math.PI / 180;
/** IAU 1976 obliquity of the ecliptic at J2000. */
const OBLIQUITY_J2000 = 23.4392911 * DEG;
/** Solar radius, km (IAU 2015 nominal). */
const SUN_RADIUS_KM = 695_700;

export interface SkyObject {
  id: string;
  name: string;
  kind: "planet" | "star";
  altitudeDeg: number;
  azimuthDeg: number;
  magnitude: number;
}

/** A direction in the observer's local east, north, up axes (unit vector). */
export type Enu = readonly [number, number, number];

/** Looking at the Sun with the zenith up: the view axis and the screen's right and up directions. */
export interface ViewBasis {
  forward: Enu;
  right: Enu;
  up: Enu;
}

export interface EclipseSkyState {
  /** False outside the elements' window or when the Moon's disc does not reach the Sun. */
  eclipsed: boolean;
  sunAltitudeDeg: number;
  sunAzimuthDeg: number;
  /** The Sun's apparent radius, degrees. */
  sunRadiusDeg: number;
  /** Moon radius and centre offset in solar radii; position angle from celestial north through east (radians). */
  moonRadius: number;
  separation: number;
  positionAngle: number;
  /** Share of the Sun's disc covered (0–1). */
  obscuration: number;
  total: boolean;
  basis: ViewBasis;
  /** The Moon's centre from the Sun's on screen (x right, y up), solar radii. */
  moonX: number;
  moonY: number;
}

/** IAU 1976 precession of J2000 right ascension and declination to the equator and equinox of date (Meeus 21.3). */
export function precessFromJ2000(raDeg: number, decDeg: number, utcMs: number): { raDeg: number; decDeg: number } {
  const t = tdbJulianCenturies(utcToTdbMs(utcMs));
  const zeta = (2306.2181 * t + 0.30188 * t * t + 0.017998 * t ** 3) / 3600 * DEG;
  const z = (2306.2181 * t + 1.09468 * t * t + 0.018203 * t ** 3) / 3600 * DEG;
  const theta = (2004.3109 * t - 0.42665 * t * t - 0.041833 * t ** 3) / 3600 * DEG;
  const ra = raDeg * DEG, dec = decDeg * DEG;
  const a = Math.cos(dec) * Math.sin(ra + zeta);
  const b = Math.cos(theta) * Math.cos(dec) * Math.cos(ra + zeta) - Math.sin(theta) * Math.sin(dec);
  const c = Math.sin(theta) * Math.cos(dec) * Math.cos(ra + zeta) + Math.cos(theta) * Math.sin(dec);
  return { raDeg: ((Math.atan2(a, b) + z) / DEG + 360) % 360, decDeg: Math.asin(Math.max(-1, Math.min(1, c))) / DEG };
}

/** Altitude and azimuth (from north through east), degrees, of a direction of date, using mean sidereal time. */
export function horizontalOf(raDeg: number, decDeg: number, latDeg: number, lonDeg: number, utcMs: number): { altitudeDeg: number; azimuthDeg: number } {
  const hourAngle = earthOrientationAt(utcMs).spinRadians + lonDeg * DEG - raDeg * DEG;
  const phi = latDeg * DEG, dec = decDeg * DEG;
  const altitude = Math.asin(Math.sin(phi) * Math.sin(dec) + Math.cos(phi) * Math.cos(dec) * Math.cos(hourAngle));
  const azimuth = Math.atan2(-Math.cos(dec) * Math.sin(hourAngle), Math.sin(dec) * Math.cos(phi) - Math.cos(dec) * Math.cos(hourAngle) * Math.sin(phi));
  return { altitudeDeg: altitude / DEG, azimuthDeg: (azimuth / DEG + 360) % 360 };
}

const PLANETS = [
  // Meeus, Astronomical Algorithms (2nd ed.) 41: Astronomical Almanac 1984 magnitudes, phase angle i in degrees.
  { id: "mercury", name: "Mercury", magnitude: (i: number) => -0.42 + 0.038 * i - 0.000273 * i * i + 0.000002 * i ** 3 },
  { id: "venus", name: "Venus", magnitude: (i: number) => -4.4 + 0.0009 * i + 0.000239 * i * i - 0.00000065 * i ** 3 },
  { id: "mars", name: "Mars", magnitude: (i: number) => -1.52 + 0.016 * i },
  { id: "jupiter", name: "Jupiter", magnitude: (i: number) => -9.4 + 0.005 * i },
  // Rings left out: in 2027 they are close to edge-on (the plane crossing was in 2025).
  { id: "saturn", name: "Saturn", magnitude: () => -8.88 },
] as const;

/** Geocentric right ascension and declination of date and the apparent magnitude of the five naked-eye planets. */
export function planetsAt(utcMs: number): { id: string; name: string; raDeg: number; decDeg: number; magnitude: number }[] {
  const tdbMs = utcToTdbMs(utcMs);
  const earth = heliocentricEclipticKm("earth", tdbMs);
  if (!earth) return [];
  const earthSun = Math.hypot(earth.x, earth.y, earth.z) / KM_PER_AU;
  return PLANETS.flatMap((planet) => {
    const helio = heliocentricEclipticKm(planet.id, tdbMs);
    if (!helio) return [];
    const gx = helio.x - earth.x, gy = helio.y - earth.y, gz = helio.z - earth.z;
    const delta = Math.hypot(gx, gy, gz) / KM_PER_AU;
    const r = Math.hypot(helio.x, helio.y, helio.z) / KM_PER_AU;
    // Ecliptic J2000 → equatorial J2000, then precessed to the date.
    const y = gy * Math.cos(OBLIQUITY_J2000) - gz * Math.sin(OBLIQUITY_J2000);
    const z = gy * Math.sin(OBLIQUITY_J2000) + gz * Math.cos(OBLIQUITY_J2000);
    const ra = (Math.atan2(y, gx) / DEG + 360) % 360;
    const dec = Math.asin(z / Math.hypot(gx, gy, gz)) / DEG;
    const ofDate = precessFromJ2000(ra, dec, utcMs);
    const phase = Math.acos(Math.max(-1, Math.min(1, (r * r + delta * delta - earthSun * earthSun) / (2 * r * delta)))) / DEG;
    return [{ id: planet.id, name: planet.name, ...ofDate, magnitude: planet.magnitude(phase) + 5 * Math.log10(r * delta) }];
  });
}

/** Planets and bright stars above the horizon for the observer, brightest first. */
export function skyObjects(utcMs: number, latDeg: number, lonDeg: number): SkyObject[] {
  const planets = planetsAt(utcMs).map((planet) => ({ ...planet, kind: "planet" as const }));
  const stars = ECLIPSE_BRIGHT_STARS.map((star) => ({
    id: star.id, name: star.name, kind: "star" as const, magnitude: star.magnitude,
    ...precessFromJ2000(star.raDeg, star.decDeg, utcMs),
  }));
  return [...planets, ...stars]
    .map((object) => ({ id: object.id, name: object.name, kind: object.kind, magnitude: object.magnitude, ...horizontalOf(object.raDeg, object.decDeg, latDeg, lonDeg, utcMs) }))
    .filter((object) => object.altitudeDeg > -1)
    .sort((a, b) => a.magnitude - b.magnitude);
}

/** The Sun's apparent radius, degrees, from the ephemeris Earth–Sun distance. */
export function sunRadiusDeg(utcMs: number): number {
  const earth = heliocentricEclipticKm("earth", utcToTdbMs(utcMs));
  const distance = earth ? Math.hypot(earth.x, earth.y, earth.z) : KM_PER_AU;
  return Math.asin(SUN_RADIUS_KM / distance) / DEG;
}

export function enu(altitudeDeg: number, azimuthDeg: number): Enu {
  const alt = altitudeDeg * DEG, az = azimuthDeg * DEG;
  return [Math.cos(alt) * Math.sin(az), Math.cos(alt) * Math.cos(az), Math.sin(alt)];
}

const dot = (a: Enu, b: Enu) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a: Enu, b: Enu): Enu => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
/** The part of v perpendicular to the unit vector s, normalised (null when v is along s). */
function tangent(v: Enu, s: Enu): Enu | null {
  const k = dot(v, s);
  const t: Enu = [v[0] - k * s[0], v[1] - k * s[1], v[2] - k * s[2]];
  const length = Math.hypot(t[0], t[1], t[2]);
  return length < 1e-9 ? null : [t[0] / length, t[1] / length, t[2] / length];
}

/** Facing the direction with the zenith up (north up when it is overhead): east is on the left when facing south. */
export function viewBasis(altitudeDeg: number, azimuthDeg: number): ViewBasis {
  const forward = enu(altitudeDeg, azimuthDeg);
  const up = tangent([0, 0, 1], forward) ?? tangent([0, 1, 0], forward) ?? [0, 1, 0];
  return { forward, right: cross(forward, up), up };
}

/** Screen position (x right, y up) of a direction on a stereographic view centred on basis.forward; null behind the viewer. */
export function stereographic(direction: Enu, basis: ViewBasis): { x: number; y: number } | null {
  const z = dot(direction, basis.forward);
  if (z <= -0.95) return null;
  return { x: (2 * dot(direction, basis.right)) / (1 + z), y: (2 * dot(direction, basis.up)) / (1 + z) };
}

/** The Sun, the Moon's disc on it and the orientation of the sky for an observer at a UTC instant. */
export function eclipseSkyAt(
  elements: BesselianElements, deltaTSeconds: number, utcMs: number, latDeg: number, lonDeg: number,
): EclipseSkyState {
  const radius = sunRadiusDeg(utcMs);
  const t = besselianTime(elements, utcMs, deltaTSeconds);
  if (!withinElements(elements, t) || !Number.isFinite(t)) {
    // Outside the elements the Sun still has its place in the sky (USNO approximate position).
    const orientation = earthOrientationAt(utcMs);
    const sunRa = ((orientation.subsolarLongitudeDeg * DEG + orientation.spinRadians) / DEG + 360) % 360;
    const sun = horizontalOf(sunRa, orientation.subsolarLatitudeDeg, latDeg, lonDeg, utcMs);
    return {
      eclipsed: false, sunAltitudeDeg: sun.altitudeDeg, sunAzimuthDeg: sun.azimuthDeg, sunRadiusDeg: radius,
      moonRadius: 0, separation: Number.POSITIVE_INFINITY, positionAngle: 0, obscuration: 0, total: false,
      basis: viewBasis(sun.altitudeDeg, sun.azimuthDeg), moonX: Number.POSITIVE_INFINITY, moonY: 0,
    };
  }
  const observer = observerShadow(elements, t, deltaTSeconds, latDeg, lonDeg);
  const discs = discsFor(observer);
  const sun = sunPosition(observer, latDeg);
  const obscuration = obscurationAt(observer);
  const basis = viewBasis(sun.altitudeDeg, sun.azimuthDeg);
  // Celestial north and east at the Sun: toward the pole, and north × line of sight.
  const phi = latDeg * DEG;
  const north = tangent([0, Math.cos(phi), Math.sin(phi)], basis.forward) ?? basis.up;
  const east = cross(north, basis.forward);
  const along = discs.separation * Math.cos(discs.positionAngle);
  const across = discs.separation * Math.sin(discs.positionAngle);
  const offset: Enu = [
    along * north[0] + across * east[0],
    along * north[1] + across * east[1],
    along * north[2] + across * east[2],
  ];
  return {
    eclipsed: obscuration > 0,
    sunAltitudeDeg: sun.altitudeDeg,
    sunAzimuthDeg: sun.azimuthDeg,
    sunRadiusDeg: radius,
    ...discs,
    obscuration,
    total: discs.moonRadius >= 1 && discs.separation <= discs.moonRadius - 1,
    basis,
    moonX: dot(offset, basis.right),
    moonY: dot(offset, basis.up),
  };
}

/**
 * Illustrative sky brightness, 0 (night) to 1 (full daylight): logarithmic in the share of the
 * Sun left uncovered, with a floor for totality's coronal light, as the dark-adapting eye sees it.
 */
export function skyBrightness(obscuration: number, total: boolean): number {
  if (total) return 0.04;
  const uncovered = Math.max(1e-6, 1 - obscuration);
  return Math.max(0.04, Math.min(1, 1 + Math.log10(uncovered) / 5));
}

/** Illustrative faintest magnitude visible against that sky (−5: nothing shows in full daylight). */
export function limitingMagnitude(brightness: number): number {
  return -5 + 7 * (1 - Math.max(0, Math.min(1, brightness)));
}
