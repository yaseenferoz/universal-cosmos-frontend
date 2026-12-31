/**
 * Solar eclipse geometry from Besselian elements, after the Explanatory Supplement to the
 * Astronomical Ephemeris (1961, ch. 9) and J. Meeus, "Elements of Solar Eclipses 1951–2200"
 * (1989), as used for NASA's eclipse tables.
 *
 * Frames and units: the fundamental plane passes through Earth's centre perpendicular to the
 * shadow axis; x points east, y north, ζ toward the Moon, all in Earth equatorial radii. The
 * Earth is the reference ellipsoid of NASA's tables (flattening 1/298.257). Latitudes are
 * geodetic, longitudes east-positive, heights above the ellipsoid. Times are hours of TDT from
 * the elements' t0; ΔT (TDT − UT) turns them into UTC. Refraction and the lunar limb profile
 * are not modelled.
 */

export interface BesselianElements {
  /** UTC midnight of the eclipse date, milliseconds. */
  dateUtcMs: number;
  /** Reference time t0, hours of TDT on that date. */
  t0TdtHours: number;
  validFromTdtHours: number;
  validToTdtHours: number;
  /** The ΔT the published tables used, seconds. */
  publishedDeltaTSeconds: number;
  /** Polynomial coefficients in t = TDT − t0 (hours), constant term first. */
  x: readonly number[];
  y: readonly number[];
  /** Degrees. */
  d: readonly number[];
  l1: readonly number[];
  l2: readonly number[];
  /** Degrees. */
  mu: readonly number[];
  tanF1: number;
  tanF2: number;
}

/** The elements and their hourly rates at one instant. */
export interface ShadowGeometry {
  x: number;
  y: number;
  /** Radians. */
  d: number;
  /** Ephemeris hour angle of the axis, degrees. */
  muDeg: number;
  l1: number;
  l2: number;
  /** Per hour; dd and dmu in radians per hour. */
  dx: number;
  dy: number;
  dd: number;
  dmu: number;
}

export interface GeographicPoint {
  latDeg: number;
  lonDeg: number;
}

/** What an observer sees, all times UTC milliseconds. */
export interface LocalCircumstances {
  /** Partial phase begins and ends (null if the eclipse is not seen at all). */
  partialStartMs: number | null;
  partialEndMs: number | null;
  maximumMs: number;
  /** Totality begins and ends (null outside the path). */
  totalStartMs: number | null;
  totalEndMs: number | null;
  durationS: number;
  /** Fraction of the Sun's diameter covered at maximum (above 1 during totality). */
  magnitude: number;
  /** Fraction of the Sun's area covered at maximum. */
  obscuration: number;
  /** Moon-to-Sun diameter ratio at maximum. */
  ratio: number;
  /** Sun's altitude and azimuth (from north through east) at maximum, degrees; no refraction. */
  sunAltitudeDeg: number;
  sunAzimuthDeg: number;
}

const DEG = Math.PI / 180;
/** Squared eccentricity and polar-to-equatorial ratio of the reference ellipsoid. */
const E2 = 0.00669438;
const AXIS_RATIO = 0.99664719;
const EQUATORIAL_RADIUS_M = 6378140;
const HOUR_MS = 3_600_000;
/** Earth's sidereal rotation per second of time, degrees (1.002738 × 15″). */
const ROTATION_DEG_PER_S = 0.00417807;

const poly = (c: readonly number[], t: number) => c.reduce((sum, a, n) => sum + a * t ** n, 0);
const rate = (c: readonly number[], t: number) => c.reduce((sum, a, n) => (n === 0 ? sum : sum + n * a * t ** (n - 1)), 0);
const wrapLongitude = (deg: number) => ((((deg + 180) % 360) + 360) % 360) - 180;

/** Hours from t0 at a UTC instant. */
export function besselianTime(elements: BesselianElements, utcMs: number, deltaTSeconds: number): number {
  return (utcMs - elements.dateUtcMs) / HOUR_MS + deltaTSeconds / 3600 - elements.t0TdtHours;
}

