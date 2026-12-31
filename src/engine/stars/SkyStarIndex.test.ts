import { describe, expect, it } from "vitest";
import { Vector3 } from "three";
import type { StarCatalog } from "../../data/stars/starCatalog";
import { SkyStarIndex } from "./SkyStarIndex";

/** Stars as (x, y, z pc, absolute magnitude); index 0 is the Sun. */
function catalog(stars: [number, number, number, number][]): StarCatalog {
  const all: [number, number, number, number][] = [[0, 0, 0, 4.83], ...stars];
  return {
    count: all.length,
    positions: Float64Array.from(all.flatMap(([x, y, z]) => [x, y, z])),
    absMag: Float32Array.from(all.map(([, , , m]) => m)),
    colorIndex: new Float32Array(all.length), hip: new Int32Array(all.length),
    temperatureK: new Float32Array(all.length).fill(Number.NaN), radiusSolar: new Float32Array(all.length).fill(Number.NaN),
    names: new Map(), attribution: "", license: "", hygCount: all.length, systems: new Map(), exoplanets: null, proceduralStart: all.length, procedural: new Map(), gaia: new Map(),
  };
}

const degrees = (value: number) => (value * Math.PI) / 180;

describe("picking catalogue stars in the Solar System sky", () => {
  it("keeps naked-eye stars by their apparent magnitude from the Sun, never the Sun itself", () => {
    // M = 1.4 at 2.6 pc is m ≈ −0.7 (Sirius-like); M = 10 at 100 pc is m = 15.
    const index = new SkyStarIndex(catalog([[2.6, 0, 0, 1.4], [0, 100, 0, 10], [0, 0, -10, 6.4]]));
    expect([...index.indices]).toEqual([1, 3]);
    expect(index.magnitudes[0]).toBeCloseTo(1.4 + 5 * Math.log10(2.6) - 5, 4);
    expect(index.magnitudes[1]).toBeCloseTo(6.4, 4);
  });

  it("picks the star under the pointer within the tolerance, and nothing outside it", () => {
    const index = new SkyStarIndex(catalog([[10, 0, 0, 2], [0, 10, 0, 2]]));
    const nearX = new Vector3(1, Math.tan(degrees(0.3)), 0).normalize();
    expect(index.pick(nearX, degrees(0.5))).toBe(1);
    expect(index.pick(nearX, degrees(0.2))).toBeNull();
    expect(index.pick(new Vector3(0, 1, 0), degrees(0.5))).toBe(2);
    expect(index.pick(new Vector3(0, 0, 1), degrees(5))).toBeNull();
  });

  it("prefers the brighter of two close stars, but not over one much closer to the pointer", () => {
    // Star 1 is bright (m ≈ −1), star 2 faint (m ≈ 5.5), 0.4° apart.
    const offset = new Vector3(1, Math.tan(degrees(0.4)), 0).normalize().multiplyScalar(10);
    const index = new SkyStarIndex(catalog([[10, 0, 0, -1], [offset.x, offset.y, offset.z, 5.5]]));
    const between = new Vector3(1, Math.tan(degrees(0.25)), 0).normalize();
    expect(index.pick(between, degrees(0.6))).toBe(1);
    const onFaint = new Vector3(1, Math.tan(degrees(0.4)), 0).normalize();
    expect(index.pick(onFaint, degrees(0.6))).toBe(2);
  });

  it("reports a star's direction and distance from the Sun", () => {
    const index = new SkyStarIndex(catalog([[3, 4, 0, 0]]));
    const [x, y, z] = index.directionOf(1).toArray();
    expect([x, y, z].map((value) => Math.round(value * 1e9) / 1e9)).toEqual([0.6, 0.8, 0]);
    expect(index.distancePc(1)).toBe(5);
  });
});
