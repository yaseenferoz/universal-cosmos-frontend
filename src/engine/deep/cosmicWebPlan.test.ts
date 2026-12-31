import { describe, expect, it } from "vitest";
import {
  countAtMost, cubeInCone, distanceToCube, faintestVisibleMag, orientVector, planDraw, shareGlow, tileSymmetry, webTiles, type WebCube,
} from "./cosmicWebPlan";

const photometry = { magnitudeLimit: 6.5, exposureMag: 4, gain: 5000 };

/** Display flux of a galaxy of absolute magnitude `absMag` at `distancePc`, as the shaders compute it. */
function flux(absMag: number, distancePc: number): number {
  return (photometry.gain * 10 ** (0.4 * (photometry.magnitudeLimit + photometry.exposureMag - absMag))) / distancePc ** 2;
}

function cube(x: number, magnitudes: number[]): WebCube {
  return { x, y: 0, z: 0, half: 50, magnitudes: Float32Array.from(magnitudes) };
}

describe("model tiles", () => {
  it("cover the shell the model fills, and nothing outside it", () => {
    const box = 1024, start = 300, end = 3073, margin = 64;
    const tiles = webTiles(box, start, end, margin);
    expect(tiles.length).toBeGreaterThan(100);
    const half = box / 2 + margin;
    for (const tile of tiles) {
      const near = distanceToCube({ ...tile, half }, 0, 0, 0);
      const far = Math.hypot(Math.abs(tile.x) + half, Math.abs(tile.y) + half, Math.abs(tile.z) + half);
      expect(near).toBeLessThanOrEqual(end);
      expect(far).toBeGreaterThanOrEqual(start);
    }
    // The Sun's own tile is unturned.
    expect(tiles.find((tile) => tile.x === 0 && tile.y === 0 && tile.z === 0)?.symmetry).toBe(0);
  });

  it("are turned by a deterministic, varied cube symmetry", () => {
    const seen = new Set<number>();
    for (let i = -3; i <= 3; i++)
      for (let j = -3; j <= 3; j++)
        for (let k = -3; k <= 3; k++) {
          const s = tileSymmetry(i, j, k);
          expect(s).toBe(tileSymmetry(i, j, k));
          expect(s).toBeGreaterThanOrEqual(0);
          expect(s).toBeLessThan(48);
          seen.add(s);
        }
    expect(seen.size).toBeGreaterThan(40);
  });

  it("applies the 48 symmetries as the shader does: permutations with sign flips", () => {
    expect(orientVector(1, 2, 3, 0)).toEqual([1, 2, 3]);
    // s = 9: axis order xzy (9 / 8 = 1), x flipped (bit 0).
    expect(orientVector(1, 2, 3, 9)).toEqual([-1, 3, 2]);
    // s = 46: zyx (46 / 8 = 5), y and z flipped (bits 1 and 2).
    expect(orientVector(1, 2, 3, 46)).toEqual([3, -2, -1]);
    const images = new Set(Array.from({ length: 48 }, (_, s) => orientVector(1, 2, 3, s).join(",")));
    expect(images.size).toBe(48);
  });
});

describe("cube geometry", () => {
  it("measures the distance to a cube's nearest point", () => {
    const c = cube(0, [-20]);
    expect(distanceToCube(c, 10, -20, 30)).toBe(0);
    expect(distanceToCube(c, 150, 0, 0)).toBe(100);
    expect(distanceToCube(c, 150, 150, 0)).toBeCloseTo(Math.hypot(100, 100), 9);
  });

  it("tests a cube's bounding sphere against the view cone", () => {
    const forward = { x: 1, y: 0, z: 0 }, eye = { x: 0, y: 0, z: 0 }, cone = (40 * Math.PI) / 180;
    expect(cubeInCone(cube(500, [-20]), eye, forward, cone)).toBe(true);
    expect(cubeInCone(cube(-500, [-20]), eye, forward, cone)).toBe(false);
    // Off to the side but large enough to reach into the cone.
    expect(cubeInCone({ x: 0, y: 600, z: 0, half: 300 }, eye, forward, cone)).toBe(true);
    expect(cubeInCone({ x: 0, y: 600, z: 0, half: 100 }, eye, forward, cone)).toBe(false);
    // The camera inside a cube always sees it.
    expect(cubeInCone(cube(10, [-20]), eye, { x: -1, y: 0, z: 0 }, cone)).toBe(true);
  });
});

