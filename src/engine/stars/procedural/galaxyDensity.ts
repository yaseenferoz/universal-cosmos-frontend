import { MILKY_WAY, milkyWayFrame } from "../../../data/deep/milkyWay";
import { atlasTexel, milkyWayTexel } from "../../deep/galaxyMapBake";
import { ARCHETYPE } from "../../deep/galaxyMaps";
import { BULGE_CORE, bulgeScaledIntegral, bulgeShape, diskHeights } from "../../deep/galaxyModel";
import { galaxyMetallicity, milkyWayMetallicity, type GalaxyMetallicity } from "./metallicity";
import { populationPool, type PopulationId } from "./stellarPopulation";

/**
 * ILLUSTRATIVE star-number densities for a galaxy's procedural stars, in the galaxy's own frame
 * (parsecs): x and y in the disk plane, z along its axis. The face-on pattern is the map the
 * galaxy's glow is rendered from (galaxyMapBake.ts, evaluated per point rather than from the
 * baked texture, so every device makes the same stars), and the bulge is the volumes' profile,
 * so the stars follow the same arms, bar and bulge as the glow.
 */

export type Vec3 = [number, number, number];

/** Map channels used by disks: young stars and old stars (0–1). */
export const YOUNG_CHANNEL = 0;
export const OLD_CHANNEL = 1;

export interface DiskComponent {
  population: PopulationId;
  channel: typeof YOUNG_CHANNEL | typeof OLD_CHANNEL;
  /** Stars per square parsec of disk per unit of the map channel. */
  surfaceScale: number;
  /** Exponential scale height, parsecs. */
  scaleHeightPc: number;
}

/**
 * Truncated softened isothermal spheroid (the volumes' bulge): ρ = K (1/(r'² + c²) − 1/(Rt² + c²)),
 * r' = |M g| with g in galaxy-frame parsecs, K in stars per pc³.
 */
export interface SpheroidComponent {
  population: PopulationId;
  /** Row-major 3×3 matrix from galaxy-frame parsecs to scaled bulge coordinates. */
  matrix: readonly number[];
  truncation: number;
  k: number;
  /** Half-extent (pc) of a box around the centre that holds it, per axis. */
  extent: Vec3;
}

export interface GalaxyStarDensity {
  /** Stable key, part of every star's key ("milky-way", "galaxy-123"). */
  key: string;
  name: string;
  seed: number;
  /** Heliocentric position of the centre (pc) and the frame's axes (engine axes, unit vectors). */
  centre: Vec3;
  xAxis: Vec3;
  yAxis: Vec3;
  normal: Vec3;
  /** Disk radius (pc): no stars are generated beyond 1.3 times it. */
  radiusPc: number;
  /** Face-on map at (x, y) parsecs → [young, old, dust, HII] in `out`; false outside the disk. */
  map: (x: number, y: number, out: Float32Array) => boolean;
  disks: DiskComponent[];
  spheroid: SpheroidComponent | null;
  /** Dust layer: extinction per parsec in the mid-plane (mag) and exponential scale height (pc). */
  dust: { perPc: number; scaleHeightPc: number };
  /** Stellar metallicity by population (metallicity.ts), for the odds of giant planets. */
  metallicity: GalaxyMetallicity;
  /**
   * The real catalogue already lists these stars (the Milky Way near the Sun): skip stars brighter
   * than `magnitudeLimit` seen from `sun` (galaxy frame, with dust), and all within `radiusPc` of it.
   */
  catalogue?: { sun: Vec3; magnitudeLimit: number; radiusPc: number };
}

/** Heliocentric → galaxy frame. */
export function toGalaxyFrame(model: GalaxyStarDensity, p: readonly number[], out: Vec3 = [0, 0, 0]): Vec3 {
  const dx = p[0] - model.centre[0], dy = p[1] - model.centre[1], dz = p[2] - model.centre[2];
  const { xAxis: x, yAxis: y, normal: n } = model;
  out[0] = dx * x[0] + dy * x[1] + dz * x[2];
  out[1] = dx * y[0] + dy * y[1] + dz * y[2];
  out[2] = dx * n[0] + dy * n[1] + dz * n[2];
  return out;
}

