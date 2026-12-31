import { celestialService } from "../../services/api";
import type { CatalogueFile } from "../../types/celestial";

/**
 * The cosmic web beyond the 2MRS galaxies (prepared by scripts/prepare-cosmic-web.py; sources
 * and method in ASSET_SOURCES.md).
 *
 * MEASURED: galaxies of three redshift surveys at the positions their redshifts give: the SDSS
 * main galaxy sample (Tempel et al. 2017, finger-of-god suppressed), the 6dF Galaxy Survey, and
 * the BOSS DR12 luminous galaxies to z = 0.7. Distances are comoving on Cosmicflows-4's scale
 * (H0 = 74.6 km/s/Mpc, flat ΛCDM with Ωm = 0.315). Each galaxy keeps its own measured
 * luminosity: every survey is flux-limited, so far away it records only luminous galaxies, and
 * the map shows exactly that.
 *
 * INFERRED (a model, not observations): one periodic ΛCDM box of galaxies (Planck 2018 spectrum,
 * truncated Zel'dovich approximation) tiled over the volume no survey has measured, out to
 * z ≈ 1. It shows what the structure there is like statistically, not where any galaxy is.
 */

export const WEB_FILES = {
  nearby: "deep/web-nearby.bin",
  boss: "deep/web-boss.bin",
  model: "deep/web-model.bin",
} as const satisfies Record<string, CatalogueFile>;

/** Absolute V magnitude of a measured galaxy: WEB_MAG_ZERO + WEB_MAG_STEP × code. */
export const WEB_MAG_ZERO = -30;
export const WEB_MAG_STEP = 0.08;
/** Colour code (5 bits): B − V = 0.2 + code / 31. */
export function webColourIndex(code: number): number {
  return 0.2 + (code & 31) / 31;
}
export const WEB_SURVEYS = ["SDSS main galaxy sample", "6dF Galaxy Survey", "BOSS DR12"] as const;
export type WebSurvey = (typeof WEB_SURVEYS)[number];

const GALAXY_HEADER = 32;
const GALAXY_VERSION = 2;
const MODEL_HEADER = 64;
const MODEL_VERSION = 2;

/**
 * One file of measured galaxies, stored cube by cube (cells of `cellMpc` on the Sun's lattice),
 * brightest first within each cube: drawing a prefix of a cube is a flux-limited selection.
 */
export interface WebGalaxies {
  count: number;
  /** Parsecs per position unit. */
  scalePc: number;
  /** Side of the cells (Mpc); cell (i, j, k) spans i…i+1 cell sides on each axis. */
  cellMpc: number;
  /** Per cell, in storage order: lattice i, j, k and its number of galaxies. */
  cells: Int32Array;
  /**
   * Per galaxy, 4 × int16: heliocentric x, y, z / scalePc (engine axes: J2000 ecliptic x, z, −y),
   * then (as uint16) the magnitude code | kind << 8, kind = colour (bits 0-4) | survey (bits 5-7).
   */
  records: Int16Array;
  surveys: WebSurvey[];
}

/** Magnitude code (bits 0-7) and kind (colour bits 0-4, survey bits 5-7) of record `i`. */
export function webRecordCodes(records: Int16Array, i: number): { light: number; kind: number } {
  const packed = records[i * 4 + 3] & 0xffff;
  return { light: packed & 0xff, kind: packed >> 8 };
}

/** The inferred structure: one box of model galaxies and the sky coverage of the surveys. */
export interface WebModel {
  count: number;
  grid: number;
  boxMpc: number;
  smoothingMpc: number;
  sigma8: number;
  biasExponent: number;
  /** Absolute V magnitude of each model galaxy (the box's light shared equally). */
  absMagV: number;
  fillStartMpc: number;
  fillEndMpc: number;
  coverWidth: number;
  coverHeight: number;
  /** Per sky cell (RGBA8): near depth, BOSS inner edge, BOSS outer edge, in COVER_UNIT_MPC. */
  coverage: Uint8Array;
  textureWidth: number;
  /** RGBA8 per galaxy: Lagrangian cell x, y, z; density code (128 + 64 log10 ρ/ρ̄). */
  cells: Uint8Array;
  /** RGBA8 per galaxy: Zel'dovich displacement at z = 0, 128 + 2 × Mpc per axis. */
  displacements: Uint8Array;
  /** Sub-cells per box side, and their side (Mpc). */
  subGrid: number;
  subCellMpc: number;
  /** Galaxies per sub-cell, sub-cell (i, j, k) at (i × subGrid + j) × subGrid + k (by its z = 0 position). */
  subCounts: Int32Array;
  /** RGBA8 per slot: the galaxies sub-cell by sub-cell, brightest first in each; index r + 256 g + 65536 b. */
  order: Uint8Array;
}

export const COVER_UNIT_MPC = 16;

function magic(view: DataView, expected: string, version: number): void {
  const found = String.fromCharCode(view.getUint8(0), view.getUint8(1), view.getUint8(2), view.getUint8(3));
  if (found !== expected) throw new Error(`Not a cosmic-web file (${expected}).`);
  if (view.getUint32(4, true) !== version) throw new Error("Unsupported cosmic-web file version.");
}

