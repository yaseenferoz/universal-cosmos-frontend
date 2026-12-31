import { celestialService } from "../../services/api";
import type { CatalogueFile } from "../../types/celestial";

/**
 * MEASURED stars from ESA Gaia Data Release 3 that the HYG catalogue does not hold: every Gaia
 * star brighter than V = 11 without a Hipparcos match, with the geometric distances of
 * Bailer-Jones et al. 2021, GSP-Phot temperatures and metallicities where Gaia derived them, and
 * ICRS positions at epoch J2016.0 (prepared by scripts/prepare-gaia.py; provenance in
 * ASSET_SOURCES.md). Three files by V (< 9, 9-10, 10-11), so the brightest load first; each has
 * a companion file of identifiers and exact photometry read one record at a time.
 */

export interface GaiaTierFile {
  stars: CatalogueFile;
  ids: CatalogueFile;
  /** Faintest V the tier holds (exclusive). */
  vMax: number;
}

export const GAIA_TIERS: readonly GaiaTierFile[] = [
  { stars: "stars/gaia-dr3-v9.bin", ids: "stars/gaia-dr3-v9-ids.bin", vMax: 9 },
  { stars: "stars/gaia-dr3-v10.bin", ids: "stars/gaia-dr3-v10-ids.bin", vMax: 10 },
  { stars: "stars/gaia-dr3-v11.bin", ids: "stars/gaia-dr3-v11-ids.bin", vMax: 11 },
];

const HEADER_BYTES = 32;
const STAR_RECORD = 11;
const ID_RECORD = 16;
const OBLIQUITY = (23.4392911 * Math.PI) / 180;
const LOG_DISTANCE_SCALE = 5 / 65535;
export const GAIA_FLAG_RUWE = 1;
export const GAIA_FLAG_TEFF_FROM_COLOUR = 2;

/** One tier's stars, decoded for drawing; the rest stays in the packed records. */
export interface GaiaTier {
  file: GaiaTierFile;
  count: number;
  /** Heliocentric positions, engine axes (+X equinox, +Y ecliptic north), parsecs. */
  positions: Float32Array;
  distancePc: Float32Array;
  /** V from G and BP−RP (Riello et al. 2021), as observed from the Sun (dust included). */
  vMag: Float32Array;
  /** Effective temperature, K (GSP-Phot, or estimated from colour where the flag says so). */
  temperatureK: Float32Array;
  /** Packed records (G, BP−RP, [M/H], flags). */
  records: Uint8Array;
}

/**
 * G − V from BP − RP (Riello et al. 2021, A&A 649, A3, table C.2; valid for −0.5 to 2.75, σ 0.03
 * mag), continued past 2.75 along its slope there, as the preparation script does.
 */
export function gaiaGMinusV(bpRp: number): number {
  const c = Math.max(-0.5, Math.min(2.75, bpRp));
  const poly = -0.02704 + 0.01424 * c - 0.2156 * c * c + 0.01426 * c * c * c;
  const slope = 0.01424 - 2 * 0.2156 * 2.75 + 3 * 0.01426 * 2.75 * 2.75;
  return bpRp > 2.75 ? poly + slope * (bpRp - 2.75) : poly;
}

function checkHeader(buffer: ArrayBuffer, record: number): { view: DataView; count: number; vMin: number; vMax: number } {
  const view = new DataView(buffer);
  if (buffer.byteLength < HEADER_BYTES || String.fromCharCode(...new Uint8Array(buffer, 0, 4)) !== "UCGA")
    throw new Error("Not a Universal Cosmos Gaia star file.");
  const version = view.getUint32(4, true), count = view.getUint32(8, true);
  if (version !== 1 || view.getUint32(12, true) !== record || buffer.byteLength !== HEADER_BYTES + count * record)
    throw new Error("Unsupported or truncated Gaia star file.");
  return { view, count, vMin: view.getFloat32(16, true), vMax: view.getFloat32(20, true) };
}

export function parseGaiaTier(buffer: ArrayBuffer, file: GaiaTierFile): GaiaTier {
  const tier = allocateTier(buffer, file);
  decodeStars(tier, 0, tier.count);
  return tier;
}

/** As parseGaiaTier, awaiting `pause` between chunks of stars (so a large tier does not stall a frame). */
export async function parseGaiaTierInSteps(buffer: ArrayBuffer, file: GaiaTierFile, pause: () => Promise<void>, chunk = 32_768): Promise<GaiaTier> {
  const tier = allocateTier(buffer, file);
  for (let start = 0; start < tier.count; start += chunk) {
    decodeStars(tier, start, Math.min(tier.count, start + chunk));
    await pause();
  }
  return tier;
}

function allocateTier(buffer: ArrayBuffer, file: GaiaTierFile): GaiaTier {
  const { count } = checkHeader(buffer, STAR_RECORD);
  return {
    file, count, positions: new Float32Array(count * 3), distancePc: new Float32Array(count), vMag: new Float32Array(count),
    temperatureK: new Float32Array(count), records: new Uint8Array(buffer, HEADER_BYTES),
  };
}

