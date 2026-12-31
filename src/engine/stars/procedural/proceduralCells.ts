import {
  fromGalaxyFrame, OLD_CHANNEL, sampleHeight, slabExtinction, spheroidDensity, verticalFraction, YOUNG_CHANNEL,
  type GalaxyStarDensity, type Vec3,
} from "./galaxyDensity";
import { BAND_COUNT, BAND_MAG, BRIGHTEST_MAG, populationPool, seededStream, type PopulationId, type StarStage } from "./stellarPopulation";

/**
 * ILLUSTRATIVE stars filling a galaxy, generated on demand from its density model in an octree of
 * cells, as procedural universe renderers do (in the spirit of level-of-detail star fields; this
 * is our own scheme). Level L holds the stars of absolute-magnitude band L (BAND_MAG wide, a factor
 * of 2 in the distance at which they show), in cubes of ROOT_CELL_PC / 2^L: each level is the
 * last one's stars twice as faint in cells half as big, so the cells to load around a viewer are
 * the same in number at every level. A cell's stars come only from its address and the galaxy's
 * seed, so they are the same every visit and nothing is stored.
 */

export const LEVEL_COUNT = BAND_COUNT;
export const ROOT_CELL_PC = 4096;
/** Most stars generated in one cell (the dense centres of bulges at the coarse levels). */
export const MAX_CELL_STARS = 4096;
/** Stars brighter than band 0's edge are counted in band 0; it is loaded as if they reach this magnitude. */
const LEVEL0_BRIGHTEST = BRIGHTEST_MAG - 1.5;

export function cellSizePc(level: number): number {
  return ROOT_CELL_PC / 2 ** level;
}

/** Brightest absolute magnitude in a level's band. */
export function levelBrightestMag(level: number): number {
  return level === 0 ? LEVEL0_BRIGHTEST : BRIGHTEST_MAG + level * BAND_MAG;
}

/** Farthest distance (pc) at which a level's brightest stars are brighter than apparent magnitude m (no dust). */
export function levelReachPc(level: number, apparentMag: number): number {
  return 10 ** ((apparentMag - levelBrightestMag(level) + 5) / 5);
}

export interface CellAddress {
  level: number;
  i: number;
  j: number;
  k: number;
}

/** 32-bit integer hash (Murmur3 finaliser over a mixed word sequence). */
export function hashWords(...words: number[]): number {
  let h = 0x9e3779b9;
  for (const word of words) {
    let k = Math.imul(word | 0, 0xcc9e2d51);
    k = (k << 15) | (k >>> 17);
    h ^= Math.imul(k, 0x1b873593);
    h = (h << 13) | (h >>> 19);
    h = (Math.imul(h, 5) + 0xe6546b64) | 0;
  }
  h ^= h >>> 16;
  h = Math.imul(h, 0x85ebca6b);
  h ^= h >>> 13;
  h = Math.imul(h, 0xc2b2ae35);
  h ^= h >>> 16;
  return h >>> 0;
}

export function cellSeed(model: Pick<GalaxyStarDensity, "seed">, cell: CellAddress): number {
  return hashWords(model.seed, cell.level, cell.i, cell.j, cell.k);
}

/** Stable key of a cell ("milky-way/7/12/-3/0"). */
export function cellKey(modelKey: string, cell: CellAddress): string {
  return `${modelKey}/${cell.level}/${cell.i}/${cell.j}/${cell.k}`;
}

/** Stable key of a procedural star: its cell's key and its place in the cell. */
export function proceduralStarKey(modelKey: string, cell: CellAddress, index: number): string {
  return `${cellKey(modelKey, cell)}/${index}`;
}

export function parseProceduralStarKey(key: string): { modelKey: string; cell: CellAddress; index: number } | null {
  const parts = key.split("/");
  if (parts.length !== 6) return null;
  const [modelKey, ...rest] = parts;
  const numbers = rest.map(Number);
  if (!/^[a-z0-9-]+$/.test(modelKey) || numbers.some((n) => !Number.isInteger(n))) return null;
  const [level, i, j, k, index] = numbers;
  if (level < 0 || level >= LEVEL_COUNT || index < 0 || index >= MAX_CELL_STARS) return null;
  return { modelKey, cell: { level, i, j, k }, index };
}

const NAME_ALPHABET = "0123456789ABCDEFGHJKLMNPQRSTUVWXYZ";

/**
 * A procedural star's designation, e.g. "UC H-4K9QZT-15": UC (this explorer's procedural stars),
 * a letter for the brightness band (A brightest), six characters from its cell and galaxy, and
 * its number in the cell. Not an astronomical designation.
 */