/** Galaxy frame → heliocentric. */
export function fromGalaxyFrame(model: GalaxyStarDensity, g: readonly number[], out: Vec3 = [0, 0, 0]): Vec3 {
  const { xAxis: x, yAxis: y, normal: n, centre: c } = model;
  out[0] = c[0] + g[0] * x[0] + g[1] * y[0] + g[2] * n[0];
  out[1] = c[1] + g[0] * x[1] + g[1] * y[1] + g[2] * n[1];
  out[2] = c[2] + g[0] * x[2] + g[1] * y[2] + g[2] * n[2];
  return out;
}

export function spheroidDensity(s: SpheroidComponent, x: number, y: number, z: number): number {
  const m = s.matrix;
  const a = m[0] * x + m[1] * y + m[2] * z, b = m[3] * x + m[4] * y + m[5] * z, c = m[6] * x + m[7] * y + m[8] * z;
  const r2 = a * a + b * b + c * c, rt2 = s.truncation * s.truncation;
  if (r2 >= rt2) return 0;
  const c2 = BULGE_CORE * BULGE_CORE;
  return s.k * (1 / (r2 + c2) - 1 / (rt2 + c2));
}

const exponentialCdf = (z: number, h: number) => (z < 0 ? 0.5 * Math.exp(z / h) : 1 - 0.5 * Math.exp(-z / h));

/** Fraction of a two-sided exponential (scale h) between heights z0 < z1. */
export function verticalFraction(z0: number, z1: number, h: number): number {
  return exponentialCdf(z1, h) - exponentialCdf(z0, h);
}

/** Height drawn from that exponential, restricted to [z0, z1]; u in [0, 1). */
export function sampleHeight(z0: number, z1: number, h: number, u: number): number {
  const c0 = exponentialCdf(z0, h), c1 = exponentialCdf(z1, h);
  if (c1 - c0 < 1e-15) return z0 + u * (z1 - z0);
  const p = c0 + u * (c1 - c0);
  const z = p < 0.5 ? h * Math.log(2 * p) : -h * Math.log(2 * (1 - p));
  return Math.min(z1, Math.max(z0, Number.isFinite(z) ? z : (z0 + z1) / 2));
}

/**
 * Visual extinction (mag) along a straight line through an exponential dust layer, between heights
 * zA and zB above the mid-plane over `length` parsecs. Mirrors the star shader (DUST in StarCloud).
 */
export function slabExtinction(zA: number, zB: number, length: number, perPc: number, scaleHeightPc: number): number {
  if (perPc <= 0 || length <= 0) return 0;
  const ea = Math.exp(-Math.abs(zA) / scaleHeightPc), eb = Math.exp(-Math.abs(zB) / scaleHeightPc);
  const dz = Math.abs(zB - zA);
  if (dz < 1e-3 * scaleHeightPc) return perPc * length * 0.5 * (ea + eb);
  const column = zA * zB >= 0 ? Math.abs(ea - eb) : 2 - ea - eb;
  return (perPc * length * scaleHeightPc * column) / dz;
}

/** Extinction (mag) through a galaxy's dust between two heliocentric points. */
export function extinctionBetween(model: GalaxyStarDensity, from: readonly number[], to: readonly number[]): number {
  const a = toGalaxyFrame(model, from), b = toGalaxyFrame(model, to);
  return slabExtinction(a[2], b[2], Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]), model.dust.perPc, model.dust.scaleHeightPc);
}

/** Colour factors (linear R, G, B) for light dimmed by `extinction` mag in V: blue is dimmed more (as the DUST shader). */
export function reddening(extinction: number): [number, number, number] {
  return [10 ** (0.08 * extinction), 1, 10 ** (-0.12 * extinction)];
}

/** Thin-disk mid-plane density near the Sun, stars per pc³ (main-sequence stars and white dwarfs; Reid et al. 2002). */
export const SOLAR_NEIGHBOURHOOD_DENSITY = 0.1;

/**
 * The Milky Way, normalised to the solar neighbourhood: SOLAR_NEIGHBOURHOOD_DENSITY near the Sun,
 * of which 12% is thick disk (Jurić et al. 2008) and 5% of the thin disk younger than 0.5 Gyr
 * (constant star formation over 10 Gyr); scale heights 100 pc (young), 300 pc (thin) and 900 pc
 * (thick; Bland-Hawthorn & Gerhard 2016). The bar/bulge holds about 4 × 10^10 stars (1.5 × 10^10 M☉,
 * ibid.) in the volumes' boxy profile (semi-axes 1.6 × 0.7 × 0.5 kpc, truncated at the bar's 5 kpc
 * half-length). Dust: about 1 mag/kpc in the plane, 100 pc thick. The Sun's own catalogue covers
 * stars brighter than V = 8 as seen from the Sun, and every star within 20 pc of it.
 */
