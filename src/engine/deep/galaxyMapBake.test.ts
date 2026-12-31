import { describe, expect, it } from "vitest";
import { ATLAS_COLUMNS, ATLAS_ROWS, bakeAtlas, bakeMilkyWay, fbm } from "./galaxyMapBake";

/** Channel value (0–255) at a pixel; rows count from the bottom. */
const at = (data: Uint8Array, width: number, x: number, y: number, channel: number) => data[(y * width + x) * 4 + channel];
const [YOUNG, OLD, DUST] = [0, 1, 2];

describe("face-on galaxy maps baked on the CPU", () => {
  it("keeps the value noise in range and deterministic", () => {
    for (let i = 0; i < 200; i++) {
      const value = fbm(i * 0.37 - 20, i * 1.13 + 5);
      expect(value).toBeGreaterThanOrEqual(0);
      expect(value).toBeLessThan(1);
    }
    expect(fbm(3.2, -7.5)).toBe(fbm(3.2, -7.5));
  });

  it("bakes the archetype atlas: bright old-star cores, dark cell corners, no young stars in S0", () => {
    const cell = 32;
    const width = cell * ATLAS_COLUMNS;
    const atlas = bakeAtlas(cell);
    expect(atlas.length).toBe(width * cell * ATLAS_ROWS * 4);
    expect(bakeAtlas(cell)).toEqual(atlas);
    for (let index = 0; index < ATLAS_COLUMNS * ATLAS_ROWS; index++) {
      const x0 = (index % ATLAS_COLUMNS) * cell, y0 = Math.floor(index / ATLAS_COLUMNS) * cell;
      expect(at(atlas, width, x0 + cell / 2, y0 + cell / 2, OLD)).toBeGreaterThan(100);
      expect(at(atlas, width, x0, y0, OLD)).toBe(0);
    }
    // Cell 7 (S0): a smooth disk, no arms of young stars; cell 2 (Sc) has them.
    const youngIn = (index: number) => {
      let sum = 0;
      const x0 = (index % ATLAS_COLUMNS) * cell, y0 = Math.floor(index / ATLAS_COLUMNS) * cell;
      for (let y = y0; y < y0 + cell; y++) for (let x = x0; x < x0 + cell; x++) sum += at(atlas, width, x, y, YOUNG);
      return sum;
    };
    expect(youngIn(7)).toBe(0);
    expect(youngIn(2)).toBeGreaterThan(1000);
  });

  it("bakes the Milky Way: a bright bar and bulge, arms and dust in the disk, nothing beyond it", () => {
    const size = 64;
    const map = bakeMilkyWay(size);
    expect(map.length).toBe(size * size * 4);
    const centre = size / 2;
    expect(at(map, size, centre, centre, OLD)).toBeGreaterThan(200);
    expect(at(map, size, 0, 0, OLD)).toBe(0);
    let young = 0, dust = 0;
    for (let i = 0; i < size * size; i++) {
      young += map[i * 4 + YOUNG];
      dust += map[i * 4 + DUST];
    }
    expect(young).toBeGreaterThan(5000);
    expect(dust).toBeGreaterThan(5000);
  });
});
