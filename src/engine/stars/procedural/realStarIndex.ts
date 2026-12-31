import type { GaiaTier } from "../../../data/stars/gaiaStars";
import { slabExtinction, toGalaxyFrame, type GalaxyStarDensity, type Vec3 } from "./galaxyDensity";
import { cellSizePc, LEVEL_COUNT, type CellAddress } from "./proceduralCells";
import { BAND_MAG, BRIGHTEST_MAG } from "./stellarPopulation";

/**
 * MEASURED stars (Gaia DR3) sorted into the procedural octree's cells, so the procedural field
 * draws them in the cells they belong to, alongside (and instead of) generated stars. A star's
 * level is its absolute-magnitude band, from its V, its distance and the model's dust between it
 * and the Sun: the same dust the field draws it through, so from the Sun it shows at its measured
 * brightness. Cells are addressed relative to the Sun's cell at each level; G < 11 stars lie
 * within about 16 cells of it at every level (the octree's scaling), and 63 are allowed.
 */

const OFFSET_BITS = 7;
const OFFSET_RANGE = 1 << (OFFSET_BITS - 1);
const OFFSET_MASK = (1 << OFFSET_BITS) - 1;
const NO_CELL = 0xffffffff;

export interface RealStarRef {
  tier: number;
  index: number;
}

/** Absolute-magnitude band (level) of a star, as the procedural populations' bands. */
export function realStarLevel(absMagV: number): number {
  return Math.max(0, Math.min(LEVEL_COUNT - 1, Math.floor((absMagV - BRIGHTEST_MAG) / BAND_MAG)));
}

export class RealStarIndex {
  /** Stars per tier, then a running row number across tiers. */
  private readonly offsets: number[];
  private constructor(
    readonly modelKey: string,
    /** Apparent V from the Sun the stars are complete to: the procedural field leaves out brighter ones. */
    readonly magnitudeLimit: number,
    readonly tiers: readonly GaiaTier[],
    private readonly sunCells: Int32Array,
    private readonly keys: Uint32Array,
    private readonly starts: Uint32Array,
    private readonly rows: Uint32Array,
    /** Absolute V of each row (dust from the Sun removed). */
    readonly absMagV: Float32Array,
    private readonly cellOf: Uint32Array,
    /** Rows outside the addressable cells (none expected). */
    readonly dropped: number,
  ) {
    this.offsets = [];
    let total = 0;
    for (const tier of tiers) {
      this.offsets.push(total);
      total += tier.count;
    }
  }

  get count(): number {
    return this.rows.length;
  }

  get cellCount(): number {
    return this.keys.length;
  }

  /**
   * Sort the tiers' stars into the model's cells. `pause` is awaited between chunks of work, so a
   * caller can spread the build over frames; tiers are `vMax`-ordered (each completes the last).
   */
  static async build(model: GalaxyStarDensity, tiers: readonly GaiaTier[], pause: () => Promise<void> = async () => undefined, chunk = 65_536): Promise<RealStarIndex> {
    const sun = model.catalogue?.sun;
    if (!sun) throw new Error("Real stars need a model with the Sun's catalogue.");
    const sunCells = new Int32Array(LEVEL_COUNT * 3);
    for (let level = 0; level < LEVEL_COUNT; level++) {
      const size = cellSizePc(level);
      for (let axis = 0; axis < 3; axis++) sunCells[level * 3 + axis] = Math.floor(sun[axis] / size);
    }
    const total = tiers.reduce((sum, tier) => sum + tier.count, 0);
    const keys = new Uint32Array(total), absMagV = new Float32Array(total);
    const g: Vec3 = [0, 0, 0], p: Vec3 = [0, 0, 0];
    const { perPc, scaleHeightPc } = model.dust;
    let row = 0, dropped = 0;
    for (const tier of tiers) {
      for (let start = 0; start < tier.count; start += chunk) {
        const end = Math.min(tier.count, start + chunk);
        for (let i = start; i < end; i++, row++) {
          p[0] = tier.positions[i * 3];
          p[1] = tier.positions[i * 3 + 1];
          p[2] = tier.positions[i * 3 + 2];
          toGalaxyFrame(model, p, g);
          const distance = tier.distancePc[i];
          const extinction = slabExtinction(sun[2], g[2], distance, perPc, scaleHeightPc);
          const absolute = tier.vMag[i] - 5 * Math.log10(distance / 10) - extinction;
          absMagV[row] = absolute;
          const level = realStarLevel(absolute), size = cellSizePc(level);
          const di = Math.floor(g[0] / size) - sunCells[level * 3];
          const dj = Math.floor(g[1] / size) - sunCells[level * 3 + 1];
          const dk = Math.floor(g[2] / size) - sunCells[level * 3 + 2];
          if (Math.max(Math.abs(di), Math.abs(dj), Math.abs(dk)) >= OFFSET_RANGE - 1) {
            keys[row] = NO_CELL;
            dropped++;
            continue;
          }
          keys[row] = ((level << (3 * OFFSET_BITS)) | ((di + OFFSET_RANGE) << (2 * OFFSET_BITS)) | ((dj + OFFSET_RANGE) << OFFSET_BITS) | (dk + OFFSET_RANGE)) >>> 0;
        }
        await pause();
      }
    }
    const order = await sortByKey(keys, total - dropped, pause);
    // Unique cells and where their rows start.
    let cells = 0;
    for (let n = 0; n < order.length; n++) if (n === 0 || keys[order[n]] !== keys[order[n - 1]]) cells++;
    const unique = new Uint32Array(cells), starts = new Uint32Array(cells + 1);
    for (let n = 0, c = -1; n < order.length; n++) {
      if (n === 0 || keys[order[n]] !== keys[order[n - 1]]) {
        unique[++c] = keys[order[n]];
        starts[c] = n;
      }
    }
    starts[cells] = order.length;
    const limit = tiers.length ? tiers[tiers.length - 1].file.vMax : -Infinity;
    return new RealStarIndex(model.key, limit, tiers, sunCells, unique, starts, order, absMagV, keys, dropped);
  }