export function milkyWayStarDensity(): GalaxyStarDensity {
  const frame = milkyWayFrame();
  const { r0Pc, sunHeightPc, displayRadiusPc } = MILKY_WAY;
  const map = (x: number, y: number, out: Float32Array) => {
    if (x * x + y * y >= displayRadiusPc * displayRadiusPc) return false;
    milkyWayTexel(x / 1000, y / 1000, out);
    return true;
  };
  // Local map values, averaged over 1 kpc around the Sun (the young channel is clumpy).
  const sample = new Float32Array(4);
  let young = 0, old = 0, n = 0;
  for (let i = -4; i <= 4; i++) for (let j = -4; j <= 4; j++) {
    map(r0Pc + i * 125, j * 125, sample);
    young += sample[YOUNG_CHANNEL];
    old += sample[OLD_CHANNEL];
    n++;
  }
  young = Math.max(young / n, 1e-3);
  old = Math.max(old / n, 1e-3);
  const thick = 0.12 * SOLAR_NEIGHBOURHOOD_DENSITY, thin = SOLAR_NEIGHBOURHOOD_DENSITY - thick;
  // Mid-plane density at the Sun's height → stars per pc² of disk per unit of map value.
  const surface = (density: number, h: number, value: number) => (density * 2 * h * Math.exp(sunHeightPc / h)) / value;
  const angle = (MILKY_WAY.bar.angleDeg * Math.PI) / 180, cos = Math.cos(angle), sin = Math.sin(angle);
  const a = 1600, b = 700, c = 500, truncation = MILKY_WAY.bar.halfLengthPc / a;
  const bulgeStars = 4e10;
  return {
    key: "milky-way", name: "the Milky Way", seed: 0x4d574159,
    centre: frame.centre, xAxis: frame.xAxis, yAxis: frame.zAxis, normal: frame.normal, radiusPc: displayRadiusPc, map,
    disks: [
      { population: "young", channel: YOUNG_CHANNEL, surfaceScale: surface(0.05 * thin, 100, young), scaleHeightPc: 100 },
      { population: "disk", channel: OLD_CHANNEL, surfaceScale: surface(0.95 * thin, 300, old), scaleHeightPc: 300 },
      { population: "thick", channel: OLD_CHANNEL, surfaceScale: surface(thick, 900, old), scaleHeightPc: 900 },
    ],
    spheroid: {
      population: "bulge",
      // The bar's major axis is turned by the bar angle from the centre–Sun line (as in the map).
      matrix: [cos / a, sin / a, 0, -sin / b, cos / b, 0, 0, 0, 1 / c],
      truncation, k: bulgeStars / (a * b * c * bulgeScaledIntegral(truncation)),
      extent: [MILKY_WAY.bar.halfLengthPc, MILKY_WAY.bar.halfLengthPc, truncation * c],
    },
    dust: { perPc: 1e-3, scaleHeightPc: 100 },
    metallicity: milkyWayMetallicity(r0Pc),
    catalogue: { sun: [r0Pc, 0, sunHeightPc], magnitudeLimit: 8, radiusPc: 20 },
  };
}

/** What a catalogued galaxy's procedural stars come from: its estimated light and its volume model. */
export interface CatalogueGalaxy {
  index: number;
  name: string;
  /** Heliocentric centre (pc), disk normal and in-plane axis (unit, engine axes). */
  centre: Vec3;
  normal: Vec3;
  axis: Vec3;
  radiusPc: number;
  absMagV: number;
  tType: number;
  flattening: number;
  /** Map archetype (galaxyArchetype), ARCHETYPE.Spheroid for ellipticals. */
  cell: number;
}

/** Share of a disk's light from young stars (illustrative). */
const YOUNG_LIGHT_SHARE = 0.15;

/**
 * A catalogued galaxy's stars, normalised to its estimated light: each component holds its share
 * of L_V (the bulge fraction of the volume model; 15% of the disk light from young stars; the
 * volume's thick-disk share) divided by that population's mean light per star.
 */
