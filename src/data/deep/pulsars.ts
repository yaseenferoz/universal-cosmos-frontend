/**
 * Pulsars prepared by scripts/prepare-pulsars.py into public/deep/pulsars.json, from the ATNF
 * Pulsar Catalogue (Manchester et al. 2005; version in the file). Spin frequencies, their
 * derivatives, dispersion measures, associations and binary periods are as measured. Distances
 * follow the catalogue's best-estimate rule; most come from the dispersion measure through the
 * YMW16 model of the Galaxy's free electrons and are estimates.
 *
 * Quantities derived here from the spin (characteristic age, surface magnetic field, spin-down
 * power, light-cylinder radius) are the standard order-of-magnitude estimates for a rotating
 * magnetic dipole with a moment of inertia of 10^38 kg m² (10^45 g cm²). The geometry of the
 * close-up (beams, axes, polar caps) is in pulsarGeometry.ts.
 */

export type PulsarKind = "radio" | "millisecond" | "magnetar" | "rrat" | "radio-quiet" | "thermal";
const KINDS = new Set<PulsarKind>(["radio", "millisecond", "magnetar", "rrat", "radio-quiet", "thermal"]);

/** How the distance was found: the catalogue's own rule, in order of preference. */
export type PulsarDistanceMethod = "independent" | "parallax" | "model-bounded" | "model";
const METHODS = new Set<PulsarDistanceMethod>(["independent", "parallax", "model-bounded", "model"]);

export interface Pulsar {
  /** Common name (if any), then "PSR J…" and "PSR B…". */
  names: string[];
  kind: PulsarKind;
  /** Heliocentric position, parsecs, engine axes. */
  position: [number, number, number];
  distancePc: number;
  distanceMethod: PulsarDistanceMethod;
  /** Independent lower and upper limits on the distance, parsecs. */
  distanceRange?: [number, number];
  /** Parallax and its uncertainty, milliarcseconds (when it sets the distance). */
  parallaxMas?: [number, number];
  /** Spin frequency (Hz) and its rate of change (Hz/s; null when not measured). */
  spinHz: number;
  spinDownHzPerS: number | null;
  /** Dispersion measure, pc/cm³. */
  dispersionMeasure: number | null;
  /** Pulses seen in X-rays or gamma rays; no radio pulses. */
  highEnergy: boolean;
  radioQuiet: boolean;
  /** "SNR:Crab", "GC:47Tuc", "EXGAL:LMC", "PWN:…" (ATNF association codes). */
  associations: string[];
  /** Orbital period (days) and the companion's type code (ATNF BINCOMP), in a binary. */
  binaryPeriodDays: number | null;
  companion: string | null;
  /** The (first) companion's orbit, from the timing solution, when its size is known. */
  orbit: PulsarOrbitElements | null;
  glitches: number;
  /** Measured angle between the spin and magnetic axes, and of our line of sight from the magnetic axis (degrees). */
  magneticInclinationDeg: number | null;
  impactAngleDeg: number | null;
  /** Measured pulse widths at 50% and 10% of the peak, milliseconds. */
  pulseWidth50Ms: number | null;
  pulseWidth10Ms: number | null;
  /**
   * The spin axis measured from an X-ray pulsar-wind torus (Ng & Romani 2008): its position angle
   * on the sky (N through E) and its angle to our line of sight, degrees.
   */
  spinAxisSky: { positionAngleDeg: number; inclinationDeg: number } | null;
  /** What it is known for (famous pulsars only). */
  note: string | null;
}

/**
 * A binary pulsar's orbit about the centre of mass, from its timing solution (ATNF; see
 * scripts/prepare-pulsars.py, binary_orbit). Derived quantities are in pulsarOrbit.ts.
 */
export interface PulsarOrbitElements {
  periodDays: number;
  /** Projected semi-major axis of the pulsar's own orbit, a sin i / c, light-seconds. */
  projectedAxisLightSeconds: number;
  eccentricity: number;
  /** Longitude of periastron at the epoch, degrees. */
  periastronDeg: number;
  /** Epoch of periastron, MJD (TDB); null when the catalogue gives none (the orbital phase is unknown). */
  periastronMjd: number | null;
  /** Measured rate of change of the orbital period (s/s) and periastron advance (deg/yr). */
  periodDerivative: number | null;
  periastronAdvanceDegPerYear: number | null;
  /** Measured orbital inclination (deg) or its sine, ascending node's position angle (deg) and companion mass (solar masses). */
  inclinationDeg: number | null;
  sinInclination: number | null;
  nodeDeg: number | null;
  companionMassSolar: number | null;
}

export interface PulsarCatalog {
  pulsars: Pulsar[];
  version: string;
  retrieved: string;
  /** Pulsars in the catalogue, and those not placed (no spin, no distance, …). */
  catalogued: number;
  skipped: Record<string, number>;
}

