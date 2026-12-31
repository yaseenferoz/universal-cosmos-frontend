import { describe, expect, it } from "vitest";
import { bulgeRadiusTable, galaxyStarBuffers, sampleGalaxyStars, type GalaxyStarModel } from "./galaxyStarSample";

/** A face-on map with stars only in a ring between radii 0.4 and 0.6, dusty on its inner half. */
const ringMap = (x: number, z: number, out: Float32Array): boolean => {
  const r = Math.hypot(x, z);
  if (r >= 1) return false;
  const inRing = r > 0.4 && r < 0.6 ? 1 : 0;
  out[0] = inRing * 0.5;
  out[1] = inRing;
  out[2] = r < 0.5 ? inRing : 0;
  out[3] = 0;
  return true;
};

const disk: GalaxyStarModel = {
  map: ringMap, bulgeFraction: 0.2, bulgeInverse: [0.05, 0, 0, 0, 0.03, 0, 0, 0, 0.05], bulgeTruncation: 7,
  heights: [0.02, 0.06, 0.008, 0.007], thickFraction: 0.25,
};

describe("illustrative resolved stars of a galaxy", () => {
  it("follows the face-on map: disk stars only where the map has stars, the rest in the bulge", () => {
    const out = galaxyStarBuffers(20_000);
    expect(sampleGalaxyStars(disk, 3, out, 0, 20_000)).toBe(20_000);
    let ring = 0, bulge = 0;
    for (let i = 0; i < 20_000; i++) {
      const r = Math.hypot(out.positions[i * 3], out.positions[i * 3 + 2]);
      if (r > 0.4 && r < 0.6) ring++;
      else if (r < 0.36) bulge++;
      else throw new Error(`star outside the map's stars at r = ${r}`);
    }
    expect(bulge / 20_000).toBeGreaterThan(0.17);
    expect(bulge / 20_000).toBeLessThan(0.23);
    expect(ring).toBe(20_000 - bulge);
  });

  it("keeps the disk thin and dims stars behind the dust lane", () => {
    const out = galaxyStarBuffers(20_000);
    sampleGalaxyStars({ ...disk, bulgeFraction: 0 }, 5, out, 0, 20_000);
    let absHeight = 0, inner = 0, outer = 0, innerCount = 0, outerCount = 0;
    for (let i = 0; i < 20_000; i++) {
      absHeight += Math.abs(out.positions[i * 3 + 1]);
      const r = Math.hypot(out.positions[i * 3], out.positions[i * 3 + 2]);
      if (out.glow[i] > 0) continue;
      if (r < 0.5) { inner += out.absMag[i]; innerCount++; } else { outer += out.absMag[i]; outerCount++; }
    }
    // Mean |height| of a two-sided exponential is its scale: between the young and thick disks here.
    expect(absHeight / 20_000).toBeGreaterThan(0.008);
    expect(absHeight / 20_000).toBeLessThan(0.06);
    expect(inner / innerCount).toBeGreaterThan(outer / outerCount + 0.3);
  });

  it("draws bright, blue young stars and fainter, redder giants", () => {
    const out = galaxyStarBuffers(10_000);
    sampleGalaxyStars({ ...disk, bulgeFraction: 0 }, 9, out, 0, 10_000);
    let blue = 0, red = 0;
    for (let i = 0; i < 10_000; i++) {
      expect(out.absMag[i]).toBeGreaterThan(-10.1);
      expect(out.absMag[i]).toBeLessThan(0.5 + 1.086 * 1.2 + 1e-6);
      if (out.colors[i * 3 + 2] > out.colors[i * 3]) blue++; else red++;
    }
    expect(blue).toBeGreaterThan(1000);
    expect(red).toBeGreaterThan(1000);
  });

  it("puts every star of an elliptical in its spheroid, and repeats exactly for a seed", () => {
    const elliptical: GalaxyStarModel = { ...disk, map: null, bulgeFraction: 1, bulgeInverse: [0.06, 0, 0, 0, 0.04, 0, 0, 0, 0.06], bulgeTruncation: 1 / 0.06 };
    const a = galaxyStarBuffers(2000), b = galaxyStarBuffers(2000);
    sampleGalaxyStars(elliptical, 4, a, 0, 2000);
    sampleGalaxyStars(elliptical, 4, b, 0, 2000);
    expect(Array.from(a.positions)).toEqual(Array.from(b.positions));
    for (let i = 0; i < 2000; i++) {
      const [x, y, z] = [a.positions[i * 3] / 0.06, a.positions[i * 3 + 1] / 0.04, a.positions[i * 3 + 2] / 0.06];
      expect(Math.hypot(x, y, z)).toBeLessThanOrEqual(1 / 0.06 + 1e-3);
    }
  });

  it("tabulates the bulge's enclosed light from the centre to its edge", () => {
    const table = bulgeRadiusTable(7);
    expect(table[0]).toBe(0);
    expect(table.at(-1)).toBeCloseTo(1, 12);
    for (let i = 1; i < table.length; i++) expect(table[i]).toBeGreaterThanOrEqual(table[i - 1]);
  });
});
