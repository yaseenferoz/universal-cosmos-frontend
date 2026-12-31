import { NEUTRON_STAR_MASS_SOLAR } from "./pulsarGeometry";
import type { Pulsar, PulsarOrbitElements } from "./pulsars";

/**
 * A binary pulsar's orbit, from its timing elements (pulsars.ts, PulsarOrbitElements): sizes,
 * masses, the positions of both bodies at a given time, and the gravitational-wave merger time.
 *
 * Units: km, solar masses, days; times are MJD. "Sky axes" are [along the line of nodes (position
 * angle Ω), across it in the sky (Ω + 90°), away from us]. As in pulsar timing, the pulsar's
 * distance along our line of sight is r sin(ω + ν) sin i: at the ascending node it moves away.
 *
 * Approximations: a Keplerian ellipse whose periastron advances and whose period changes at the
 * measured rates; the pulsar's mass is taken as 1.4 M☉. Extrapolating the orbital phase from the
 * catalogue's epoch is exact only for orbits as steady as the timing model; black-widow orbits,
 * for instance, wander by seconds to minutes.
 */

/** G M☉ / c³, seconds. */
export const SOLAR_MASS_SECONDS = 4.925490947e-6;
const LIGHT_SECOND_KM = 299_792.458;
const DAY_S = 86_400;
const JULIAN_YEAR_DAYS = 365.25;
/** J2000.0 as an MJD: the stand-in epoch when the catalogue gives none. */
const J2000_MJD = 51_544.5;
/** Without a measured inclination or masses, the median of randomly oriented orbits. */
export const ASSUMED_INCLINATION_DEG = 60;
/** Below this mass (13 Jupiter masses) an ultra-light companion is a planet. */
const PLANET_MAX_SOLAR = 0.0124;
const SOLAR_RADIUS_KM = 695_700;
const EARTH_MASS_SOLAR = 3.003e-6;
const EARTH_RADIUS_KM = 6_371;
const CHANDRASEKHAR_SOLAR = 1.44;

export type CompanionKind = "neutron star" | "white dwarf" | "main-sequence star" | "ultra-light star" | "planet" | "unknown";

export interface BinaryModel {
  elements: PulsarOrbitElements;
  companion: CompanionKind;
  /** ATNF marks the companion's type as uncertain. */
  companionUncertain: boolean;
  /** The mass function f = (m₂ sin i)³ / (m_p + m₂)², solar masses. */
  massFunctionSolar: number;
  pulsarMassSolar: number;
  companionMassSolar: number;
  companionMassFrom: "measured" | "periastron advance" | "mass function";
  inclinationDeg: number;
  inclinationFrom: "measured" | "masses" | "assumed";
  /** Position angle of the ascending node (deg), when measured. */
  nodeDeg: number | null;
  /** Semi-major axes of the pulsar's and the companion's orbits about the centre of mass, and their sum. */
  pulsarAxisKm: number;
  companionAxisKm: number;
  separationKm: number;
  /** Radius drawn for the companion, km (see companionRadiusKm). */
  companionRadiusKm: number;
  /** Time to merge by gravitational waves (years), for compact companions. */
  mergerYears: number | null;
  phaseKnown: boolean;
}

function companionKind(code: string | null, massSolar: number | null): { kind: CompanionKind; uncertain: boolean } {
  if (!code) return { kind: "unknown", uncertain: false };
  const uncertain = code.includes("?");
  const kind: CompanionKind = code.startsWith("NS") ? "neutron star" : /^(He|CO|ONeMg)/.test(code) ? "white dwarf"
    : code.startsWith("MS") ? "main-sequence star" : code.startsWith("UL") ? (massSolar !== null && massSolar < PLANET_MAX_SOLAR ? "planet" : "ultra-light star") : "unknown";
  return { kind, uncertain };
}

/** f = 4π² x³ / (T☉ P²), with x = a₁ sin i / c in light-seconds and P in seconds. */
export function massFunction(axisLightSeconds: number, periodDays: number): number {
  const period = periodDays * DAY_S;
  return (4 * Math.PI ** 2 * axisLightSeconds ** 3) / (SOLAR_MASS_SECONDS * period ** 2);
}

/** Total mass from the periastron advance in general relativity: ω̇ = 3 (P/2π)^(−5/3) (T☉ M)^(2/3) / (1 − e²). */
export function totalMassFromAdvance(advanceDegPerYear: number, periodDays: number, eccentricity: number): number {
  const omegaDot = (advanceDegPerYear * Math.PI) / 180 / (JULIAN_YEAR_DAYS * DAY_S);
  const period = periodDays * DAY_S;
  return ((omegaDot * (1 - eccentricity ** 2)) / 3) ** 1.5 * (period / (2 * Math.PI)) ** 2.5 / SOLAR_MASS_SECONDS;
}

