import { heliocentricEclipticKm } from "../ephemeris/analyticEphemeris";
import { moonGeocentricKm } from "../ephemeris/moon";
import { KM_PER_AU } from "../ephemeris/planets";
import { utcToTdbMs } from "../ephemeris/time";
import type { ObjectId } from "../../types/celestial";
import {
  DEG, angleBetweenDeg, dot, eclipticToEquatorial, equatorialUnit, normalize, observerGeocentricKm,
  type SkyFrame, type Vec3,
} from "./skyFrame";

/**
 * The Sun, the Moon and the planets as one observer sees them. Positions come from the app's
 * analytic ephemeris: JPL approximate Keplerian elements for the planets (E. M. Standish, valid
 * 1800–2050) and the truncated ELP-2000/82 lunar theory (Meeus ch. 47). The Moon is topocentric
 * (seen from the observer, not from Earth's centre: up to 1° different). Light time and planetary
 * parallax are left out (each under 25″). Magnitudes: Astronomical Almanac 1984 formulas as given
 * by Meeus ch. 41, with Saturn's rings; the Moon from Krisciunas & Schaefer (1991) eqn. 9.
 */

export type SkyBodyId = "sun" | "moon" | "mercury" | "venus" | "mars" | "jupiter" | "saturn" | "uranus" | "neptune";

export interface SkyBody {
  id: SkyBodyId;
  name: string;
  kind: "sun" | "moon" | "planet";
  /** Unit vector, J2000 equatorial, from the observer. */
  direction: Vec3;
  distanceKm: number;
  /** Apparent visual magnitude above the atmosphere. */
  magnitude: number;
  /** Apparent angular radius, degrees. */
  radiusDeg: number;
  /** Sun–body–observer angle, degrees (0 for the Sun). */
  phaseAngleDeg: number;
  /** Illuminated share of the disc, 0–1. */
  illuminated: number;
}

const SUN_RADIUS_KM = 695_700;
const MOON_RADIUS_KM = 1_737.4;
/** Saturn's north pole (IAU WGCCRE 2015, J2000 equatorial): the ring plane's normal. */
const SATURN_POLE = equatorialUnit(40.589, 83.537);

interface PlanetModel {
  id: Exclude<SkyBodyId, "sun" | "moon">;
  name: string;
  /** Equatorial radius, km. */
  radiusKm: number;
  /** Magnitude at 1 au from the Sun and the observer, for a phase angle i (degrees). */
  magnitude: (i: number) => number;
}

const PLANETS: readonly PlanetModel[] = [
  { id: "mercury", name: "Mercury", radiusKm: 2_440.5, magnitude: (i) => -0.42 + 0.038 * i - 0.000273 * i * i + 0.000002 * i ** 3 },
  { id: "venus", name: "Venus", radiusKm: 6_051.8, magnitude: (i) => -4.4 + 0.0009 * i + 0.000239 * i * i - 0.00000065 * i ** 3 },
  { id: "mars", name: "Mars", radiusKm: 3_396.2, magnitude: (i) => -1.52 + 0.016 * i },
  { id: "jupiter", name: "Jupiter", radiusKm: 71_492, magnitude: (i) => -9.4 + 0.005 * i },
  // The ring terms are added in saturnRingTerms.
  { id: "saturn", name: "Saturn", radiusKm: 60_268, magnitude: () => -8.88 },
  { id: "uranus", name: "Uranus", radiusKm: 25_559, magnitude: () => -7.19 },
  { id: "neptune", name: "Neptune", radiusKm: 24_764, magnitude: () => -6.87 },
];

const toEquatorialKm = (p: { x: number; y: number; z: number }): Vec3 => eclipticToEquatorial([p.x, p.y, p.z]);
const subtract = (a: Readonly<Vec3>, b: Readonly<Vec3>): Vec3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const length = (v: Readonly<Vec3>) => Math.hypot(v[0], v[1], v[2]);
const clampCos = (value: number) => Math.max(-1, Math.min(1, value));

/** The phase-angle law for the Moon (K&S 1991 eqn. 9, at the mean distance), magnitude. */
export function moonMagnitude(phaseAngleDeg: number, distanceKm = 384_400): number {
  const a = Math.abs(phaseAngleDeg);
  return -12.73 + 0.026 * a + 4e-9 * a ** 4 + 5 * Math.log10(distanceKm / 384_400);
}

/**
 * Saturn's ring tilt B toward the observer (degrees, + when the north face is seen) and the
 * difference ΔU between the Sun's and the observer's longitudes in the ring plane (degrees).
 */
export function saturnRingGeometry(saturnFromSun: Readonly<Vec3>, saturnFromObserver: Readonly<Vec3>): { tiltDeg: number; deltaUDeg: number } {
  const toObserver = normalize([-saturnFromObserver[0], -saturnFromObserver[1], -saturnFromObserver[2]]);
  const toSun = normalize([-saturnFromSun[0], -saturnFromSun[1], -saturnFromSun[2]]);
  const tiltDeg = Math.asin(clampCos(dot(SATURN_POLE, toObserver))) / DEG;
  const inPlane = (v: Vec3): Vec3 => {
    const d = dot(v, SATURN_POLE);
    return normalize([v[0] - d * SATURN_POLE[0], v[1] - d * SATURN_POLE[1], v[2] - d * SATURN_POLE[2]]);
  };
  return { tiltDeg, deltaUDeg: angleBetweenDeg(inPlane(toObserver), inPlane(toSun)) };
}