export function proceduralStarName(model: Pick<GalaxyStarDensity, "seed">, cell: CellAddress, index: number): string {
  let h = hashWords(model.seed, cell.level, cell.i, cell.j, cell.k, 0x51ed);
  let code = "";
  for (let n = 0; n < 6; n++) {
    code += NAME_ALPHABET[h % NAME_ALPHABET.length];
    h = Math.floor(h / NAME_ALPHABET.length);
  }
  return `UC ${String.fromCharCode(65 + cell.level)}-${code}-${index + 1}`;
}

/** Galaxy-frame bounds of a cell (pc). */
export function cellBounds(cell: CellAddress): { min: Vec3; size: number } {
  const size = cellSizePc(cell.level);
  return { min: [cell.i * size, cell.j * size, cell.k * size], size };
}

function diskGrid(size: number): number {
  return size >= 1024 ? 8 : size >= 256 ? 4 : size >= 64 ? 2 : 1;
}

function spheroidGrid(size: number): number {
  return size >= 512 ? 5 : size >= 64 ? 3 : 1;
}

/** Whether a cell can hold any of the model's stars (inside 1.3 disk radii, or the bulge's box). */
function cellInGalaxy(model: GalaxyStarDensity, min: Vec3, size: number): boolean {
  const reach = model.radiusPc * 1.3;
  const dx = Math.max(min[0], Math.min(0, min[0] + size)), dy = Math.max(min[1], Math.min(0, min[1] + size));
  return Math.hypot(dx, dy) < reach && Math.abs(Math.max(min[2], Math.min(0, min[2] + size))) < reach;
}

export interface ComponentExpectation {
  population: PopulationId;
  /** Expected number of this cell's band stars from the component. */
  expected: number;
  /** Disk: index into model.disks; spheroid: −1. */
  component: number;
  /** Sub-cells per axis of the cell's sampling grid (2D for disks, 3D for the spheroid). */
  grid: number;
  /** Cumulative share of the component's stars per sub-cell (last = 1), to place stars by. */
  cumulative: Float64Array;
}

function cumulate(values: Float64Array): Float64Array {
  let sum = 0;
  for (let i = 0; i < values.length; i++) values[i] = sum += values[i];
  for (let i = 0; i < values.length; i++) values[i] /= sum || 1;
  return values;
}

/** Expected numbers of a cell's stars (its level's band) from each component of the model. */
export function cellExpectations(model: GalaxyStarDensity, cell: CellAddress): ComponentExpectation[] {
  const { min, size } = cellBounds(cell);
  const result: ComponentExpectation[] = [];
  if (!cellInGalaxy(model, min, size)) return result;
  const n = diskGrid(size), step = size / n;
  // The map at the centres of the cell's n × n sub-cells, sampled once for all disks.
  let young: Float64Array | null = null, old: Float64Array | null = null;
  const sampled = (channel: number) => {
    if (!young || !old) {
      const sample = new Float32Array(4);
      young = new Float64Array(n * n);
      old = new Float64Array(n * n);
      for (let a = 0; a < n; a++) for (let b = 0; b < n; b++) {
        if (!model.map(min[0] + (a + 0.5) * step, min[1] + (b + 0.5) * step, sample)) continue;
        young[a * n + b] = sample[YOUNG_CHANNEL];
        old[a * n + b] = sample[OLD_CHANNEL];
      }
    }
    return channel === YOUNG_CHANNEL ? young : old;
  };
  model.disks.forEach((disk, component) => {
    const fraction = populationPool(disk.population).fraction[cell.level];
    if (fraction <= 0) return;
    const vertical = verticalFraction(min[2], min[2] + size, disk.scaleHeightPc);
    if (vertical < 1e-12) return;
    const values = sampled(disk.channel);
    let sum = 0;
    for (const value of values) sum += value;
    const expected = sum * step * step * disk.surfaceScale * vertical * fraction;
    if (expected > 1e-9) result.push({ population: disk.population, expected, component, grid: n, cumulative: cumulate(values.slice()) });
  });
  const spheroid = model.spheroid;
  if (spheroid) {
    const fraction = populationPool(spheroid.population).fraction[cell.level];
    const e = spheroid.extent;
    const outside = min[0] > e[0] || min[0] + size < -e[0] || min[1] > e[1] || min[1] + size < -e[1] || min[2] > e[2] || min[2] + size < -e[2];
    if (fraction > 0 && !outside) {
      const m = spheroidGrid(size), h = size / m;
      const values = new Float64Array(m * m * m);
      let sum = 0;
      for (let a = 0; a < m; a++) for (let b = 0; b < m; b++) for (let c = 0; c < m; c++) {
        const rho = spheroidDensity(spheroid, min[0] + (a + 0.5) * h, min[1] + (b + 0.5) * h, min[2] + (c + 0.5) * h);
        values[(a * m + b) * m + c] = rho;
        sum += rho;
      }
      const expected = sum * h * h * h * fraction;
      if (expected > 1e-9) result.push({ population: spheroid.population, expected, component: -1, grid: m, cumulative: cumulate(values) });
    }
  }
  return result;
}

