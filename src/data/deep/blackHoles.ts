/**
 * Black holes prepared by scripts/prepare-black-holes.py into public/deep/black-holes.json.
 * Supermassive: Sagittarius A* (mass and distance: GRAVITY Collaboration 2022; ring: Event
 * Horizon Telescope 2022) and M87* (Event Horizon Telescope 2019), plus the orbits of the
 * S-stars around Sagittarius A* (Gillessen et al. 2017). Stellar-mass, each with a star in
 * orbit: Gaia BH1, BH2 and BH3 (Gaia DR3 astrometric orbits) and Cygnus X-1. Measured values
 * only; where each is drawn is decided by blackHolePosition below.
 */
import { equatorialToEngine, equatorialUnit, type Vec3 } from "./milkyWay";

export type BlackHoleKind = "supermassive" | "stellar";

/** A Keplerian orbit on the sky (Gillessen et al. 2017 conventions, as SStarOrbit below). */
export interface OrbitElements {
  /** Semi-major axis, arcseconds as seen from the Sun. */
  aArcsec: number;
  e: number;
  /** Inclination (> 90° = clockwise on the sky), degrees. */
  iDeg: number;
  /** Position angle of the ascending node, east of north (the node where the star recedes), degrees. */
  nodeDeg: number;
  /** Argument of pericentre, degrees. */
  periDeg: number;
  /** Time of pericentre and period, Julian years. */
  tPeriYear: number;
  periodYear: number;
}

/** The star orbiting a stellar-mass black hole. */
export interface Companion {
  name: string;
  /** What kind of star, in words ("red giant"). */
  kind: string;
  massSolar: number;
  temperatureK: number;
  radiusSolar: number;
  /** Seen from Earth, dust included (from Gaia G and BP − RP). */
  apparentV: number;
  /** Hipparcos number of the same star in the star catalogue, which this entry supersedes; 0 if none. */
  replacesHip: number;
}

/** The companion's measured orbit relative to the black hole (same sky-plane convention). */
export interface BinaryOrbit {
  periodDays: number;
  e: number;
  iDeg: number;
  nodeDeg: number;
  periDeg: number;
  /** The companion's periastron (JD); null when not known here: its place along the orbit is then not shown as measured. */
  tPeriJd: number | null;
  /** Semi-major axis of the separation, AU (Kepler's third law with the measured masses and period). */
  aAu: number;
}

/** Event Horizon Telescope image of a supermassive black hole. */
export interface RingImage {
  /** Diameter of the bright ring, micro-arcseconds. */
  ringUas: number;
  ringErrorUas: number;
  ref: string;
  url: string;
  year: number;
}

/** A jet's measured direction: position angle on the sky (east of north) and angle from our line of sight, approaching side. */
export interface Jet {
  positionAngleDeg: number;
  inclinationDeg: number;
  ref: string;
}

export interface BlackHole {
  id: string;
  kind: BlackHoleKind;
  names: string[];
  /** "milky-way", or the catalogue name of the host galaxy (e.g. "M 87"). */
  host: string;
  /** Radio or Gaia DR3 position (ICRS, degrees). */
  raDeg: number;
  decDeg: number;
  positionRef: string;
  massSolar: number;
  massErrorSolar: number;
  /** Measured distance from the Sun, parsecs; the uncertainty is null where none is quoted. */
  distancePc: number;
  distanceErrorPc: number | null;
  massRef: string;
  massMethod: string;
  image: RingImage | null;
  companion: Companion | null;
  orbit: BinaryOrbit | null;
  orbitRef: string;
  jet: Jet | null;
  /** Gas is falling in (an X-ray source, or the glowing ring the Event Horizon Telescope imaged). */
  accreting: boolean;
}

/** Published Keplerian orbit on the sky (Gillessen et al. 2017 conventions). */
export interface SStarOrbit extends OrbitElements {
  name: string;
  /** Early type (young B stars) or late type (old red giants). */
  type: "early" | "late" | "unknown";
  /** Observed K-band magnitude (dimmed by about 2.4 magnitudes of dust). */
  kMag: number;
}

export interface BlackHoleCatalog {
  blackHoles: BlackHole[];
  sStars: SStarOrbit[];
  sources: string[];
  sStarRef: string;
}

