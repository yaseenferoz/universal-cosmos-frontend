import { SATURN_RING_ZONES } from "../objects/SaturnAppearance";

/**
 * Saturn's main rings as a population of particles, for the close-up visit. Units: metres,
 * kilograms, seconds, unless a name says km.
 *
 * Measured inputs (representative values, not a local map):
 *  - Region boundaries and optical depths: the same table the ring sheet is drawn from
 *    (SATURN_RING_ZONES: NASA NSSDCA boundaries, representative major-ring optical depths).
 *  - Particle sizes: a power law n(r) ∝ r^−q between a smallest and a largest radius, fitted to the
 *    1989 occultation of 28 Sgr by French & Nicholson (2000, Icarus 145, 502): C ring q = 3.1,
 *    1 cm–10 m; B ring and inner A ring q = 2.75, 30 cm–20 m; Cassini Division q = 2.75, 1 mm–20 m.
 *  - Self-gravity wakes in the A ring: trailing clumps about 20° from the orbital direction
 *    (64–72° from radial; Hedman et al. 2007, AJ 133, 2624), spaced near the Toomre critical
 *    wavelength 4π²GΣ/Ω² (about 60 m for Σ = 40 g/cm²; Colwell et al. 2006, Tiscareno et al.
 *    2007), and a layer about 6–10 m thick (Hedman et al. 2007; Ferrari et al. 2009).
 *  - Particle colour: water ice reddened by a little non-icy material; the C ring and Cassini
 *    Division particles are darker and greyer than the A and B rings' (Cuzzi et al. 2009, in
 *    Saturn from Cassini-Huygens).
 * Illustrative: every particle's place, shape and spin; the wakes' exact pattern; the vertical
 * profile (a Gaussian); and the particles are held still relative to each other (their real
 * drift, Keplerian shear of 0.2 m/s per km of radial separation, is too slow to see in real time).
 */

export type RingRegionId = "c" | "b" | "cassini" | "a";

export interface RingRegion {
  id: RingRegionId;
  name: string;
  innerKm: number;
  outerKm: number;
  /** Where a visit puts the explorer, km from Saturn's centre. */
  visitKm: number;
  /** Normal optical depth (the ring sheet's value). */
  opticalDepth: number;
  /** Power-law index of the differential size distribution n(r) ∝ r^−q. */
  q: number;
  minRadiusM: number;
  maxRadiusM: number;
  /** Surface mass density (kg/m²) where self-gravity wakes form; null where they are not modelled. */
  wakeSurfaceDensity: number | null;
  /** Particle reflectance (linear RGB, 0–1; Bond albedo about its mean). */
  albedo: readonly [number, number, number];
  summary: string;
}

const zone = (index: number) => SATURN_RING_ZONES[index];

export const RING_REGIONS: Readonly<Record<RingRegionId, RingRegion>> = {
  c: {
    id: "c", name: "C ring", innerKm: zone(0).inner, outerKm: zone(0).outer, visitKm: 84_000,
    opticalDepth: zone(0).tau, q: 3.1, minRadiusM: 0.01, maxRadiusM: 10, wakeSurfaceDensity: null,
    albedo: [0.27, 0.25, 0.23],
    summary: "Sparse and dark: centimetre pebbles to 10 m boulders, mostly far apart.",
  },
  b: {
    id: "b", name: "B ring", innerKm: zone(1).inner, outerKm: zone(1).outer, visitKm: 105_000,
    opticalDepth: zone(1).tau, q: 2.75, minRadiusM: 0.3, maxRadiusM: 20, wakeSurfaceDensity: null,
    albedo: [0.6, 0.53, 0.44],
    summary: "The densest ring: a crowded layer that blocks most light passing through it.",
  },
  cassini: {
    id: "cassini", name: "Cassini Division", innerKm: zone(2).inner, outerKm: zone(2).outer, visitKm: 120_000,
    opticalDepth: zone(2).tau, q: 2.75, minRadiusM: 0.001, maxRadiusM: 20, wakeSurfaceDensity: null,
    albedo: [0.3, 0.28, 0.25],
    summary: "Not empty: a thin scattering of darker particles between the B and A rings.",
  },
  a: {
    id: "a", name: "A ring", innerKm: zone(3).inner, outerKm: zone(3).outer, visitKm: 128_000,
    opticalDepth: zone(3).tau, q: 2.75, minRadiusM: 0.3, maxRadiusM: 20, wakeSurfaceDensity: 400,
    albedo: [0.62, 0.56, 0.47],
    summary: "Bright ice gathered by its own gravity into trailing clumps, the self-gravity wakes.",
  },
};

export const RING_REGION_ORDER: readonly RingRegionId[] = ["c", "b", "cassini", "a"];