/** Saturn's magnitude terms for its rings (Meeus 41): 0.044|ΔU| − 2.60 sin|B| + 1.25 sin²B. */
export function saturnRingTerms(tiltDeg: number, deltaUDeg: number): number {
  const b = Math.abs(tiltDeg) * DEG;
  return 0.044 * Math.abs(deltaUDeg) - 2.6 * Math.sin(b) + 1.25 * Math.sin(b) ** 2;
}

/** The Sun, the Moon and the seven planets for the frame's observer, in that order. */
export function solarSystemSky(frame: SkyFrame): SkyBody[] {
  const tdbMs = utcToTdbMs(frame.utcMs);
  const earthHelio = heliocentricEclipticKm("earth", tdbMs);
  if (!earthHelio) return [];
  const earth = toEquatorialKm(earthHelio);
  const observer = observerGeocentricKm(frame);
  // The observer's heliocentric position.
  const here: Vec3 = [earth[0] + observer[0], earth[1] + observer[1], earth[2] + observer[2]];
  const sunVector: Vec3 = [-here[0], -here[1], -here[2]];
  const sunDistance = length(sunVector);
  const bodies: SkyBody[] = [{
    id: "sun", name: "Sun", kind: "sun", direction: normalize(sunVector), distanceKm: sunDistance,
    magnitude: -26.74 + 5 * Math.log10(sunDistance / KM_PER_AU), radiusDeg: Math.asin(SUN_RADIUS_KM / sunDistance) / DEG,
    phaseAngleDeg: 0, illuminated: 1,
  }];

  const moonGeo = toEquatorialKm(moonGeocentricKm(tdbMs));
  const moonVector = subtract(moonGeo, observer);
  const moonDistance = length(moonVector);
  // Sun–Moon–observer angle, from the Moon's position relative to the Sun.
  const moonToSun = subtract(sunVector, moonVector), moonToObserver: Vec3 = [-moonVector[0], -moonVector[1], -moonVector[2]];
  const moonPhase = angleBetweenDeg(moonToSun, moonToObserver);
  bodies.push({
    id: "moon", name: "Moon", kind: "moon", direction: normalize(moonVector), distanceKm: moonDistance,
    magnitude: moonMagnitude(moonPhase, moonDistance), radiusDeg: Math.asin(MOON_RADIUS_KM / moonDistance) / DEG,
    phaseAngleDeg: moonPhase, illuminated: (1 + Math.cos(moonPhase * DEG)) / 2,
  });

  for (const planet of PLANETS) {
    const helio = heliocentricEclipticKm(planet.id as ObjectId, tdbMs);
    if (!helio) continue;
    const fromSun = toEquatorialKm(helio);
    const fromObserver = subtract(fromSun, here);
    const delta = length(fromObserver), r = length(fromSun);
    const phase = angleBetweenDeg([-fromSun[0], -fromSun[1], -fromSun[2]], [-fromObserver[0], -fromObserver[1], -fromObserver[2]]);
    let magnitude = planet.magnitude(phase) + 5 * Math.log10((r / KM_PER_AU) * (delta / KM_PER_AU));
    if (planet.id === "saturn") {
      const rings = saturnRingGeometry(fromSun, fromObserver);
      magnitude += saturnRingTerms(rings.tiltDeg, rings.deltaUDeg);
    }
    bodies.push({
      id: planet.id, name: planet.name, kind: "planet", direction: normalize(fromObserver), distanceKm: delta,
      magnitude, radiusDeg: Math.asin(planet.radiusKm / delta) / DEG, phaseAngleDeg: phase, illuminated: (1 + Math.cos(phase * DEG)) / 2,
    });
  }
  return bodies;
}

/** The Sun's direction alone (J2000 equatorial, from the observer), for quick twilight sums. */
export function sunDirection(frame: SkyFrame): Vec3 | null {
  const earthHelio = heliocentricEclipticKm("earth", utcToTdbMs(frame.utcMs));
  if (!earthHelio) return null;
  const earth = toEquatorialKm(earthHelio);
  const observer = observerGeocentricKm(frame);
  return normalize([-(earth[0] + observer[0]), -(earth[1] + observer[1]), -(earth[2] + observer[2])]);
}

/** Name of the Moon's phase from its elongation (waxing when east of the Sun) and lit share. */
export function moonPhaseName(illuminated: number, waxing: boolean): string {
  if (illuminated < 0.02) return "New Moon";
  if (illuminated > 0.98) return "Full Moon";
  if (Math.abs(illuminated - 0.5) < 0.04) return waxing ? "First quarter" : "Last quarter";
  if (illuminated < 0.5) return waxing ? "Waxing crescent" : "Waning crescent";
  return waxing ? "Waxing gibbous" : "Waning gibbous";
}

/** True while the Moon is east of the Sun (right ascension ahead of it, within half a turn): waxing. */
export function moonWaxing(moon: Readonly<Vec3>, sun: Readonly<Vec3>): boolean {
  const moonRa = Math.atan2(moon[1], moon[0]), sunRa = Math.atan2(sun[1], sun[0]);
  const ahead = ((moonRa - sunRa) / DEG + 360) % 360;
  return ahead < 180;
}
