import { describe, expect, it } from "vitest";
import { CRITICAL_IMPACT } from "../../data/deep/blackHoles";
import {
  buildDiskOffsets, buildDiskOrbitTable, DISK_COLUMNS, DISK_INNER, DISK_ROWS, DISK_SWEEP_MAX, diskFlux, diskImpact, diskRedshift, diskRow, FELL_IN,
} from "./accretionDisk";
import { deflection } from "./lensing";

const table = buildDiskOrbitTable();
const rowOf = (b: number) => Math.round(diskRow(b) * (DISK_ROWS - 1));
const column = (swept: number) => (swept / DISK_SWEEP_MAX) * (DISK_COLUMNS - 1);
/** u along a row at a swept angle, interpolated between columns as the GPU does. */
function uAt(row: number, swept: number): number {
  const x = column(swept), i = Math.floor(x), f = x - i;
  const base = row * DISK_COLUMNS;
  return table[base + i] * (1 - f) + table[base + Math.min(i + 1, DISK_COLUMNS - 1)] * f;
}

describe("illustrative accretion disk light paths", () => {
  it("maps table rows to impact parameters and back, crowding them at the photon sphere", () => {
    for (const s of [0, 0.1, 0.3, 0.31, 0.7, 1]) expect(diskRow(diskImpact(s))).toBeCloseTo(s, 9);
    expect(diskImpact(0.3)).toBeCloseTo(CRITICAL_IMPACT, 12);
    // Rows are finer next to b = 3√3/2 than far from it.
    expect(diskImpact(0.31) - diskImpact(0.3)).toBeLessThan((diskImpact(1) - diskImpact(0.99)) / 100);
  });

  it("follows rays that fall in to the horizon and rays that pass by out to infinity", () => {
    const captured = rowOf(2);
    expect(table[captured * DISK_COLUMNS + DISK_COLUMNS - 1]).toBe(FELL_IN);
    // b = 12: closest approach where 1/b² = u²(1 − u); it escapes after sweeping π plus its bending.
    const row = rowOf(12), b = diskImpact(row / (DISK_ROWS - 1));
    const values = Array.from(table.subarray(row * DISK_COLUMNS, (row + 1) * DISK_COLUMNS));
    const peak = Math.max(...values);
    expect(peak * peak * (1 - peak)).toBeCloseTo(1 / (b * b), 5);
    const escape = values.findIndex((u, j) => j > 0 && u === 0);
    const expected = column(Math.PI + deflection(1e9, Math.asin(b / 1e9)));
    expect(Math.abs(escape - expected)).toBeLessThan(1.5);
  });

  it("puts the camera on each ray's path where u = 1/D", () => {
    for (const observer of [6, 40, 400]) {
      const offsets = buildDiskOffsets(observer);
      for (const b of [0.8, 2.4, 3.2, 5, 9]) {
        const row = rowOf(b);
        if (offsets[row] < 0) continue;
        expect(uAt(row, offsets[row])).toBeCloseTo(1 / observer, 3);
      }
      // A camera at D cannot send rays with b > D/√(1 − 1/D).
      expect(offsets[rowOf(Math.min(20, observer * 0.99))]).toBeGreaterThanOrEqual(-1);
    }
    expect(buildDiskOffsets(6)[rowOf(15)]).toBe(-1);
    // Far away the ray has swept about b/D on the way in.
    expect(buildDiskOffsets(1e5)[rowOf(10)]).toBeCloseTo(diskImpact(rowOf(10) / (DISK_ROWS - 1)) / 1e5, 6);
  });

  it("dims and reddens the receding side and the inner edge, brightens the approaching side", () => {
    expect(diskRedshift(6, 0)).toBeCloseTo(Math.sqrt(0.75), 12);
    expect(diskRedshift(6, 4)).toBeGreaterThan(1);
    expect(diskRedshift(6, -4)).toBeLessThan(diskRedshift(6, 0));
    expect(diskFlux(DISK_INNER)).toBe(0);
    expect(diskFlux(49 / 12)).toBeCloseTo(1, 12);
    expect(diskFlux(4)).toBeLessThan(1);
    expect(diskFlux(10)).toBeLessThan(diskFlux(5));
  });
});