export function parseWebGalaxies(buffer: ArrayBuffer): WebGalaxies {
  if (buffer.byteLength < GALAXY_HEADER) throw new Error("Truncated cosmic-web galaxy file.");
  const view = new DataView(buffer);
  magic(view, "UCWG", GALAXY_VERSION);
  const count = view.getUint32(8, true);
  const scalePc = view.getFloat32(12, true);
  const bits = view.getUint32(16, true);
  const cellMpc = view.getFloat32(20, true);
  const cellCount = view.getUint32(24, true);
  if (buffer.byteLength !== GALAXY_HEADER + cellCount * 16 + count * 8 || !(scalePc > 0) || !(cellMpc > 0))
    throw new Error("Malformed cosmic-web galaxy file.");
  const cells = new Int32Array(buffer, GALAXY_HEADER, cellCount * 4);
  let total = 0;
  for (let c = 0; c < cellCount; c++) {
    if (cells[c * 4 + 3] <= 0) throw new Error("Malformed cosmic-web galaxy file.");
    total += cells[c * 4 + 3];
  }
  if (total !== count) throw new Error("Malformed cosmic-web galaxy file.");
  return {
    count,
    scalePc,
    cellMpc,
    cells,
    records: new Int16Array(buffer, GALAXY_HEADER + cellCount * 16, count * 4),
    surveys: WEB_SURVEYS.filter((_, i) => bits & (1 << i)),
  };
}

export function parseWebModel(buffer: ArrayBuffer): WebModel {
  if (buffer.byteLength < MODEL_HEADER) throw new Error("Truncated cosmic-web model file.");
  const view = new DataView(buffer);
  magic(view, "UCWM", MODEL_VERSION);
  const count = view.getUint32(8, true);
  const coverWidth = view.getUint32(44, true), coverHeight = view.getUint32(48, true), textureWidth = view.getUint32(52, true);
  const subGrid = view.getUint32(56, true), subCellMpc = view.getFloat32(60, true);
  const coverBytes = coverWidth * coverHeight * 4, subCells = subGrid ** 3;
  if (textureWidth === 0 || count % textureWidth !== 0 || subGrid === 0 || !(subCellMpc > 0)
    || buffer.byteLength !== MODEL_HEADER + coverBytes + count * 12 + subCells * 4)
    throw new Error("Malformed cosmic-web model file.");
  const subCounts = new Int32Array(buffer, MODEL_HEADER + coverBytes + count * 8, subCells);
  if (subCounts.reduce((sum, n) => sum + n, 0) !== count || subCounts.some((n) => n < 0)) throw new Error("Malformed cosmic-web model file.");
  return {
    count,
    grid: view.getUint32(12, true),
    boxMpc: view.getFloat32(16, true),
    smoothingMpc: view.getFloat32(20, true),
    sigma8: view.getFloat32(24, true),
    biasExponent: view.getFloat32(28, true),
    absMagV: view.getFloat32(32, true),
    fillStartMpc: view.getFloat32(36, true),
    fillEndMpc: view.getFloat32(40, true),
    coverWidth,
    coverHeight,
    coverage: new Uint8Array(buffer, MODEL_HEADER, coverBytes),
    textureWidth,
    cells: new Uint8Array(buffer, MODEL_HEADER + coverBytes, count * 4),
    displacements: new Uint8Array(buffer, MODEL_HEADER + coverBytes + count * 4, count * 4),
    subGrid,
    subCellMpc,
    subCounts,
    order: new Uint8Array(buffer, MODEL_HEADER + coverBytes + count * 8 + subCells * 4, count * 4),
  };
}

/**
 * Sky cell of a heliocentric direction in engine axes (the layout the preparation script uses:
 * rows equal in sin(declination) from the south pole, columns in right ascension from 0h).
 */
export function coverageCell(x: number, y: number, z: number, width: number, height: number): number {
  const obliquity = (23.4392911 * Math.PI) / 180;
  const length = Math.hypot(x, y, z) || 1;
  // Engine (x, y, z) = ecliptic (x, z, −y); equatorial from ecliptic by the obliquity.
  const ex = x / length, ey = -z / length, ez = y / length;
  const qy = ey * Math.cos(obliquity) - ez * Math.sin(obliquity);
  const qz = ey * Math.sin(obliquity) + ez * Math.cos(obliquity);
  const ra = (Math.atan2(qy, ex) / (2 * Math.PI) + 1) % 1;
  const row = Math.min(height - 1, Math.max(0, Math.floor(((qz + 1) / 2) * height)));
  const col = Math.min(width - 1, Math.max(0, Math.floor(ra * width)));
  return row * width + col;
}

/** Whether the model is drawn at `distanceMpc` from the Sun in sky cell `cell` (no survey measured it). */
export function modelShownAt(model: WebModel, cell: number, distanceMpc: number): boolean {
  if (distanceMpc < model.fillStartMpc || distanceMpc > model.fillEndMpc) return false;
  const near = model.coverage[cell * 4] * COVER_UNIT_MPC;
  const inner = model.coverage[cell * 4 + 1] * COVER_UNIT_MPC, outer = model.coverage[cell * 4 + 2] * COVER_UNIT_MPC;
  return distanceMpc >= near && !(outer > 0 && distanceMpc > inner && distanceMpc < outer);
}

const loads = new Map<CatalogueFile, Promise<ArrayBuffer>>();
function load(path: CatalogueFile): Promise<ArrayBuffer> {
  let pending = loads.get(path);
  if (!pending) {
    pending = celestialService.getCatalogueFile(path);
    pending.catch(() => loads.delete(path));
    loads.set(path, pending);
  }
  return pending;
}

export function loadWebGalaxies(file: typeof WEB_FILES.nearby | typeof WEB_FILES.boss): Promise<WebGalaxies> {
  return load(file).then(parseWebGalaxies);
}

export function loadWebModel(): Promise<WebModel> {
  return load(WEB_FILES.model).then(parseWebModel);
}