/** Saturn's GM (JPL SAT441), m³/s², and equatorial radius, km. */
export const SATURN_GM = 3.7931207e16;
export const SATURN_RADIUS_KM = 60_268;
/** Saturn's geometric albedo (visual). */
export const SATURN_GEOMETRIC_ALBEDO = 0.499;
const G = 6.674e-11;
/** Standard deviation of particle heights about the mid-plane (m): a layer about 7 m thick (FWHM). */
export const LAYER_SIGMA_M = 3;

/** Keplerian angular velocity (rad/s) at a distance (km) from Saturn's centre. */
export function orbitalAngularVelocity(radiusKm: number): number {
  const r = radiusKm * 1000;
  return Math.sqrt(SATURN_GM / (r * r * r));
}

/** Toomre critical wavelength λ = 4π²GΣ/Ω² (m), the spacing self-gravity wakes form at. */
export function toomreWavelength(surfaceDensity: number, omega: number): number {
  return (4 * Math.PI * Math.PI * G * surfaceDensity) / (omega * omega);
}

/** ∫ r^p dr from a to b. */
function powerIntegral(p: number, a: number, b: number): number {
  return Math.abs(p + 1) < 1e-9 ? Math.log(b / a) : (b ** (p + 1) - a ** (p + 1)) / (p + 1);
}

/** Particles per m² per unit radius at 1 m (the C in n(r) = C r^−q) for the region's optical depth. */
export function sizeDistributionScale(region: RingRegion): number {
  return region.opticalDepth / (Math.PI * powerIntegral(2 - region.q, region.minRadiusM, region.maxRadiusM));
}

/** Particles per m² with radius in [a, b). */
export function particlesPerArea(region: RingRegion, a: number, b: number): number {
  const lo = Math.max(a, region.minRadiusM), hi = Math.min(b, region.maxRadiusM);
  return hi > lo ? sizeDistributionScale(region) * powerIntegral(-region.q, lo, hi) : 0;
}

/** Fraction of the optical depth carried by particles smaller than r. */
export function opticalDepthBelow(region: RingRegion, r: number): number {
  if (r <= region.minRadiusM) return 0;
  if (r >= region.maxRadiusM) return 1;
  return powerIntegral(2 - region.q, region.minRadiusM, r) / powerIntegral(2 - region.q, region.minRadiusM, region.maxRadiusM);
}

/** A radius in [a, b) drawn from the power law, for a uniform u in [0, 1). */
export function sampleRadius(q: number, a: number, b: number, u: number): number {
  if (Math.abs(q - 1) < 1e-9) return a * (b / a) ** u;
  const e = 1 - q;
  return (a ** e + u * (b ** e - a ** e)) ** (1 / e);
}

export interface SizeBand {
  index: number;
  minRadiusM: number;
  maxRadiusM: number;
  /** Particles per m². */
  perArea: number;
}

/**
 * Size bands a factor of two wide, from the smallest radius drawn (at least `smallestDrawnM`)
 * to the largest; a last band narrower than 1.25× joins the one before it.
 */
export function sizeBands(region: RingRegion, smallestDrawnM: number): SizeBand[] {
  const edges = [Math.max(region.minRadiusM, smallestDrawnM)];
  while (edges[edges.length - 1] * 2 < region.maxRadiusM) edges.push(edges[edges.length - 1] * 2);
  if (region.maxRadiusM / edges[edges.length - 1] < 1.25 && edges.length > 1) edges.pop();
  edges.push(region.maxRadiusM);
  return edges.slice(0, -1).map((a, index) => ({
    index, minRadiusM: a, maxRadiusM: edges[index + 1], perArea: particlesPerArea(region, a, edges[index + 1]),
  }));
}

/** Pitch of the wakes from the orbital direction (radians), trailing. */
export const WAKE_PITCH = (20 * Math.PI) / 180;
/** Density in the gaps between wakes, relative to the mean (gap optical depth about 0.1 in the A ring). */
const WAKE_GAP = 0.15;
/** Mean of the clump profile below: ridge 0.2√π erf(2.5) times break-up 0.675. */
const WAKE_PROFILE_MEAN = 0.2 * Math.sqrt(Math.PI) * 0.999593 * 0.675;
/** Peak of the wake density factor (its mean is 1). */
export const WAKE_PEAK = WAKE_GAP + (1 - WAKE_GAP) / WAKE_PROFILE_MEAN;

/**
 * Self-gravity wake density factor (mean 1) at a radial offset x and an offset p along the orbit
 * (m): dense trailing clumps (about 3.7 times the mean) separated by sparse gaps, broken into
 * lengths of a few wavelengths. An illustrative pattern with the measured spacing, pitch and
 * contrast, not a simulation: N-body wakes are similar, irregular, transient filaments.
 */
