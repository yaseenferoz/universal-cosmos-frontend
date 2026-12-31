import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  COVER_UNIT_MPC, coverageCell, modelShownAt, parseWebGalaxies, parseWebModel, WEB_FILES, WEB_MAG_STEP, WEB_MAG_ZERO, webRecordCodes,
  type WebModel,
} from "./cosmicWeb";

/** A version-2 galaxy file: cells as [i, j, k, n], records as [x, y, z, light, kind]. */
function galaxyFile(cells: number[][], records: number[][], options: { version?: number; magic?: string; extra?: number } = {}): ArrayBuffer {
  const count = records.length;
  const buffer = new ArrayBuffer(32 + cells.length * 16 + count * 8 + (options.extra ?? 0));
  const view = new DataView(buffer);
  [...(options.magic ?? "UCWG")].forEach((ch, i) => view.setUint8(i, ch.charCodeAt(0)));
  view.setUint32(4, options.version ?? 2, true);
  view.setUint32(8, count, true);
  view.setFloat32(12, 1000, true);
  view.setUint32(16, 0b101, true);
  view.setFloat32(20, 128, true);
  view.setUint32(24, cells.length, true);
  cells.forEach((cell, c) => cell.forEach((v, k) => view.setInt32(32 + c * 16 + k * 4, v, true)));
  const at = 32 + cells.length * 16;
  records.forEach(([x, y, z, light, kind], g) => {
    view.setInt16(at + g * 8, x, true);
    view.setInt16(at + g * 8 + 2, y, true);
    view.setInt16(at + g * 8 + 4, z, true);
    view.setUint16(at + g * 8 + 6, light | (kind << 8), true);
  });
  return buffer;
}

/** A version-2 model file with `count` galaxies (texture width 2), a 4 × 2 coverage map and a 1-cell sub-grid. */
function modelFile(count: number, coverage: number[], subCounts = [count]): ArrayBuffer {
  const coverW = 4, coverH = 2, subGrid = Math.round(Math.cbrt(subCounts.length));
  const buffer = new ArrayBuffer(64 + coverW * coverH * 4 + count * 12 + subCounts.length * 4);
  const view = new DataView(buffer);
  [..."UCWM"].forEach((ch, i) => view.setUint8(i, ch.charCodeAt(0)));
  view.setUint32(4, 2, true);
  view.setUint32(8, count, true);
  view.setUint32(12, 256, true);
  [1024, 4, 0.811, 0.6, -21.4, 300, 3073].forEach((v, i) => view.setFloat32(16 + i * 4, v, true));
  view.setUint32(44, coverW, true);
  view.setUint32(48, coverH, true);
  view.setUint32(52, 2, true);
  view.setUint32(56, subGrid, true);
  view.setFloat32(60, 1024 / subGrid, true);
  coverage.forEach((v, i) => view.setUint8(64 + i, v));
  const subAt = 64 + coverW * coverH * 4 + count * 8;
  subCounts.forEach((n, i) => view.setInt32(subAt + i * 4, n, true));
  return buffer;
}

function bundled(path: string): ArrayBuffer {
  const bytes = readFileSync(`public/${path}`);
  return bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength);
}

describe("cosmic-web galaxy files", () => {
  it("parse cells and packed records", () => {
    const parsed = parseWebGalaxies(galaxyFile([[0, 0, 0, 2], [-1, 2, 0, 1]], [[10, 20, 30, 100, 0x45], [11, 21, 31, 120, 0x1f], [-5, 300, 4, 255, 0xff]]));
    expect(parsed.count).toBe(3);
    expect(parsed.scalePc).toBe(1000);
    expect(parsed.cellMpc).toBe(128);
    expect([...parsed.cells]).toEqual([0, 0, 0, 2, -1, 2, 0, 1]);
    expect(parsed.surveys).toEqual(["SDSS main galaxy sample", "BOSS DR12"]);
    expect([...parsed.records.subarray(8, 11)]).toEqual([-5, 300, 4]);
    expect(webRecordCodes(parsed.records, 0)).toEqual({ light: 100, kind: 0x45 });
    // The top bit of the packed codes survives the int16 storage.
    expect(webRecordCodes(parsed.records, 2)).toEqual({ light: 255, kind: 0xff });
  });

  it("reject malformed files", () => {
    const records = [[0, 0, 0, 100, 0]];
    expect(() => parseWebGalaxies(new ArrayBuffer(8))).toThrow(/Truncated/);
    expect(() => parseWebGalaxies(galaxyFile([[0, 0, 0, 1]], records, { magic: "UCWM" }))).toThrow(/Not a cosmic-web file/);
    expect(() => parseWebGalaxies(galaxyFile([[0, 0, 0, 1]], records, { version: 1 }))).toThrow(/version/);
    expect(() => parseWebGalaxies(galaxyFile([[0, 0, 0, 1]], records, { extra: 2 }))).toThrow(/Malformed/);
    // Cells that do not account for every galaxy.
    expect(() => parseWebGalaxies(galaxyFile([[0, 0, 0, 2]], records))).toThrow(/Malformed/);
  });
});