/** The companion mass for a mass function, pulsar mass and inclination (f rises with m₂, so bisect). */
export function companionMassFor(massFunctionSolar: number, pulsarMassSolar: number, sinInclination: number): number {
  let low = 1e-9, high = 1e3;
  for (let i = 0; i < 200; i++) {
    const mid = Math.sqrt(low * high);
    if ((mid * sinInclination) ** 3 / (pulsarMassSolar + mid) ** 2 < massFunctionSolar) low = mid;
    else high = mid;
  }
  return Math.sqrt(low * high);
}

/**
 * Time to merge by gravitational-wave emission (Peters 1964), with Mandel's (2021, RNAAS 5, 223)
 * fit for the eccentricity: T = T_c (1 − e²)^(7/2) (1 + 0.27 e¹⁰ + 0.33 e²⁰ + 0.2 e¹⁰⁰⁰), where
 * T_c = (5/256) a⁴ / (T☉³ m₁ m₂ M) seconds for a circular orbit of separation a in light-seconds
 * (masses in M☉). Years.
 */
export function mergerTimeYears(separationKm: number, eccentricity: number, m1: number, m2: number): number {
  const a = separationKm / LIGHT_SECOND_KM;
  const circular = ((5 / 256) * a ** 4) / (SOLAR_MASS_SECONDS ** 3 * m1 * m2 * (m1 + m2));
  const e = eccentricity;
  const seconds = circular * (1 - e * e) ** 3.5 * (1 + 0.27 * e ** 10 + 0.33 * e ** 20 + 0.2 * e ** 1000);
  return seconds / (JULIAN_YEAR_DAYS * DAY_S);
}

/**
 * Radius drawn for the companion (km). Neutron star: 12 km. White dwarf: Nauenberg's (1972)
 * zero-temperature mass–radius relation. Ultra-light star: its Roche lobe (Eggleton 1983), which
 * black-widow companions nearly fill. Planet: R ∝ M^0.27 for rocky worlds. Main-sequence star:
 * R ≈ M^0.8 below a solar mass, M^0.57 above (rough, illustrative).
 */
export function companionRadiusKm(kind: CompanionKind, massSolar: number, pulsarMassSolar: number, separationKm: number): number {
  if (kind === "neutron star") return 12;
  if (kind === "white dwarf") {
    const x = Math.min(massSolar, CHANDRASEKHAR_SOLAR * 0.98) / CHANDRASEKHAR_SOLAR;
    return 0.0112 * SOLAR_RADIUS_KM * Math.sqrt(x ** (-2 / 3) - x ** (2 / 3));
  }
  if (kind === "ultra-light star") {
    const q = massSolar / pulsarMassSolar, q3 = Math.cbrt(q);
    return (separationKm * 0.49 * q3 * q3) / (0.6 * q3 * q3 + Math.log(1 + q3));
  }
  if (kind === "planet") return EARTH_RADIUS_KM * (massSolar / EARTH_MASS_SOLAR) ** 0.27;
  return SOLAR_RADIUS_KM * massSolar ** (massSolar < 1 ? 0.8 : 0.57);
}

export function binaryModel(pulsar: Pick<Pulsar, "orbit" | "companion">): BinaryModel | null {
  const elements = pulsar.orbit;
  if (!elements) return null;
  const pulsarMass = NEUTRON_STAR_MASS_SOLAR;
  const f = massFunction(elements.projectedAxisLightSeconds, elements.periodDays);
  const measuredSin = elements.inclinationDeg !== null ? Math.sin((elements.inclinationDeg * Math.PI) / 180) : elements.sinInclination;
  const parsed = companionKind(pulsar.companion, elements.companionMassSolar);
  const uncertain = parsed.uncertain;
  let kind = parsed.kind;
  let companionMass: number, massFrom: BinaryModel["companionMassFrom"];
  if (elements.companionMassSolar !== null) {
    companionMass = elements.companionMassSolar;
    massFrom = "measured";
  } else if (kind === "neutron star" && elements.periastronAdvanceDegPerYear !== null && elements.periastronAdvanceDegPerYear > 0 &&
    totalMassFromAdvance(elements.periastronAdvanceDegPerYear, elements.periodDays, elements.eccentricity) - pulsarMass > 0.1) {
    // For two neutron stars the advance is relativistic and gives the total mass.
    companionMass = totalMassFromAdvance(elements.periastronAdvanceDegPerYear, elements.periodDays, elements.eccentricity) - pulsarMass;
    massFrom = "periastron advance";
  } else {
    companionMass = companionMassFor(f, pulsarMass, measuredSin ?? Math.sin((ASSUMED_INCLINATION_DEG * Math.PI) / 180));
    massFrom = "mass function";
  }
  if (kind === "ultra-light star" && companionMass < PLANET_MAX_SOLAR) kind = "planet";
  let inclination: number, inclinationFrom: BinaryModel["inclinationFrom"];
  if (elements.inclinationDeg !== null) {
    inclination = elements.inclinationDeg;
    inclinationFrom = "measured";
  } else if (measuredSin !== null) {
    inclination = (Math.asin(Math.min(1, measuredSin)) * 180) / Math.PI;
    inclinationFrom = "measured";
  } else if (massFrom !== "mass function") {
    // Both masses known: the mass function fixes sin i.
    const sin = Math.min(1, Math.cbrt(f * (pulsarMass + companionMass) ** 2) / companionMass);
    inclination = (Math.asin(sin) * 180) / Math.PI;
    inclinationFrom = "masses";
  } else {
    inclination = ASSUMED_INCLINATION_DEG;
    inclinationFrom = "assumed";
  }
  const sin = Math.max(1e-3, Math.abs(Math.sin((inclination * Math.PI) / 180)));
  const pulsarAxis = (elements.projectedAxisLightSeconds * LIGHT_SECOND_KM) / sin;
  const companionAxis = (pulsarAxis * pulsarMass) / companionMass;
  const separation = pulsarAxis + companionAxis;
  const compact = kind === "neutron star" || kind === "white dwarf";
  return {
    elements, companion: kind, companionUncertain: uncertain, massFunctionSolar: f, pulsarMassSolar: pulsarMass,
    companionMassSolar: companionMass, companionMassFrom: massFrom, inclinationDeg: inclination, inclinationFrom,
    nodeDeg: elements.nodeDeg, pulsarAxisKm: pulsarAxis, companionAxisKm: companionAxis, separationKm: separation,
    companionRadiusKm: companionRadiusKm(kind, companionMass, pulsarMass, separation),
    mergerYears: compact ? mergerTimeYears(separation, elements.eccentricity, pulsarMass, companionMass) : null,
    phaseKnown: elements.periastronMjd !== null,
  };
}