export function catalogueGalaxyStarDensity(galaxy: CatalogueGalaxy): GalaxyStarDensity {
  const R = galaxy.radiusPc;
  const n = galaxy.normal, x = galaxy.axis;
  // y = normal × axis keeps (x, y, normal) right-handed; the volumes' third axis is axis × normal = −y.
  const y: Vec3 = [n[1] * x[2] - n[2] * x[1], n[2] * x[0] - n[0] * x[2], n[0] * x[1] - n[1] * x[0]];
  const spheroidal = galaxy.cell === ARCHETYPE.Spheroid;
  // The volumes sample the map at (x along the axis, z along their third axis = −y).
  const map = spheroidal
    ? (_x: number, _y: number, out: Float32Array) => { out.fill(0); return false; }
    : (px: number, py: number, out: Float32Array) => {
      const u = px / R, v = -py / R;
      if (u * u + v * v >= 1) return false;
      atlasTexel(galaxy.cell, u, v, out);
      return true;
    };
  const lightV = 10 ** (-0.4 * (galaxy.absMagV - 4.83));
  const bulge = bulgeShape(galaxy.tType, galaxy.cell, galaxy.flattening);
  const disks: DiskComponent[] = [];
  let dustHeight = 0.01 * R;
  if (!spheroidal) {
    const heights = diskHeights(galaxy.flattening);
    dustHeight = heights.dust * R;
    // ∫ channel dA over the disk (pc²), on a 96² grid.
    const sample = new Float32Array(4);
    let youngSum = 0, oldSum = 0;
    const cells = 96, step = (2 * R) / cells;
    for (let i = 0; i < cells; i++) for (let j = 0; j < cells; j++) {
      if (!map(-R + (i + 0.5) * step, -R + (j + 0.5) * step, sample)) continue;
      youngSum += sample[YOUNG_CHANNEL];
      oldSum += sample[OLD_CHANNEL];
    }
    youngSum *= step * step;
    oldSum *= step * step;
    const diskLight = lightV * (1 - bulge.fraction);
    const stars = (population: PopulationId, light: number) => light / populationPool(population).meanVLuminosity;
    if (youngSum > 0)
      disks.push({ population: "young", channel: YOUNG_CHANNEL, surfaceScale: stars("young", YOUNG_LIGHT_SHARE * diskLight) / youngSum, scaleHeightPc: heights.young * R });
    if (oldSum > 0) {
      const oldLight = (youngSum > 0 ? 1 - YOUNG_LIGHT_SHARE : 1) * diskLight;
      disks.push({ population: "disk", channel: OLD_CHANNEL, surfaceScale: stars("disk", (1 - heights.thickFraction) * oldLight) / oldSum, scaleHeightPc: heights.old * R });
      disks.push({ population: "thick", channel: OLD_CHANNEL, surfaceScale: stars("thick", heights.thickFraction * oldLight) / oldSum, scaleHeightPc: heights.thick * R });
    }
  }
  // Bulge: axisymmetric about the normal, scale radius r·R in the plane and r·q·R along the axis.
  const radial = 1 / (bulge.radius * R), vertical = 1 / (bulge.radius * bulge.flattening * R);
  const bulgeStars = bulge.fraction > 0 ? (lightV * bulge.fraction) / populationPool("bulge").meanVLuminosity : 0;
  const spheroid: SpheroidComponent | null = bulgeStars > 0 ? {
    population: "bulge", matrix: [radial, 0, 0, 0, radial, 0, 0, 0, vertical], truncation: bulge.truncation,
    k: (bulgeStars * radial * radial * vertical) / bulgeScaledIntegral(bulge.truncation),
    extent: [bulge.truncation / radial, bulge.truncation / radial, bulge.truncation / vertical],
  } : null;
  return {
    key: `galaxy-${galaxy.index}`, name: galaxy.name, seed: Math.imul(galaxy.index + 1, 0x9e3779b1) >>> 0,
    centre: galaxy.centre, xAxis: x, yAxis: y, normal: n, radiusPc: R, map, disks, spheroid,
    dust: { perPc: spheroidal ? 0 : 1e-3, scaleHeightPc: Math.max(20, dustHeight) },
    // Stellar mass from the V light with a mass-to-light ratio of 2 (as the Milky Way's display brightness).
    metallicity: galaxyMetallicity(2 * lightV, R),
  };
}