describe("cosmic-web model file", () => {
  it("parses the header, textures, coverage and sub-cells", () => {
    const model = parseWebModel(modelFile(4, Array.from({ length: 32 }, (_, i) => i)));
    expect(model.count).toBe(4);
    expect(model.boxMpc).toBe(1024);
    expect(model.fillStartMpc).toBe(300);
    expect(model.coverWidth).toBe(4);
    expect(model.coverage[5]).toBe(5);
    expect(model.cells).toHaveLength(16);
    expect(model.subGrid).toBe(1);
    expect([...model.subCounts]).toEqual([4]);
    expect(model.order).toHaveLength(16);
  });

  it("rejects sub-cells that do not hold every galaxy", () => {
    expect(() => parseWebModel(modelFile(4, [], [3]))).toThrow(/Malformed/);
    expect(() => parseWebModel(modelFile(3, []))).toThrow(/Malformed/);
  });

  it("shows the model only where no survey measured the galaxies", () => {
    // Cell 0: measured to 320 Mpc; cell 1: also a BOSS shell from 640 to 2,240 Mpc.
    const coverage = new Array(32).fill(0);
    coverage[0] = 20;
    coverage.splice(4, 3, 20, 40, 140);
    const model: WebModel = parseWebModel(modelFile(2, coverage));
    expect(modelShownAt(model, 0, 310)).toBe(false);
    expect(modelShownAt(model, 0, 20 * COVER_UNIT_MPC + 1)).toBe(true);
    expect(modelShownAt(model, 1, 500)).toBe(true);
    expect(modelShownAt(model, 1, 1000)).toBe(false);
    expect(modelShownAt(model, 1, 2300)).toBe(true);
    // Never within the nearby galaxies (fill start) or beyond z = 1.
    expect(modelShownAt(model, 2, 200)).toBe(false);
    expect(modelShownAt(model, 2, 3100)).toBe(false);
  });
});

describe("sky coverage cells", () => {
  it("are equal-area rows from the south pole and right-ascension columns from 0h", () => {
    // Engine axes: (x_ecl, z_ecl, −y_ecl). The north celestial pole is ecliptic (0, sin ε, cos ε).
    const e = (23.4392911 * Math.PI) / 180;
    expect(Math.floor(coverageCell(0, Math.cos(e), -Math.sin(e), 180, 90) / 180)).toBe(89);
    expect(Math.floor(coverageCell(0, -Math.cos(e), Math.sin(e), 180, 90) / 180)).toBe(0);
    // The vernal equinox (RA 0h, Dec 0°) is the first column of the middle rows.
    const vernal = coverageCell(1, 0, 0, 180, 90);
    expect(vernal % 180).toBe(0);
    expect(Math.floor(vernal / 180)).toBe(45);
    // RA 6h, Dec 0° (ecliptic (0, cos ε, −sin ε)) is a quarter of the way round.
    const six = coverageCell(0, -Math.sin(e), -Math.cos(e), 180, 90);
    expect(six % 180).toBe(45);
  });
});

describe("bundled cosmic-web data", () => {
  it("stores each survey cell brightest first, its galaxies inside it", () => {
    for (const file of [WEB_FILES.nearby, WEB_FILES.boss]) {
      const galaxies = parseWebGalaxies(bundled(file));
      expect(galaxies.count).toBeGreaterThan(500_000);
      let start = 0, outside = 0, unsorted = 0;
      for (let c = 0; c < galaxies.cells.length / 4; c++) {
        const n = galaxies.cells[c * 4 + 3];
        for (let k = start; k < start + n; k++) {
          if (k > start && webRecordCodes(galaxies.records, k).light < webRecordCodes(galaxies.records, k - 1).light) unsorted++;
          for (let axis = 0; axis < 3; axis++) {
            const mpc = (galaxies.records[k * 4 + axis] * galaxies.scalePc) / 1e6;
            if (Math.floor(mpc / galaxies.cellMpc) !== galaxies.cells[c * 4 + axis]) outside++;
          }
        }
        start += n;
      }
      expect(unsorted).toBe(0);
      // Only rounding to the position unit can put a galaxy across a cell face.
      expect(outside / galaxies.count).toBeLessThan(0.005);
    }
  });

  it("orders the model brightest first, and again sub-cell by sub-cell", () => {
    const model = parseWebModel(bundled(WEB_FILES.model));
    const magnitude = (i: number) => WEB_MAG_ZERO + WEB_MAG_STEP * model.displacements[i * 4 + 3];
    let unsorted = 0;
    for (let i = 1; i < model.count; i++) if (magnitude(i) < magnitude(i - 1)) unsorted++;
    // The second order visits every galaxy once, in the first order's sequence within each sub-cell.
    const seen = new Uint8Array(model.count);
    let slot = 0;
    for (const n of model.subCounts) {
      let previous = -1;
      for (let k = 0; k < n; k++, slot++) {
        const i = model.order[slot * 4] + 256 * model.order[slot * 4 + 1] + 65536 * model.order[slot * 4 + 2];
        if (i <= previous) unsorted++;
        previous = i;
        seen[i]++;
      }
    }
    expect(unsorted).toBe(0);
    expect(seen.every((v) => v === 1)).toBe(true);
  });
});