function decodeStars(tier: GaiaTier, from: number, to: number): void {
  const { records: bytes, positions, distancePc, vMag, temperatureK } = tier;
  const cosE = Math.cos(OBLIQUITY), sinE = Math.sin(OBLIQUITY);
  for (let i = from, o = from * STAR_RECORD; i < to; i++, o += STAR_RECORD) {
    const ra = ((bytes[o] | (bytes[o + 1] << 8)) * 2 * Math.PI) / 65536;
    const decCode = bytes[o + 2] | (bytes[o + 3] << 8);
    const dec = (((decCode << 16) >> 16) * Math.PI) / 2 / 32767;
    const distance = 10 ** ((bytes[o + 4] | (bytes[o + 5] << 8)) * LOG_DISTANCE_SCALE);
    // ICRS unit vector → ecliptic → engine axes (x, z_ecl, −y_ecl), as the HYG preparation.
    const x = Math.cos(dec) * Math.cos(ra), y = Math.cos(dec) * Math.sin(ra), z = Math.sin(dec);
    positions[i * 3] = distance * x;
    positions[i * 3 + 1] = distance * (-y * sinE + z * cosE);
    positions[i * 3 + 2] = -distance * (y * cosE + z * sinE);
    distancePc[i] = distance;
    const g = bytes[o + 6] / 20 - 1.5, colour = bytes[o + 7];
    vMag[i] = colour === 255 ? g : g - gaiaGMinusV(colour / 40 - 1);
    const t = bytes[o + 8];
    // No temperature (no colour either): a K dwarf's, the commonest kind at these magnitudes.
    temperatureK[i] = t === 0 ? 5000 : 2000 * 30 ** ((t - 1) / 254);
  }
}

/** G (0.05 mag steps), BP−RP (null when Gaia has none), [M/H] (null when none) and flags of one star. */
export function gaiaPhotometry(tier: GaiaTier, i: number): { g: number; bpRp: number | null; metallicity: number | null; flags: number } {
  const o = i * STAR_RECORD, r = tier.records;
  const mh = (r[o + 9] << 24) >> 24;
  return { g: r[o + 6] / 20 - 1.5, bpRp: r[o + 7] === 255 ? null : r[o + 7] / 40 - 1, metallicity: mh === -128 ? null : mh / 40, flags: r[o + 10] };
}

/** A star's identifier, distance bounds and exact photometry, from the tier's identifier file. */
export interface GaiaDetail {
  /** Gaia DR3 source_id (a 64-bit integer, as text). */
  sourceId: string;
  /** 16th and 84th percentiles of the geometric distance, pc. */
  distanceLowPc: number;
  distanceHighPc: number;
  g: number;
  bpRp: number | null;
}

export function parseGaiaDetail(buffer: ArrayBuffer): GaiaDetail {
  if (buffer.byteLength !== ID_RECORD) throw new Error("Truncated Gaia identifier record.");
  const view = new DataView(buffer);
  const colour = view.getUint16(14, true);
  return {
    sourceId: view.getBigUint64(0, true).toString(),
    distanceLowPc: 10 ** (view.getUint16(8, true) * LOG_DISTANCE_SCALE),
    distanceHighPc: 10 ** (view.getUint16(10, true) * LOG_DISTANCE_SCALE),
    g: view.getUint16(12, true) / 1000 - 1.5,
    bpRp: colour === 65535 ? null : colour / 1000 - 1,
  };
}

const tierLoads = new Map<CatalogueFile, Promise<GaiaTier>>();
/** One tier, fetched once and decoded in steps (`pause` between them). */
export function loadGaiaTier(file: GaiaTierFile, pause: () => Promise<void> = async () => undefined): Promise<GaiaTier> {
  let pending = tierLoads.get(file.stars);
  if (!pending) {
    pending = celestialService.getCatalogueFile(file.stars).then((buffer) => parseGaiaTierInSteps(buffer, file, pause));
    pending.catch(() => tierLoads.delete(file.stars));
    tierLoads.set(file.stars, pending);
  }
  return pending;
}

const details = new Map<string, GaiaDetail>();
const detailLoads = new Map<string, Promise<GaiaDetail>>();
const listeners = new Set<() => void>();
let detailVersion = 0;

/** The detail record of star `index` in a tier (cached; listeners hear when it arrives). */
export function loadGaiaDetail(file: GaiaTierFile, index: number): Promise<GaiaDetail> {
  const key = `${file.ids}#${index}`;
  const known = details.get(key);
  if (known) return Promise.resolve(known);
  let pending = detailLoads.get(key);
  if (!pending) {
    pending = celestialService.getCatalogueRange(file.ids, HEADER_BYTES + index * ID_RECORD, ID_RECORD).then((buffer) => {
      const detail = parseGaiaDetail(buffer);
      details.set(key, detail);
      detailVersion++;
      for (const listener of listeners) listener();
      return detail;
    });
    pending.catch(() => undefined).finally(() => detailLoads.delete(key));
    detailLoads.set(key, pending);
  }
  return pending;
}

export function cachedGaiaDetail(file: GaiaTierFile, index: number): GaiaDetail | undefined {
  return details.get(`${file.ids}#${index}`);
}

/** For useSyncExternalStore: re-render when a detail record arrives. */
export function subscribeGaiaDetails(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function gaiaDetailVersion(): number {
  return detailVersion;
}