/** UTC instant of hours-from-t0. */
export function utcAt(elements: BesselianElements, t: number, deltaTSeconds: number): number {
  return elements.dateUtcMs + (t + elements.t0TdtHours - deltaTSeconds / 3600) * HOUR_MS;
}

/** Whether hours-from-t0 lie inside the period the elements were fitted to. */
export function withinElements(elements: BesselianElements, t: number): boolean {
  const tdt = t + elements.t0TdtHours;
  return tdt >= elements.validFromTdtHours && tdt <= elements.validToTdtHours;
}

export function shadowAt(elements: BesselianElements, t: number): ShadowGeometry {
  return {
    x: poly(elements.x, t),
    y: poly(elements.y, t),
    d: poly(elements.d, t) * DEG,
    muDeg: poly(elements.mu, t),
    l1: poly(elements.l1, t),
    l2: poly(elements.l2, t),
    dx: rate(elements.x, t),
    dy: rate(elements.y, t),
    dd: rate(elements.d, t) * DEG,
    dmu: rate(elements.mu, t) * DEG,
  };
}

/** The ellipsoid seen along the shadow axis: the terms that make it a unit circle. */
function flattening(d: number) {
  const rho1 = Math.sqrt(1 - E2 * Math.cos(d) ** 2);
  const rho2 = Math.sqrt(1 - E2 * Math.sin(d) ** 2);
  return {
    rho1,
    rho2,
    sinD1: Math.sin(d) / rho1,
    cosD1: Math.sqrt(1 - E2) * Math.cos(d) / rho1,
    sinD1D2: E2 * Math.sin(d) * Math.cos(d) / (rho1 * rho2),
    cosD1D2: Math.sqrt(1 - E2) / (rho1 * rho2),
  };
}

/**
 * The point of the surface at fundamental-plane (ξ, η), on the side facing the Moon, with its
 * ζ; null when (ξ, η) lies off the Earth's outline.
 */
function surfacePoint(shadow: ShadowGeometry, xi: number, eta: number, deltaTSeconds: number): (GeographicPoint & { zeta: number }) | null {
  const f = flattening(shadow.d);
  const eta1 = eta / f.rho1;
  const b = 1 - xi * xi - eta1 * eta1;
  if (b < 0) return null;
  const zeta1 = Math.sqrt(b);
  const hourAngle = Math.atan2(xi, zeta1 * f.cosD1 - eta1 * f.sinD1);
  const sinPhi1 = zeta1 * f.sinD1 + eta1 * f.cosD1;
  const phi1 = Math.asin(Math.max(-1, Math.min(1, sinPhi1)));
  return {
    latDeg: Math.atan(Math.tan(phi1) / Math.sqrt(1 - E2)) / DEG,
    lonDeg: wrapLongitude(hourAngle / DEG - shadow.muDeg + ROTATION_DEG_PER_S * deltaTSeconds),
    zeta: f.rho2 * (zeta1 * f.cosD1D2 - eta1 * f.sinD1D2),
  };
}

/** Where the shadow axis meets the ground (the centre line), or null when it misses Earth. */
export function centralPoint(elements: BesselianElements, t: number, deltaTSeconds: number): GeographicPoint | null {
  const shadow = shadowAt(elements, t);
  const point = surfacePoint(shadow, shadow.x, shadow.y, deltaTSeconds);
  return point && { latDeg: point.latDeg, lonDeg: point.lonDeg };
}

/**
 * A limit of the path of totality at time t: the point of the umbra's edge that touches the
 * envelope swept by the shadow, i.e. where the edge moves along itself relative to the ground.
 * side = +1 gives the northern limit, −1 the southern.
 */
