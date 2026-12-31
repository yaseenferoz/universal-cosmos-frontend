/**
 * ILLUSTRATIVE resolved stars for a galaxy seen from close by. No individual star of another
 * galaxy is drawn from a catalogue here: these are a seeded sample from the same model the
 * galaxy's glow is ray-marched from (DeepVolumes), so where that glow runs out of resolution it
 * breaks up into points that follow its arms, dust lanes and bulge. Approximations:
 *  - Only the brightest stars are drawn (one point per luminous star; their summed light is a
 *    few per cent of the galaxy's, as for real galaxies, and is not added to its measured total).
 *  - Disk positions are drawn in proportion to the face-on map (old stars, young stars, HII
 *    regions), with exponential heights; bulge positions from the volume's bulge profile.
 *  - Young stars: B and A supergiants and giants (10,000–28,000 K, M_V −8 to −2) with a few red
 *    supergiants; old stars: K and M giants (3600–5400 K, M_V −3 to +0.5). Dust dims stars near
 *    the mid-plane by the map's dust channel.
 */
import { blackbodyLinearRgbFast } from "../stars/stellarPhysics";
import { seededRandom } from "./clusterPopulation";
import { BULGE_CORE } from "./galaxyModel";

export interface GalaxyStarModel {
  /** Face-on map at p = (x, z) in the unit disk: [young, old, dust, HII] in 0–1, or false outside. */
  map: ((x: number, z: number, out: Float32Array) => boolean) | null;
  bulgeFraction: number;
  /** Object-space bulge coordinates from scaled ones: x = inverse(bulgeMatrix) · s (row-major 3×3). */
  bulgeInverse: readonly number[];
  bulgeTruncation: number;
  /** Scale heights (galaxy radii): old thin disk, thick disk, young disk, dust. */
  heights: readonly [number, number, number, number];
  thickFraction: number;
}

export interface GalaxyStarBuffers {
  positions: Float32Array;
  absMag: Float32Array;
  colors: Float32Array;
  /** 0 for a star; otherwise the radius (galaxy radii) of a glowing HII region. */
  glow: Float32Array;
}

export function galaxyStarBuffers(count: number): GalaxyStarBuffers {
  return { positions: new Float32Array(count * 3), absMag: new Float32Array(count), colors: new Float32Array(count * 3), glow: new Float32Array(count) };
}

/** Relative weights of the map channels in the sample of bright stars. */
const YOUNG_WEIGHT = 2.5;
const HII_WEIGHT = 0.12;
const MAX_WEIGHT = 1 + YOUNG_WEIGHT + HII_WEIGHT;
const HII_COLOR: [number, number, number] = [1, 0.42, 0.55];
/** Give up on the disk after this many rejected draws for one star (an empty or unbaked map). */
const MAX_TRIES = 64;

/** Radius (scaled bulge units) enclosing fraction u of the bulge, from a tabulated profile. */
export function bulgeRadiusTable(truncation: number, size = 256): Float64Array {
  // dM ∝ s² (1/(s² + c²) − 1/(Rt² + c²)) ds, the profile the volume integrates.
  const c2 = BULGE_CORE * BULGE_CORE, floor = 1 / (truncation * truncation + c2);
  const cumulative = new Float64Array(size + 1);
  for (let i = 1; i <= size; i++) {
    const s = (truncation * (i - 0.5)) / size;
    cumulative[i] = cumulative[i - 1] + Math.max(0, s * s * (1 / (s * s + c2) - floor));
  }
  for (let i = 1; i <= size; i++) cumulative[i] /= cumulative[size] || 1;
  return cumulative;
}

function invert(table: Float64Array, truncation: number, u: number): number {
  let low = 0, high = table.length - 1;
  while (high - low > 1) {
    const middle = (low + high) >> 1;
    if (table[middle] < u) low = middle; else high = middle;
  }
  const span = table[high] - table[low] || 1;
  return (truncation * (low + (u - table[low]) / span)) / (table.length - 1);
}

