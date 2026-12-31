import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { parseStarCatalog, type StarCatalog, type StarNames } from "./starCatalog";
import {
  MOTION_RADIAL_MEASURED, MOTION_WITH_PRIMARY, parseStarMotion, StarEpoch, starSpeedKms, yearsFromJ2000,
} from "./starMotion";
import { patternSegments, STAR_PATTERNS } from "./starPatterns";

const arrayBuffer = (bytes: Buffer) => bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer;
const meta = JSON.parse(readFileSync(new URL("../../../public/stars/hyg-v41-names.json", import.meta.url), "utf8")) as {
  names: Record<string, StarNames>;
};
const catalog = parseStarCatalog(arrayBuffer(readFileSync(new URL("../../../public/stars/hyg-v41.bin", import.meta.url))), meta.names);
const motion = parseStarMotion(arrayBuffer(readFileSync(new URL("../../../public/stars/hyg-v41-motion.bin", import.meta.url))));
const named = (proper: string) => [...catalog.names].find(([, names]) => names.proper === proper)![0];

/** Angle (degrees) between two positions of a star as seen from the Sun. */
function angleDeg(a: ArrayLike<number>, b: ArrayLike<number>): number {
  const dot = a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  return (Math.acos(Math.min(1, dot / (Math.hypot(a[0], a[1], a[2]) * Math.hypot(b[0], b[1], b[2])))) * 180) / Math.PI;
}

/** How far (degrees) the direction from star a to star b turns on the sky between two epochs. */
function turnDeg(before: Float64Array, after: Float64Array, a: number, b: number): number {
  const step = (positions: Float64Array) => {
    const unit = (i: number) => {
      const p = positions.slice(i * 3, i * 3 + 3);
      const length = Math.hypot(p[0], p[1], p[2]);
      return [p[0] / length, p[1] / length, p[2] / length];
    };
    const from = unit(a), to = unit(b);
    const d = [to[0] - from[0], to[1] - from[1], to[2] - from[2]];
    const length = Math.hypot(d[0], d[1], d[2]);
    return d.map((value) => value / length);
  };
  const u = step(before), v = step(after);
  return (Math.acos(Math.min(1, u[0] * v[0] + u[1] * v[1] + u[2] * v[2])) * 180) / Math.PI;
}

function fresh(): StarCatalog {
  return { ...catalog, positions: catalog.positions.slice() };
}

describe("star motions", () => {
  it("cover every HYG star in catalogue order, the Sun at rest", () => {
    expect(motion.count).toBe(catalog.hygCount);
    expect(starSpeedKms(motion, 0)).toBe(0);
    // About one star in five has a measured radial velocity.
    let radial = 0;
    for (const flag of motion.flags) if (flag & MOTION_RADIAL_MEASURED) radial++;
    expect(radial / motion.count).toBeGreaterThan(0.15);
    expect(radial / motion.count).toBeLessThan(0.25);
  });

  it("give Barnard's Star its Gaia DR3 motion, not HYG's capped one", () => {
    const barnard = named("Barnard's Star");
    // Gaia DR3: 10.39″/yr across the sky and −110.5 km/s along the line of sight: 142 km/s in all.
    expect(starSpeedKms(motion, barnard)).toBeCloseTo(142.4, 0);
    const start = catalog.positions.slice(barnard * 3, barnard * 3 + 3);
    const moved = fresh();
    new StarEpoch(moved, motion).apply(1000);
    const later = moved.positions.slice(barnard * 3, barnard * 3 + 3);
    // In 1,000 years it crosses 0.092 pc of sky (89.9 km/s) while coming 0.113 pc closer, from
    // 1.824 pc: atan(0.0919 / 1.711) = 3.07°, rather more than 1,000 × 10.39″ = 2.89°.
    expect(angleDeg(start, later)).toBeCloseTo(3.07, 1);
  });

  it("keep companions with their primary star", () => {
    const a = named("Rigil Kentaurus"), b = named("Toliman");
    expect(motion.flags[b] & MOTION_WITH_PRIMARY).toBeTruthy();
    expect(Array.from(motion.velocities.slice(b * 3, b * 3 + 3))).toEqual(Array.from(motion.velocities.slice(a * 3, a * 3 + 3)));
  });

  it("move positions in straight lines from J2000 and back", () => {
    const moved = fresh();
    const epoch = new StarEpoch(moved, motion);
    const vega = named("Vega");
    epoch.apply(-50_000);
    expect(epoch.years).toBe(-50_000);
    for (let axis = 0; axis < 3; axis++)
      expect(moved.positions[vega * 3 + axis]).toBeCloseTo(catalog.positions[vega * 3 + axis] - 50_000 * motion.velocities[vega * 3 + axis], 9);
    expect(moved.positions[0]).toBe(0);
    epoch.apply(0);
    expect(Array.from(moved.positions)).toEqual(Array.from(catalog.positions));
    expect(yearsFromJ2000(2451545 + 365.25 * 26)).toBeCloseTo(26, 12);
  });

  it("refuse motions for a different catalogue", () => {
    expect(() => new StarEpoch({ ...fresh(), hygCount: catalog.hygCount - 1 }, motion)).toThrow(/catalogue has/);
  });

  it("change the Big Dipper's shape over 100,000 years", () => {
    // Its middle five stars travel together (the Ursa Major moving group); Dubhe and Alkaid do
    // not, so the pointer and the end of the handle swing round while the bowl's side holds.
    const moved = fresh();
    new StarEpoch(moved, motion).apply(100_000);
    const turn = (a: string, b: string) => turnDeg(catalog.positions, moved.positions, named(a), named(b));
    expect(turn("Merak", "Dubhe")).toBeGreaterThan(50);
    expect(turn("Mizar", "Alkaid")).toBeGreaterThan(50);
    expect(turn("Merak", "Phecda")).toBeLessThan(5);
  });
});

describe("star patterns", () => {
  it("name only stars that are in the catalogue", () => {
    const lines = STAR_PATTERNS.reduce((sum, pattern) => sum + pattern.lines.length, 0);
    expect(patternSegments(catalog)).toHaveLength(lines * 2);
  });
});