  private keyOf(cell: CellAddress): number {
    const s = this.sunCells, l = cell.level;
    const di = cell.i - s[l * 3], dj = cell.j - s[l * 3 + 1], dk = cell.k - s[l * 3 + 2];
    if (Math.max(Math.abs(di), Math.abs(dj), Math.abs(dk)) >= OFFSET_RANGE - 1) return NO_CELL;
    return ((l << (3 * OFFSET_BITS)) | ((di + OFFSET_RANGE) << (2 * OFFSET_BITS)) | ((dj + OFFSET_RANGE) << OFFSET_BITS) | (dk + OFFSET_RANGE)) >>> 0;
  }

  /** Rows of the stars in a cell, in a fixed order (empty when none). */
  cellRows(cell: CellAddress): Uint32Array {
    const key = this.keyOf(cell);
    if (key === NO_CELL) return EMPTY;
    let lo = 0, hi = this.keys.length - 1;
    while (lo <= hi) {
      const mid = (lo + hi) >>> 1, value = this.keys[mid];
      if (value === key) return this.rows.subarray(this.starts[mid], this.starts[mid + 1]);
      if (value < key) lo = mid + 1;
      else hi = mid - 1;
    }
    return EMPTY;
  }

  /** The cell a row is in, and its place among the cell's real stars (null for a dropped row). */
  locate(row: number): { cell: CellAddress; place: number } | null {
    const key = this.cellOf[row];
    if (key === undefined || key === NO_CELL) return null;
    const level = key >>> (3 * OFFSET_BITS), s = this.sunCells;
    const cell = {
      level,
      i: ((key >>> (2 * OFFSET_BITS)) & OFFSET_MASK) - OFFSET_RANGE + s[level * 3],
      j: ((key >>> OFFSET_BITS) & OFFSET_MASK) - OFFSET_RANGE + s[level * 3 + 1],
      k: (key & OFFSET_MASK) - OFFSET_RANGE + s[level * 3 + 2],
    };
    const place = this.cellRows(cell).indexOf(row);
    return place < 0 ? null : { cell, place };
  }

  /** Tier and index within it of a row. */
  ref(row: number): RealStarRef {
    let tier = this.offsets.length - 1;
    while (tier > 0 && this.offsets[tier] > row) tier--;
    return { tier, index: row - this.offsets[tier] };
  }

  row(ref: RealStarRef): number {
    return this.offsets[ref.tier] + ref.index;
  }
}

const EMPTY = new Uint32Array(0);

/** Rows ordered by key (an LSD radix sort, two 13-bit passes over 26-bit keys; NO_CELL rows left out), pausing after each pass. */
export async function sortByKey(keys: Uint32Array, valid: number, pause: () => Promise<void> = async () => undefined): Promise<Uint32Array> {
  let order = new Uint32Array(valid), spare = new Uint32Array(valid);
  for (let i = 0, n = 0; i < keys.length; i++) if (keys[i] !== NO_CELL) order[n++] = i;
  const counts = new Uint32Array(1 << 13);
  for (const shift of [0, 13]) {
    counts.fill(0);
    for (let n = 0; n < valid; n++) counts[(keys[order[n]] >>> shift) & 0x1fff]++;
    let sum = 0;
    for (let b = 0; b < counts.length; b++) {
      const c = counts[b];
      counts[b] = sum;
      sum += c;
    }
    for (let n = 0; n < valid; n++) spare[counts[(keys[order[n]] >>> shift) & 0x1fff]++] = order[n];
    [order, spare] = [spare, order];
    await pause();
  }
  return order;
}