export const EMPTY_PULSARS: PulsarCatalog = { pulsars: [], version: "", retrieved: "", catalogued: 0, skipped: {} };

type Json = Record<string, unknown>;
const isObject = (value: unknown): value is Json => typeof value === "object" && value !== null && !Array.isArray(value);
const num = (value: unknown): number | undefined => (typeof value === "number" && Number.isFinite(value) ? value : undefined);
const text = (value: unknown): string => (typeof value === "string" ? value : "");

function parseOrbit(raw: Json): PulsarOrbitElements | null {
  const periodDays = num(raw.pb), axis = num(raw.a1);
  if (!periodDays || periodDays <= 0 || !axis || axis <= 0) return null;
  const eccentricity = num(raw.ecc) ?? 0;
  return {
    periodDays, projectedAxisLightSeconds: axis, eccentricity: eccentricity >= 0 && eccentricity < 1 ? eccentricity : 0,
    periastronDeg: num(raw.om) ?? 0, periastronMjd: num(raw.t0) ?? null,
    periodDerivative: num(raw.pbdot) ?? null, periastronAdvanceDegPerYear: num(raw.omdot) ?? null,
    inclinationDeg: num(raw.kin) ?? null, sinInclination: num(raw.sini) ?? null, nodeDeg: num(raw.kom) ?? null,
    companionMassSolar: num(raw.m2) ?? null,
  };
}

function parsePulsar(raw: unknown): Pulsar | null {
  if (!isObject(raw) || !Array.isArray(raw.names) || raw.names.length === 0 || !Array.isArray(raw.p) || raw.p.length !== 3) return null;
  const position = raw.p.map(num);
  const distancePc = num(raw.d), spinHz = num(raw.f0);
  const kind = raw.kind as PulsarKind, method = raw.method as PulsarDistanceMethod;
  if (!position.every((c) => c !== undefined) || !distancePc || distancePc <= 0 || !spinHz || spinHz <= 0 || !KINDS.has(kind) || !METHODS.has(method)) return null;
  const lo = num(raw.lo), hi = num(raw.hi), px = num(raw.px), pxe = num(raw.pxe);
  const axis = Array.isArray(raw.axis) && raw.axis.length === 2 ? raw.axis.map(num) : null;
  return {
    names: raw.names.map((name) => String(name)), kind, position: position as [number, number, number], distancePc,
    distanceMethod: method,
    distanceRange: lo !== undefined && hi !== undefined && hi >= lo && lo > 0 ? [lo, hi] : undefined,
    parallaxMas: px !== undefined && pxe !== undefined ? [px, pxe] : undefined,
    spinHz, spinDownHzPerS: num(raw.f1) ?? null, dispersionMeasure: num(raw.dm) ?? null,
    highEnergy: raw.he === true, radioQuiet: raw.nrad === true,
    associations: Array.isArray(raw.assoc) ? raw.assoc.map((a) => String(a)) : [],
    binaryPeriodDays: num(raw.pb) ?? null, companion: typeof raw.companion === "string" ? raw.companion : null,
    orbit: parseOrbit(raw),
    glitches: num(raw.glitches) ?? 0,
    magneticInclinationDeg: num(raw.alpha) ?? null, impactAngleDeg: num(raw.beta) ?? null,
    pulseWidth50Ms: num(raw.w50) ?? null, pulseWidth10Ms: num(raw.w10) ?? null,
    spinAxisSky: axis && axis[0] !== undefined && axis[1] !== undefined ? { positionAngleDeg: axis[0], inclinationDeg: axis[1] } : null,
    note: typeof raw.note === "string" ? raw.note : null,
  };
}

/** Validate the prepared file; malformed entries are skipped. */
export function parsePulsarFile(input: unknown): PulsarCatalog {
  if (!isObject(input) || !isObject(input.meta) || !Array.isArray(input.pulsars)) throw new Error("Not a Universal Cosmos pulsar catalogue.");
  const meta = input.meta;
  const skipped: Record<string, number> = {};
  if (isObject(meta.skipped)) for (const [reason, count] of Object.entries(meta.skipped)) if (num(count) !== undefined) skipped[reason] = count as number;
  return {
    pulsars: input.pulsars.map(parsePulsar).filter((pulsar) => pulsar !== null),
    version: text(meta.version), retrieved: text(meta.retrieved), catalogued: num(meta.catalogued) ?? 0, skipped,
  };
}

export const PULSAR_KIND_LABEL: Record<PulsarKind, string> = {
  radio: "Pulsar",
  millisecond: "Millisecond pulsar",
  magnetar: "Magnetar",
  rrat: "Rotating radio transient",
  "radio-quiet": "Radio-quiet pulsar",
  thermal: "Isolated neutron star",
};