/** Index of the first entry of a cumulative table at or above u. */
function searchCumulative(cumulative: Float64Array, u: number): number {
  let low = 0, high = cumulative.length - 1;
  while (low < high) {
    const middle = (low + high) >> 1;
    if (cumulative[middle] < u) low = middle + 1; else high = middle;
  }
  return low;
}

/** Poisson deviate (Knuth for small means, a rounded normal for large). */
export function poisson(mean: number, random: () => number): number {
  if (mean <= 0) return 0;
  if (mean > 40) {
    const u = Math.max(random(), 1e-12), v = random();
    return Math.max(0, Math.round(mean + Math.sqrt(mean) * Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v)));
  }
  const limit = Math.exp(-mean);
  let k = 0, p = random();
  while (p > limit) {
    k++;
    p *= random();
  }
  return k;
}

/** One generated star. Positions are heliocentric parsecs (engine axes). */
export interface GeneratedStar {
  /** Place in its cell (part of its key and name). */
  index: number;
  position: Vec3;
  absMagV: number;
  temperatureK: number;
  radiusSolar: number;
  massSolar: number;
  ageGyr: number;
  stage: StarStage;
  population: PopulationId;
}

/**
 * The stars of one cell, in a fixed order. Stars the real catalogue lists (model.catalogue) are
 * left out but keep their numbers, so every star's index, and so its key and name, never changes.
 */
export function generateCell(model: GalaxyStarDensity, cell: CellAddress, expectations = cellExpectations(model, cell)): GeneratedStar[] {
  const stars: GeneratedStar[] = [];
  if (!expectations.length) return stars;
  const random = seededStream(cellSeed(model, cell));
  const { min, size } = cellBounds(cell);
  const local: Vec3 = [0, 0, 0];
  const catalogue = model.catalogue;
  let index = 0;
  for (const part of expectations) {
    const count = Math.min(poisson(part.expected, random), MAX_CELL_STARS - index);
    const pool = populationPool(part.population);
    const disk = part.component >= 0 ? model.disks[part.component] : null;
    for (let n = 0; n < count; n++, index++) {
      // Position: a sub-cell chosen in proportion to the density, uniform within it (disks: the
      // height from the exponential layer).
      const sub = searchCumulative(part.cumulative, random());
      const g = part.grid, step = size / g;
      if (disk) {
        local[0] = min[0] + (Math.floor(sub / g) + random()) * step;
        local[1] = min[1] + ((sub % g) + random()) * step;
        local[2] = sampleHeight(min[2], min[2] + size, disk.scaleHeightPc, random());
      } else {
        local[0] = min[0] + (Math.floor(sub / (g * g)) + random()) * step;
        local[1] = min[1] + (Math.floor(sub / g) % g + random()) * step;
        local[2] = min[2] + ((sub % g) + random()) * step;
      }
      const drawn = pool.draw(cell.level, random());
      // Slight variety between stars drawn from the same sample.
      const jitter = random(), tint = random();
      if (!drawn) continue;
      const absMagV = drawn.absMagV + (jitter - 0.5) * 0.3;
      if (catalogue) {
        const dx = local[0] - catalogue.sun[0], dy = local[1] - catalogue.sun[1], dz = local[2] - catalogue.sun[2];
        const distance = Math.hypot(dx, dy, dz);
        if (distance < catalogue.radiusPc) continue;
        const extinction = slabExtinction(catalogue.sun[2], local[2], distance, model.dust.perPc, model.dust.scaleHeightPc);
        if (absMagV + 5 * Math.log10(distance / 10) + extinction < catalogue.magnitudeLimit) continue;
      }
      const temperatureK = drawn.temperatureK * (0.97 + 0.06 * tint);
      stars.push({
        index, position: fromGalaxyFrame(model, local), absMagV, temperatureK,
        radiusSolar: drawn.radiusSolar * (temperatureK / drawn.temperatureK) ** -2 * 10 ** (-0.2 * (absMagV - drawn.absMagV)),
        massSolar: drawn.massSolar, ageGyr: drawn.ageGyr, stage: drawn.stage, population: part.population,
      });
    }
  }
  return stars;
}