export function limitPoint(elements: BesselianElements, t: number, deltaTSeconds: number, side: 1 | -1): GeographicPoint | null {
  const shadow = shadowAt(elements, t);
  const sinD = Math.sin(shadow.d), cosD = Math.cos(shadow.d);
  let xi = shadow.x, eta = shadow.y;
  let zeta = surfacePoint(shadow, xi, eta, deltaTSeconds)?.zeta ?? 0;
  let point: (GeographicPoint & { zeta: number }) | null = null;
  for (let iteration = 0; iteration < 12; iteration++) {
    const radius = Math.abs(shadow.l2 - zeta * elements.tanF2);
    const a = shadow.dx - shadow.dmu * (zeta * cosD - eta * sinD);
    const b = shadow.dy - (shadow.dmu * xi * sinD - zeta * shadow.dd);
    const n = Math.hypot(a, b);
    if (n === 0) return null;
    const nextXi = shadow.x - side * radius * b / n;
    const nextEta = shadow.y + side * radius * a / n;
    point = surfacePoint(shadow, nextXi, nextEta, deltaTSeconds);
    if (!point) return null;
    const converged = Math.abs(nextXi - xi) < 1e-9 && Math.abs(nextEta - eta) < 1e-9;
    xi = nextXi;
    eta = nextEta;
    zeta = point.zeta;
    if (converged) break;
  }
  return point && { latDeg: point.latDeg, lonDeg: point.lonDeg };
}

/** Observer's geocentric terms, ρ sin φ′ and ρ cos φ′, for geodetic latitude and height. */
function observerTerms(latDeg: number, heightM: number) {
  const phi = latDeg * DEG;
  const u = Math.atan(AXIS_RATIO * Math.tan(phi));
  return {
    rhoSin: AXIS_RATIO * Math.sin(u) + (heightM / EQUATORIAL_RADIUS_M) * Math.sin(phi),
    rhoCos: Math.cos(u) + (heightM / EQUATORIAL_RADIUS_M) * Math.cos(phi),
  };
}

/** The observer relative to the shadow at time t, on the fundamental plane. */
export interface ObserverShadow {
  /** Axis minus observer: the direction (east, north) of the Moon's centre from the Sun's. */
  u: number;
  v: number;
  /** Relative velocity of the axis, radii per hour. */
  a: number;
  b: number;
  /** Penumbral and umbral radii at the observer. */
  L1: number;
  L2: number;
  zeta: number;
  /** Local hour angle of the axis and its declination, radians. */
  hourAngle: number;
  d: number;
}

export function observerShadow(
  elements: BesselianElements, t: number, deltaTSeconds: number,
  latDeg: number, lonDeg: number, heightM = 0,
): ObserverShadow {
  const shadow = shadowAt(elements, t);
  const { rhoSin, rhoCos } = observerTerms(latDeg, heightM);
  const hourAngle = (shadow.muDeg + lonDeg - ROTATION_DEG_PER_S * deltaTSeconds) * DEG;
  const sinD = Math.sin(shadow.d), cosD = Math.cos(shadow.d);
  const xi = rhoCos * Math.sin(hourAngle);
  const eta = rhoSin * cosD - rhoCos * Math.cos(hourAngle) * sinD;
  const zeta = rhoSin * sinD + rhoCos * Math.cos(hourAngle) * cosD;
  const dXi = shadow.dmu * rhoCos * Math.cos(hourAngle);
  const dEta = shadow.dmu * xi * sinD - zeta * shadow.dd;
  return {
    u: shadow.x - xi,
    v: shadow.y - eta,
    a: shadow.dx - dXi,
    b: shadow.dy - dEta,
    L1: shadow.l1 - zeta * elements.tanF1,
    L2: shadow.l2 - zeta * elements.tanF2,
    zeta,
    hourAngle,
    d: shadow.d,
  };
}

/**
 * The Sun and Moon as discs seen by the observer: the Moon's radius and its centre's offset
 * from the Sun's, both in solar radii; positionAngle is measured from celestial north through
 * east. Exact for the elements' geometry (the cones are similar triangles).
 */
export function discsFor(observer: ObserverShadow): { moonRadius: number; separation: number; positionAngle: number } {
  const sum = observer.L1 + observer.L2;
  return {
    moonRadius: (observer.L1 - observer.L2) / sum,
    separation: (2 * Math.hypot(observer.u, observer.v)) / sum,
    positionAngle: Math.atan2(observer.u, observer.v),
  };
}