export function wakeDensity(x: number, p: number, wavelength: number): number {
  const along = -x * Math.sin(WAKE_PITCH) + p * Math.cos(WAKE_PITCH);
  // Wavy crests: the shift depends only on the position along them, so the mean is unchanged.
  const wave = 0.22 * Math.sin((2 * Math.PI * along) / (6.1 * wavelength)) + 0.12 * Math.sin((2 * Math.PI * along) / (2.3 * wavelength) + 1.7);
  const across = x * Math.cos(WAKE_PITCH) + p * Math.sin(WAKE_PITCH) + wave * wavelength;
  // Clumps of a few wavelengths, their length varying from crest to crest, and staggered.
  const crest = Math.floor(across / wavelength);
  const golden = crest * 0.618034;
  const clump = 3.2 + 0.9 * (golden - Math.floor(golden));
  const breakup = 0.5 + 0.5 * Math.cos((2 * Math.PI * along) / (wavelength * clump) + crest * 2.39);
  const phase = across / wavelength - crest;
  const ridge = Math.exp(-(((phase - 0.5) / 0.2) ** 2));
  return WAKE_GAP + ((1 - WAKE_GAP) * ridge * (0.35 + 0.65 * breakup)) / WAKE_PROFILE_MEAN;
}

/** 32-bit hash of integers (Murmur3 finaliser over a running mix). */
export function hashInts(...values: number[]): number {
  let h = 0x9e3779b9;
  for (const value of values) {
    h = Math.imul(h ^ (value | 0), 0x85ebca6b);
    h = (h << 13) | (h >>> 19);
  }
  h ^= h >>> 16;
  h = Math.imul(h, 0x7feb352d);
  h ^= h >>> 15;
  h = Math.imul(h, 0x846ca68b);
  return (h ^ (h >>> 16)) >>> 0;
}

/** mulberry32 stream from a seed: uniform numbers in [0, 1). */
export function randomStream(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function poisson(mean: number, random: () => number): number {
  if (mean > 40) return Math.max(0, Math.round(mean + Math.sqrt(mean) * gaussian(random)));
  const limit = Math.exp(-mean);
  let k = 0, p = random();
  while (p > limit) { k++; p *= random(); }
  return k;
}

function gaussian(random: () => number): number {
  return Math.sqrt(-2 * Math.log(1 - random())) * Math.cos(2 * Math.PI * random());
}

/** Per-particle values written for the GPU. */
export interface RingParticle {
  x: number; y: number; z: number;
  radius: number;
  /** Unit quaternion of the particle's orientation. */
  spin: [number, number, number, number];
  /** Semi-axes in units of the radius (volume-equivalent) and a shape seed in [0, 1). */
  shape: [number, number, number, number];
}

export interface CellRequest {
  region: RingRegion;
  band: SizeBand;
  /** Cell indices and size (m) in the local frame's x (outward) and z. */
  i: number;
  j: number;
  sizeM: number;
  /** The orbital direction is −zSign × z. */
  zSign: number;
  /** Wake spacing (m), or 0 without wakes. */
  wakeWavelength: number;
  maxCount: number;
}

/**
 * The particles of one cell, the same every time it is asked for. Positions are metres from the
 * visit's anchor in its local frame (x outward from Saturn, y towards the lit face, z the third
 * axis); y follows a Gaussian layer.
 */
export function generateCell(request: CellRequest, out: RingParticle[] = []): RingParticle[] {
  out.length = 0;
  const { region, band, i, j, sizeM } = request;
  const random = randomStream(hashInts(region.id.charCodeAt(0), band.index, i, j));
  const peak = request.wakeWavelength > 0 ? WAKE_PEAK : 1;
  const candidates = poisson(band.perArea * sizeM * sizeM * peak, random);
  for (let n = 0; n < candidates && out.length < request.maxCount; n++) {
    const x = (i + random()) * sizeM, z = (j + random()) * sizeM;
    const accept = random();
    if (request.wakeWavelength > 0 && accept * WAKE_PEAK > wakeDensity(x, -request.zSign * z, request.wakeWavelength)) continue;
    const radius = sampleRadius(request.region.q, band.minRadiusM, band.maxRadiusM, random());
    // Uniform random rotation (Shoemake).
    const u1 = random(), u2 = random() * 2 * Math.PI, u3 = random() * 2 * Math.PI;
    const s1 = Math.sqrt(1 - u1), s2 = Math.sqrt(u1);
    // Axis ratios 1 : 0.62–1 : 0.31–1, scaled to the volume of a sphere of this radius.
    const b = 0.62 + 0.38 * random(), c = b * (0.5 + 0.5 * random()), unit = 1 / Math.cbrt(b * c);
    out.push({
      x, y: LAYER_SIGMA_M * gaussian(random) * (radius > LAYER_SIGMA_M ? LAYER_SIGMA_M / radius : 1), z,
      radius,
      spin: [s1 * Math.sin(u2), s1 * Math.cos(u2), s2 * Math.sin(u3), s2 * Math.cos(u3)],
      shape: [unit, b * unit, c * unit, random()],
    });
  }
  return out;
}

/** Lambert-sphere phase function: brightness of a sphere at phase angle α relative to full. */
export function lambertPhase(alpha: number): number {
  return (Math.sin(alpha) + (Math.PI - alpha) * Math.cos(alpha)) / Math.PI;
}