describe("flux-limited planning", () => {
  it("counts sorted entries and inverts the photometry", () => {
    expect(countAtMost([1, 2, 2, 3], 2)).toBe(3);
    expect(countAtMost([1, 2, 2, 3], 0)).toBe(0);
    expect(countAtMost([], 5)).toBe(0);
    const absMag = faintestVisibleMag(0.01, 2e8, photometry.magnitudeLimit, photometry.exposureMag, photometry.gain);
    expect(flux(absMag, 2e8)).toBeCloseTo(0.01, 9);
  });

  it("draws every galaxy bright enough when the budget allows", () => {
    const magnitudes = Array.from({ length: 100 }, (_, i) => -24 + i * 0.05);
    const near = cube(150, magnitudes), far = cube(1050, magnitudes);
    const plan = planDraw([near, far], 0, 0, 0, 1e6, 0.004, photometry);
    expect(plan.flux).toBe(0.004);
    // A galaxy is drawn exactly when its flux at the cube's nearest point reaches the limit.
    for (const [c, distanceMpc] of [[0, 100], [1, 1000]] as const) {
      const visible = magnitudes.filter((m) => flux(Math.fround(m), distanceMpc * 1e6) >= 0.004).length;
      expect(plan.resolved[c]).toBe(visible);
    }
    expect(plan.resolved[0]).toBeGreaterThan(plan.resolved[1]);
    expect(plan.total).toBe(plan.resolved[0] + plan.resolved[1]);
  });

  it("raises the limit until the plan fits the budget, nearest galaxies first", () => {
    const magnitudes = Array.from({ length: 2000 }, (_, i) => -24 + i * 0.002);
    const cubes = [cube(100, magnitudes), cube(400, magnitudes), cube(1600, magnitudes)];
    const all = planDraw(cubes, 0, 0, 0, 1e9, 1e-6, photometry);
    const plan = planDraw(cubes, 0, 0, 0, 1000, 1e-6, photometry);
    expect(all.total).toBeGreaterThan(1000);
    expect(plan.total).toBeLessThanOrEqual(1000);
    expect(plan.total).toBeGreaterThan(980);
    expect(plan.flux).toBeGreaterThan(1e-6);
    expect(plan.resolved[0]).toBeGreaterThan(plan.resolved[1]);
    expect(plan.resolved[1]).toBeGreaterThanOrEqual(plan.resolved[2]);
  });

  it("dims galaxies by (1 + z)² of their distance from the Sun", () => {
    const magnitudes = Array.from({ length: 500 }, (_, i) => -24 + i * 0.01);
    const cubes = [cube(2000, magnitudes)];
    const plain = planDraw(cubes, 0, 0, 0, 1e9, 0.004, photometry);
    const dimmed = planDraw(cubes, 0, 0, 0, 1e9, 0.004, { ...photometry, stretch: () => 1.6 });
    expect(dimmed.resolved[0]).toBeLessThan(plain.resolved[0]);
    // The same galaxies are drawn as with the luminosity distance used in place of the distance.
    const visible = magnitudes.filter((m) => flux(Math.fround(m), 1950e6 * 1.6) >= 0.004).length;
    expect(dimmed.resolved[0]).toBe(visible);
  });
});

describe("glow sharing", () => {
  it("shares points in proportion to unresolved flux", () => {
    const shares = shareGlow([3, 1, 0], [1000, 1000, 1000], 400);
    expect([...shares]).toEqual([300, 100, 0]);
  });

  it("gives what a full cube cannot take to the others, and never more than asked", () => {
    const shares = shareGlow([10, 1, 1], [5, 1000, 1000], 100);
    expect(shares[0]).toBe(5);
    expect(shares[1] + shares[2]).toBe(95);
    expect(Math.abs(shares[1] - shares[2])).toBeLessThanOrEqual(1);
    expect([...shareGlow([1, 1], [2, 3], 100)]).toEqual([2, 3]);
    expect([...shareGlow([0, 0], [5, 5], 10)]).toEqual([0, 0]);
  });

  it("rounds to exactly the total", () => {
    const shares = shareGlow([1, 1, 1], [100, 100, 100], 10);
    expect(shares.reduce((sum, n) => sum + n, 0)).toBe(10);
  });
});