/** Share of a unit disc's area hidden by a disc of radius r whose centre is d away. */
export function coveredFraction(r: number, d: number): number {
  if (r <= 0 || d >= 1 + r) return 0;
  if (d <= Math.abs(1 - r)) return r >= 1 ? 1 : r * r;
  const sunSector = Math.acos(Math.max(-1, Math.min(1, (d * d + 1 - r * r) / (2 * d))));
  const moonSector = Math.acos(Math.max(-1, Math.min(1, (d * d + r * r - 1) / (2 * d * r))));
  const kite = Math.sqrt(Math.max(0, (-d + 1 + r) * (d + 1 - r) * (d - 1 + r) * (d + 1 + r)));
  return Math.max(0, Math.min(1, (sunSector + r * r * moonSector - 0.5 * kite) / Math.PI));
}

/** Share of the Sun's area covered for the observer at time t (0 when not eclipsed). */
export function obscurationAt(observer: ObserverShadow): number {
  const discs = discsFor(observer);
  return coveredFraction(discs.moonRadius, discs.separation);
}

/** Sun's altitude and azimuth for the observer, degrees, from the axis direction (no refraction). */
export function sunPosition(observer: ObserverShadow, latDeg: number): { altitudeDeg: number; azimuthDeg: number } {
  const phi = latDeg * DEG;
  const { hourAngle: h, d } = observer;
  const altitude = Math.asin(Math.sin(phi) * Math.sin(d) + Math.cos(phi) * Math.cos(d) * Math.cos(h));
  const azimuth = Math.atan2(-Math.cos(d) * Math.sin(h), Math.sin(d) * Math.cos(phi) - Math.cos(d) * Math.cos(h) * Math.sin(phi));
  return { altitudeDeg: altitude / DEG, azimuthDeg: ((azimuth / DEG) + 360) % 360 };
}

/** Time from t when the shadow edge of radius L is at the observer (sign: −1 before, +1 after). */
function contact(
  elements: BesselianElements, t: number, deltaTSeconds: number, latDeg: number, lonDeg: number, heightM: number,
  cone: "penumbra" | "umbra", sign: -1 | 1,
): number | null {
  let time = t;
  for (let iteration = 0; iteration < 8; iteration++) {
    const o = observerShadow(elements, time, deltaTSeconds, latDeg, lonDeg, heightM);
    const radius = Math.abs(cone === "penumbra" ? o.L1 : o.L2);
    const n2 = o.a * o.a + o.b * o.b;
    const n = Math.sqrt(n2);
    const s = (o.a * o.v - o.u * o.b) / (n * radius);
    if (Math.abs(s) > 1) return null;
    const step = -(o.u * o.a + o.v * o.b) / n2 + sign * (radius / n) * Math.sqrt(1 - s * s);
    time += step;
    if (Math.abs(step) < 1e-7) break;
  }
  return time;
}

/**
 * Local circumstances of the eclipse for an observer (geodetic latitude, east longitude,
 * height in metres), or null when the observer never enters the penumbra.
 */