/** Camera distance (km) from the pulsar that shows the whole orbit: the companion gets as far as a(1 + e). */
export function orbitViewKm(model: BinaryModel): number {
  return 2.6 * model.separationKm * (1 + model.elements.eccentricity);
}

/** Solves Kepler's equation E − e sin E = M (Newton's method). */
export function eccentricAnomaly(mean: number, e: number): number {
  const m = mean - 2 * Math.PI * Math.floor(mean / (2 * Math.PI));
  let E = e < 0.8 ? m : Math.PI;
  for (let i = 0; i < 30; i++) {
    const step = (E - e * Math.sin(E) - m) / (1 - e * Math.cos(E));
    E -= step;
    if (Math.abs(step) < 1e-12) break;
  }
  return E;
}

export interface OrbitState {
  /** The pulsar relative to the centre of mass, km, sky axes. */
  pulsar: [number, number, number];
  /** Longitude of periastron now (it advances), degrees. */
  periastronDeg: number;
  /** Orbital period now (it changes), days. */
  periodDays: number;
  /** Fraction of an orbit since periastron. */
  phase: number;
}

/** In-orbit basis vectors (sky axes) for periastron longitude ω: P̂ toward periastron, Q̂ 90° on in the direction of motion. */
export function perifocalBasis(inclinationDeg: number, periastronDeg: number): { p: [number, number, number]; q: [number, number, number] } {
  const i = (inclinationDeg * Math.PI) / 180, w = (periastronDeg * Math.PI) / 180;
  // Line of nodes l̂ = (1, 0, 0); in the orbit plane 90° on: (0, cos i, sin i).
  return {
    p: [Math.cos(w), Math.sin(w) * Math.cos(i), Math.sin(w) * Math.sin(i)],
    q: [-Math.sin(w), Math.cos(w) * Math.cos(i), Math.cos(w) * Math.sin(i)],
  };
}

/** Where the pulsar is on its orbit at a time (MJD). */
export function orbitState(model: BinaryModel, mjd: number): OrbitState {
  const { elements } = model;
  const t = mjd - (elements.periastronMjd ?? J2000_MJD);
  const pbdot = elements.periodDerivative ?? 0;
  const orbits = t / elements.periodDays;
  // Phase with a steadily changing period: N = t/P − ½ Ṗ (t/P)².
  const turns = orbits - 0.5 * pbdot * orbits * orbits;
  const phase = turns - Math.floor(turns);
  const e = elements.eccentricity;
  const E = eccentricAnomaly(2 * Math.PI * phase, e);
  const periastronDeg = elements.periastronDeg + ((elements.periastronAdvanceDegPerYear ?? 0) * t) / JULIAN_YEAR_DAYS;
  const { p, q } = perifocalBasis(model.inclinationDeg, periastronDeg);
  const x = model.pulsarAxisKm * (Math.cos(E) - e), y = model.pulsarAxisKm * Math.sqrt(1 - e * e) * Math.sin(E);
  return {
    pulsar: [x * p[0] + y * q[0], x * p[1] + y * q[1], x * p[2] + y * q[2]],
    periastronDeg, periodDays: elements.periodDays * (1 + pbdot * orbits), phase,
  };
}