export const EMPTY_BLACK_HOLES: BlackHoleCatalog = { blackHoles: [], sStars: [], sources: [], sStarRef: "" };

/** Schwarzschild radius of one solar mass, 2GM☉/c², kilometres (IAU 2015 nominal GM☉). */
export const SCHWARZSCHILD_KM_PER_SOLAR_MASS = 2.953_250_08;
const KM_PER_PC = 3.085_677_581_491_367e13;
const UAS_PER_RADIAN = (180 / Math.PI) * 3600e6;
/** Impact parameter of light grazing the photon sphere, Schwarzschild radii: 3√3/2. */
export const CRITICAL_IMPACT = (3 * Math.sqrt(3)) / 2;

export function schwarzschildRadiusKm(massSolar: number): number {
  return massSolar * SCHWARZSCHILD_KM_PER_SOLAR_MASS;
}

export function schwarzschildRadiusPc(massSolar: number): number {
  return schwarzschildRadiusKm(massSolar) / KM_PER_PC;
}

/**
 * Angular diameter of a non-rotating black hole's shadow seen from far away (2 × 3√3/2 Rs / D),
 * micro-arcseconds. The ring the Event Horizon Telescope sees lies just outside it.
 */
export function shadowDiameterUas(massSolar: number, distancePc: number): number {
  return ((2 * CRITICAL_IMPACT * schwarzschildRadiusPc(massSolar)) / distancePc) * UAS_PER_RADIAN;
}

/**
 * Heliocentric position, parsecs, engine axes: along the measured radio direction, at the
 * measured distance; a black hole in another galaxy sits at that galaxy's catalogued distance
 * (`hostDistancePc`), so it stays at the centre of the galaxy as drawn.
 */
export function blackHolePosition(hole: BlackHole, hostDistancePc?: number): Vec3 {
  const direction = equatorialToEngine(equatorialUnit(hole.raDeg, hole.decDeg));
  const distance = hole.host !== "milky-way" && hostDistancePc && hostDistancePc > 0 ? hostDistancePc : hole.distancePc;
  return [direction[0] * distance, direction[1] * distance, direction[2] * distance];
}

/** Unit vectors at a sky position, engine axes: north, east and away from the Sun. */
export function skyBasis(raDeg: number, decDeg: number): { north: Vec3; east: Vec3; away: Vec3 } {
  const ra = (raDeg * Math.PI) / 180, dec = (decDeg * Math.PI) / 180;
  return {
    north: equatorialToEngine([-Math.sin(dec) * Math.cos(ra), -Math.sin(dec) * Math.sin(ra), Math.cos(dec)]),
    east: equatorialToEngine([-Math.sin(ra), Math.cos(ra), 0]),
    away: equatorialToEngine(equatorialUnit(raDeg, decDeg)),
  };
}

type Json = Record<string, unknown>;
const isObject = (value: unknown): value is Json => typeof value === "object" && value !== null && !Array.isArray(value);
const num = (value: unknown): number | undefined => (typeof value === "number" && Number.isFinite(value) ? value : undefined);
const text = (value: unknown): string => (typeof value === "string" ? value : "");