function laplace(random: () => number, scale: number): number {
  const u = random() - 0.5;
  return -scale * Math.sign(u) * Math.log(1 - 2 * Math.abs(u));
}

/**
 * Fill stars [start, end) of `out` for one galaxy (seeded by `seed`, so the same galaxy always
 * resolves into the same stars). Returns the number written (fewer if the map rejected every draw).
 */
export function sampleGalaxyStars(model: GalaxyStarModel, seed: number, out: GalaxyStarBuffers, start: number, end: number): number {
  const random = seededRandom((seed * 2654435761 + start * 97) >>> 0);
  const table = bulgeRadiusTable(model.bulgeTruncation);
  const m = new Float32Array(4);
  const [h0, h1, h2, h3] = model.heights;
  const inverse = model.bulgeInverse;
  let n = start;
  for (let i = start; i < end; i++) {
    let x = 0, y = 0, z = 0, magnitude = 0, temperature = 4500, glow = 0;
    let disk = random() >= model.bulgeFraction && model.map !== null;
    if (disk) {
      let accepted = false;
      for (let tries = 0; tries < MAX_TRIES && !accepted; tries++) {
        const r = Math.sqrt(random()), angle = random() * Math.PI * 2;
        x = r * Math.cos(angle);
        z = r * Math.sin(angle);
        if (!model.map!(x, z, m)) continue;
        const weight = m[1] + m[0] * YOUNG_WEIGHT + m[3] * HII_WEIGHT;
        accepted = random() * MAX_WEIGHT < weight;
      }
      if (!accepted) disk = false;
      else {
        const pick = random() * (m[1] + m[0] * YOUNG_WEIGHT + m[3] * HII_WEIGHT);
        if (pick < m[3] * HII_WEIGHT) {
          // A glowing HII region around a young cluster.
          glow = 0.004 + random() * 0.008;
          magnitude = -8 - 2 * random();
          y = laplace(random, h2 * 0.6);
        } else if (pick < m[3] * HII_WEIGHT + m[0] * YOUNG_WEIGHT) {
          const red = random() < 0.1;
          magnitude = red ? -6 - 2 * random() : -2 - 6 * random() ** 2.2;
          temperature = red ? 3700 + 1300 * random() : 10 ** (4 + 0.45 * random());
          y = laplace(random, h2);
        } else {
          magnitude = 0.5 - 3.5 * random() ** 1.8;
          temperature = 3600 + 1800 * random();
          y = laplace(random, random() < model.thickFraction ? h1 : h0);
        }
        // Dust in the mid-plane dims what lies within it (1.086 magnitudes per unit optical depth).
        magnitude += 1.086 * 1.2 * m[2] * Math.exp(-Math.abs(y) / Math.max(h3, 1e-6));
      }
    }
    if (!disk) {
      const s = invert(table, model.bulgeTruncation, random());
      const cz = random() * 2 - 1, phi = random() * Math.PI * 2, sz = Math.sqrt(1 - cz * cz);
      const sx = s * sz * Math.cos(phi), sy = s * cz, sw = s * sz * Math.sin(phi);
      x = inverse[0] * sx + inverse[1] * sy + inverse[2] * sw;
      y = inverse[3] * sx + inverse[4] * sy + inverse[5] * sw;
      z = inverse[6] * sx + inverse[7] * sy + inverse[8] * sw;
      magnitude = 0.5 - 3.5 * random() ** 1.8;
      temperature = 3600 + 1800 * random();
    }
    out.positions[n * 3] = x;
    out.positions[n * 3 + 1] = y;
    out.positions[n * 3 + 2] = z;
    out.absMag[n] = magnitude;
    out.glow[n] = glow;
    if (glow > 0) out.colors.set(HII_COLOR, n * 3);
    else blackbodyLinearRgbFast(temperature, out.colors, n * 3);
    n++;
  }
  return n - start;
}