export function localCircumstances(
  elements: BesselianElements, deltaTSeconds: number, latDeg: number, lonDeg: number, heightM = 0,
): LocalCircumstances | null {
  // Maximum: the instant the axis passes closest to the observer.
  let t = 0;
  for (let iteration = 0; iteration < 10; iteration++) {
    const o = observerShadow(elements, t, deltaTSeconds, latDeg, lonDeg, heightM);
    const step = -(o.u * o.a + o.v * o.b) / (o.a * o.a + o.b * o.b);
    t += step;
    if (Math.abs(step) < 1e-7) break;
  }
  const at = observerShadow(elements, t, deltaTSeconds, latDeg, lonDeg, heightM);
  const m = Math.hypot(at.u, at.v);
  if (m >= at.L1) return null;
  const discs = discsFor(at);
  const sun = sunPosition(at, latDeg);
  const toUtc = (time: number | null) => (time === null ? null : utcAt(elements, time, deltaTSeconds));
  const total = at.L2 < 0 && m < Math.abs(at.L2);
  const c2 = total ? contact(elements, t, deltaTSeconds, latDeg, lonDeg, heightM, "umbra", -1) : null;
  const c3 = total ? contact(elements, t, deltaTSeconds, latDeg, lonDeg, heightM, "umbra", 1) : null;
  return {
    partialStartMs: toUtc(contact(elements, t, deltaTSeconds, latDeg, lonDeg, heightM, "penumbra", -1)),
    partialEndMs: toUtc(contact(elements, t, deltaTSeconds, latDeg, lonDeg, heightM, "penumbra", 1)),
    maximumMs: utcAt(elements, t, deltaTSeconds),
    totalStartMs: toUtc(c2),
    totalEndMs: toUtc(c3),
    durationS: c2 !== null && c3 !== null ? (c3 - c2) * 3600 : 0,
    magnitude: (at.L1 - m) / (at.L1 + at.L2),
    obscuration: coveredFraction(discs.moonRadius, discs.separation),
    ratio: discs.moonRadius,
    sunAltitudeDeg: sun.altitudeDeg,
    sunAzimuthDeg: sun.azimuthDeg,
  };
}

/**
 * When the shadow's axis, umbra and penumbra first and last touch the Earth, hours from t0 (by
 * bisection on the Earth's outline seen along the axis; ellipsoid flattening applied).
 */
export function shadowContacts(elements: BesselianElements): { penumbra: [number, number] | null; umbra: [number, number] | null; axis: [number, number] | null } {
  const from = elements.validFromTdtHours - elements.t0TdtHours;
  const to = elements.validToTdtHours - elements.t0TdtHours;
  const reach = (t: number, extra: (s: ShadowGeometry) => number) => {
    const s = shadowAt(elements, t);
    const rho1 = Math.sqrt(1 - E2 * Math.cos(s.d) ** 2);
    return Math.hypot(s.x, s.y / rho1) - (1 + extra(s));
  };
  const crossings = (extra: (s: ShadowGeometry) => number): [number, number] | null => {
    const steps = 600;
    const found: number[] = [];
    let previous = reach(from, extra);
    for (let i = 1; i <= steps; i++) {
      const t = from + ((to - from) * i) / steps;
      const value = reach(t, extra);
      if (Math.sign(value) !== Math.sign(previous)) {
        let low = t - (to - from) / steps, high = t;
        for (let k = 0; k < 50; k++) {
          const mid = (low + high) / 2;
          if (Math.sign(reach(mid, extra)) === Math.sign(reach(low, extra))) low = mid;
          else high = mid;
        }
        found.push((low + high) / 2);
      }
      previous = value;
    }
    return found.length >= 2 ? [found[0], found[found.length - 1]] : null;
  };
  return {
    penumbra: crossings((s) => s.l1),
    umbra: crossings((s) => Math.abs(s.l2)),
    axis: crossings(() => 0),
  };
}

export interface EclipsePath {
  /** Hours from t0 of each sample. */
  times: number[];
  central: (GeographicPoint | null)[];
  north: (GeographicPoint | null)[];
  south: (GeographicPoint | null)[];
}

/** The path of totality sampled every `stepS` seconds while the umbra touches the Earth. */
export function totalityPath(elements: BesselianElements, deltaTSeconds: number, stepS = 30): EclipsePath {
  const contacts = shadowContacts(elements).umbra;
  const path: EclipsePath = { times: [], central: [], north: [], south: [] };
  if (!contacts) return path;
  const step = stepS / 3600;
  for (let t = contacts[0]; t <= contacts[1] + 1e-9; t += step) {
    path.times.push(t);
    path.central.push(centralPoint(elements, t, deltaTSeconds));
    path.north.push(limitPoint(elements, t, deltaTSeconds, 1));
    path.south.push(limitPoint(elements, t, deltaTSeconds, -1));
  }
  return path;
}