export const PULSAR_DISTANCE_LABEL: Record<PulsarDistanceMethod, string> = {
  independent: "independent estimate (an associated nebula or cluster, HI absorption, or similar)",
  parallax: "parallax",
  "model-bounded": "dispersion measure with the YMW16 model, held within independent limits",
  model: "estimated from the dispersion measure with the YMW16 model of the Galaxy's free electrons",
};

const SECONDS_PER_YEAR = 365.25 * 86_400;
const LIGHT_KM_PER_S = 299_792.458;
const MOMENT_OF_INERTIA = 1e38; // kg m²
const SOLAR_LUMINOSITY_W = 3.828e26;
/** Neutron-star radius drawn, kilometres (measured radii cluster around 11–13 km). */
export const NEUTRON_STAR_RADIUS_KM = 12;
export const KM_PER_PC = 3.085677581491367e13;

export function periodS(pulsar: Pick<Pulsar, "spinHz">): number {
  return 1 / pulsar.spinHz;
}

/** dP/dt (seconds per second), or null when the spin-down is not measured or the spin is speeding up. */
export function periodDerivative(pulsar: Pick<Pulsar, "spinHz" | "spinDownHzPerS">): number | null {
  if (pulsar.spinDownHzPerS === null || pulsar.spinDownHzPerS >= 0) return null;
  return -pulsar.spinDownHzPerS / (pulsar.spinHz * pulsar.spinHz);
}

/** P / (2 dP/dt), years: the age if it was born spinning fast and slowed as a dipole. */
export function characteristicAgeYears(pulsar: Pick<Pulsar, "spinHz" | "spinDownHzPerS">): number | null {
  const pdot = periodDerivative(pulsar);
  return pdot === null ? null : periodS(pulsar) / (2 * pdot) / SECONDS_PER_YEAR;
}

/** Dipole field at the magnetic equator, gauss: 3.2 × 10^19 √(P dP/dt). */
export function surfaceFieldGauss(pulsar: Pick<Pulsar, "spinHz" | "spinDownHzPerS">): number | null {
  const pdot = periodDerivative(pulsar);
  return pdot === null ? null : 3.2e19 * Math.sqrt(periodS(pulsar) * pdot);
}

/** Rotational energy lost per second, in units of the Sun's luminosity: 4π² I (dP/dt) / P³. */
export function spinDownSolarLuminosities(pulsar: Pick<Pulsar, "spinHz" | "spinDownHzPerS">): number | null {
  const pdot = periodDerivative(pulsar);
  const p = periodS(pulsar);
  return pdot === null ? null : (4 * Math.PI ** 2 * MOMENT_OF_INERTIA * pdot) / p ** 3 / SOLAR_LUMINOSITY_W;
}

/** Where co-rotation would reach the speed of light, kilometres: cP / 2π. */
export function lightCylinderKm(pulsar: Pick<Pulsar, "spinHz">): number {
  return (LIGHT_KM_PER_S * periodS(pulsar)) / (2 * Math.PI);
}

/**
 * How many times slower than measured the beams turn on screen: 1 up to two turns a second,
 * otherwise the power of ten that brings them below that (a 30-per-second Crab turns 0.3 times a
 * second at 100×), so the sweep is seen rather than aliased by the display's frame rate.
 */
export function spinSlowdown(pulsar: Pick<Pulsar, "spinHz">): number {
  return pulsar.spinHz <= 2 ? 1 : 10 ** Math.ceil(Math.log10(pulsar.spinHz / 2));
}

/** The association of this type ("SNR", "GC", "EXGAL", "PWN", "OC"), without its code, if any. */
export function association(pulsar: Pick<Pulsar, "associations">, type: string): string | null {
  const entry = pulsar.associations.find((a) => a.startsWith(`${type}:`));
  return entry ? entry.slice(type.length + 1).replace(/\(\?\)$/, "").replace(/_/g, " ") : null;
}

const COMPANIONS: Record<string, string> = {
  MS: "a main-sequence star", NS: "another neutron star", CO: "a carbon–oxygen or oxygen–neon white dwarf",
  He: "a helium white dwarf", UL: "an ultra-light companion, such as a planet",
};

/** The binary companion in words ("a helium white dwarf"), or null. ATNF's "T" suffix marks a system of three or more. */
export function companionText(pulsar: Pick<Pulsar, "companion">): string | null {
  if (!pulsar.companion) return null;
  const doubtful = pulsar.companion.endsWith("(?)");
  const code = pulsar.companion.replace(/\(\?\)$/, "").split(",")[0];
  const multiple = code.length > 2 && code.endsWith("T");
  const words = COMPANIONS[multiple ? code.slice(0, -1) : code];
  if (!words) return null;
  return `${words}${multiple ? ", in a system of three or more bodies" : ""}${doubtful ? " (probably)" : ""}`;
}