const https = (value: unknown): string => (/^https:\/\//.test(text(value)) ? text(value) : "");

function parseImage(raw: Json): RingImage | null {
  const ring = num(raw.ringUas), error = num(raw.ringErrorUas), year = num(raw.imageYear);
  return ring !== undefined && ring > 0 && error !== undefined && year !== undefined
    ? { ringUas: ring, ringErrorUas: error, ref: text(raw.imageRef), url: https(raw.imageUrl), year }
    : null;
}

function parseCompanion(raw: unknown): Companion | null {
  if (!isObject(raw) || !text(raw.name)) return null;
  const mass = num(raw.massSolar), temperature = num(raw.temperatureK), radius = num(raw.radiusSolar), v = num(raw.apparentV);
  if (mass === undefined || temperature === undefined || radius === undefined || v === undefined || mass <= 0 || temperature <= 0 || radius <= 0)
    return null;
  return { name: text(raw.name), kind: text(raw.kind), massSolar: mass, temperatureK: temperature, radiusSolar: radius, apparentV: v,
    replacesHip: num(raw.replacesHip) ?? 0 };
}

function parseBinaryOrbit(raw: unknown): BinaryOrbit | null {
  if (!isObject(raw)) return null;
  const period = num(raw.periodDays), e = num(raw.e), i = num(raw.iDeg), node = num(raw.nodeDeg), peri = num(raw.periDeg), a = num(raw.aAu);
  if (period === undefined || e === undefined || i === undefined || node === undefined || peri === undefined || a === undefined) return null;
  if (!(period > 0 && a > 0 && e >= 0 && e < 1)) return null;
  return { periodDays: period, e, iDeg: i, nodeDeg: node, periDeg: peri, tPeriJd: num(raw.tPeriJd) ?? null, aAu: a };
}

function parseJet(raw: unknown): Jet | null {
  if (!isObject(raw)) return null;
  const pa = num(raw.positionAngleDeg), inclination = num(raw.inclinationDeg);
  return pa !== undefined && inclination !== undefined ? { positionAngleDeg: pa, inclinationDeg: inclination, ref: text(raw.ref) } : null;
}

function parseBlackHole(raw: unknown): BlackHole | null {
  if (!isObject(raw) || !Array.isArray(raw.names) || raw.names.length === 0) return null;
  const fields = ["raDeg", "decDeg", "massSolar", "massErrorSolar", "distancePc"] as const;
  const values = Object.fromEntries(fields.map((field) => [field, num(raw[field])])) as Record<(typeof fields)[number], number | undefined>;
  if (fields.some((field) => values[field] === undefined)) return null;
  if (values.massSolar! <= 0 || values.distancePc! <= 0 || !text(raw.id) || !text(raw.host)) return null;
  const kind = raw.kind === "stellar" ? "stellar" : "supermassive";
  const companion = parseCompanion(raw.companion), orbit = parseBinaryOrbit(raw.orbit);
  return {
    id: text(raw.id), kind, names: raw.names.map((name) => String(name)), host: text(raw.host),
    raDeg: values.raDeg!, decDeg: values.decDeg!, positionRef: text(raw.positionRef),
    massSolar: values.massSolar!, massErrorSolar: values.massErrorSolar!,
    distancePc: values.distancePc!, distanceErrorPc: num(raw.distanceErrorPc) ?? null,
    massRef: text(raw.massRef), massMethod: text(raw.massMethod),
    image: parseImage(raw),
    // A companion is only drawn with its orbit.
    companion: companion && orbit ? companion : null, orbit: companion && orbit ? orbit : null, orbitRef: text(raw.orbitRef),
    jet: parseJet(raw.jet),
    accreting: raw.accreting === true,
  };
}

function parseOrbit(raw: unknown): SStarOrbit | null {
  if (!isObject(raw) || !text(raw.name)) return null;
  const a = num(raw.aArcsec), e = num(raw.e), i = num(raw.iDeg), node = num(raw.nodeDeg), peri = num(raw.periDeg);
  const tPeri = num(raw.tPeriYear), period = num(raw.periodYear), k = num(raw.kMag);
  if (a === undefined || e === undefined || i === undefined || node === undefined || peri === undefined
    || tPeri === undefined || period === undefined || k === undefined) return null;
  // Bound orbits only (the table also lists S111 on an unbound path).
  if (!(a > 0 && e >= 0 && e < 1 && period > 0)) return null;
  const type = raw.type === "early" || raw.type === "late" ? raw.type : "unknown";
  return { name: text(raw.name), aArcsec: a, e, iDeg: i, nodeDeg: node, periDeg: peri, tPeriYear: tPeri, periodYear: period, type, kMag: k };
}

/** Validate the prepared file; malformed entries are skipped. */
export function parseBlackHoleFile(input: unknown): BlackHoleCatalog {
  if (!isObject(input) || !isObject(input.meta) || !Array.isArray(input.blackHoles)) throw new Error("Not a Universal Cosmos black-hole catalogue.");
  const sources = Array.isArray(input.meta.sources) ? input.meta.sources.map((s) => String(s)) : [];
  return {
    blackHoles: input.blackHoles.map(parseBlackHole).filter((hole) => hole !== null),
    sStars: (Array.isArray(input.sStars) ? input.sStars : []).map(parseOrbit).filter((orbit) => orbit !== null),
    sources,
    sStarRef: text(input.meta.sStarRef),
  };
}
