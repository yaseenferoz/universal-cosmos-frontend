import { describe, expect, it } from "vitest";
import type { StarCatalog } from "../data/stars/starCatalog";
import { apparentMagnitude, LY_PER_PC } from "../engine/stars/stellarPhysics";
import { aimForward, voyageViewProjection } from "./StarVoyageRenderer";
import { ARRIVAL_MAG, findHipparcos, planVoyage, selectVoyageStars, voyageCaption, voyagePosition } from "./starVoyage";

interface TestStar { position: [number, number, number]; absMag: number; bv?: number; hip?: number }

function catalogOf(stars: TestStar[]): StarCatalog {
  const all: TestStar[] = [{ position: [0, 0, 0], absMag: 4.83, bv: 0.65 }, ...stars];
  const count = all.length;
  return {
    count, hygCount: count,
    positions: Float64Array.from(all.flatMap((star) => star.position)),
    absMag: Float32Array.from(all.map((star) => star.absMag)),
    colorIndex: Float32Array.from(all.map((star) => star.bv ?? Number.NaN)),
    hip: Int32Array.from(all.map((star) => star.hip ?? 0)),
    temperatureK: new Float32Array(count).fill(Number.NaN), radiusSolar: new Float32Array(count).fill(Number.NaN),
    names: new Map(), attribution: "", license: "", systems: new Map(), exoplanets: null, proceduralStart: count, procedural: new Map(), gaia: new Map(),
  };
}

describe("a voyage toward a catalogue star", () => {
  const sirius = catalogOf([{ position: [0, 0, 2.64], absMag: 1.45, bv: 0, hip: 32349 }]);

  it("ends where the destination reaches the arrival magnitude", () => {
    const voyage = planVoyage(sirius, findHipparcos(sirius, 32349));
    expect(voyage.direction).toEqual([0, 0, 1]);
    expect(voyage.distancePc).toBeCloseTo(2.64, 6);
    expect(apparentMagnitude(1.45, voyage.distancePc - voyage.travelPc)).toBeCloseTo(ARRIVAL_MAG, 4);
    expect(voyage.sunAbsMag).toBeCloseTo(4.83, 5);
  });

  it("stops at three quarters of the way for stars bright enough to dazzle from afar", () => {
    const giant = catalogOf([{ position: [1, 0, 0], absMag: -5, hip: 7 }]);
    expect(planVoyage(giant, 1).travelPc).toBeCloseTo(0.75, 9);
  });

  it("refuses the Sun as a destination and reports missing Hipparcos numbers", () => {
    expect(() => planVoyage(sirius, 0)).toThrow();
    expect(findHipparcos(sirius, 1)).toBe(-1);
  });

  it("moves linearly with scroll progress and clamps at both ends", () => {
    const voyage = planVoyage(sirius, 1);
    expect(voyagePosition(voyage, 0.5)[2]).toBeCloseTo(voyage.travelPc / 2, 9);
    expect(voyagePosition(voyage, -1)).toEqual([0, 0, 0]);
    expect(voyagePosition(voyage, 2)[2]).toBeCloseTo(voyage.travelPc, 9);
  });
});

describe("stars drawn on the way", () => {
  const catalog = catalogOf([
    { position: [0, 0, 5], absMag: 1, hip: 1 }, // destination
    { position: [0.01, 0, 2.5], absMag: 15, bv: 1.8 }, // faint dwarf passed at 0.01 pc: magnitude 0
    { position: [0, 1, 2.5], absMag: 15 }, // the same dwarf 1 pc off the path: invisible throughout
    { position: [0, 0, -400], absMag: -5, bv: -0.2 }, // luminous and far behind: magnitude 1
    { position: [3, 0, 0], absMag: Number.NaN },
    { position: [0, 0, 1], absMag: 99 }, // superseded
  ]);
  const stars = selectVoyageStars(catalog, planVoyage(catalog, 1));

  it("keeps every star that is naked-eye anywhere along the path, and only those", () => {
    expect(stars.count).toBe(3);
    expect(Array.from(stars.absMag)).toEqual([1, 15, -5]);
    expect(Array.from(stars.positions.slice(3, 6))).toEqual([Math.fround(0.01), 0, 2.5]);
  });

  it("colours stars pale, from their B−V temperature", () => {
    const color = (n: number) => Array.from(stars.colors.slice(n * 3, n * 3 + 3));
    for (const channel of stars.colors) {
      expect(channel).toBeGreaterThanOrEqual(0.4 - 1e-6);
      expect(channel).toBeLessThanOrEqual(1 + 1e-6);
    }
    const [red, , blueOfRed] = color(1), [redOfBlue, , blue] = color(2);
    expect(red).toBeGreaterThan(blueOfRed);
    expect(blue).toBeGreaterThan(redOfBlue);
  });
});

describe("the voyage caption", () => {
  const catalog = catalogOf([{ position: [0, 0, 2.64], absMag: 1.45, hip: 32349 }]);
  const voyage = planVoyage(catalog, 1);

  it("invites scrolling only when the page can scroll", () => {
    expect(voyageCaption(voyage, 0, "Sirius")).toBe("The sky from the Sun toward Sirius, 8.6 light-years away. Scroll to travel there.");
    expect(voyageCaption(voyage, 0, "Sirius", false)).toBe("The sky from the Sun toward Sirius, 8.6 light-years away.");
  });

  it("reports distance travelled, distance left and the Sun's magnitude from there", () => {
    const travelled = voyage.travelPc * 0.5;
    const sun = apparentMagnitude(4.83, travelled).toFixed(1);
    expect(voyageCaption(voyage, 0.5, "Sirius")).toBe(
      `${(travelled * LY_PER_PC).toFixed(1)} light-years out · Sirius ${((2.64 - travelled) * LY_PER_PC).toFixed(1)} ahead · the Sun behind you at magnitude ${sun}`,
    );
    expect(voyageCaption(voyage, 0.02, "Sirius")).toContain("magnitude −");
  });
});

describe("the voyage camera", () => {
  const project = (point: number[]) => {
    const m = voyageViewProjection({ forward: [0, 0, 1], up: [0, 1, 0], verticalFovDeg: 60, width: 1600, height: 900 });
    const out = [0, 1, 2, 3].map((row) => m[row] * point[0] + m[4 + row] * point[1] + m[8 + row] * point[2] + m[12 + row]);
    return { x: out[0] / out[3], y: out[1] / out[3], w: out[3] };
  };

  it("centres the destination and keeps up and right on screen", () => {
    const ahead = project([0, 0, 10]);
    expect(ahead.w).toBeGreaterThan(0);
    expect(Math.abs(ahead.x)).toBeLessThan(1e-6);
    expect(Math.abs(ahead.y)).toBeLessThan(1e-6);
    // Looking along +Z with +Y up, right is −X.
    expect(project([-1, 0, 10]).x).toBeGreaterThan(0);
    expect(project([0, 1, 10]).y).toBeGreaterThan(0);
    expect(project([0, Math.tan(Math.PI / 6) * 10, 10]).y).toBeCloseTo(1, 5);
    expect(project([0, 0, -10]).w).toBeLessThan(0);
  });

  it("aims so the destination lands at the requested screen position", () => {
    const destination = [0.3, -0.6, 0.74];
    for (const [x, y] of [[0.76, 0.35], [0, 0.6], [-0.2, -0.1]]) {
      const forward = aimForward(destination, [0, 1, 0], x, y, 55, 16 / 9);
      const m = voyageViewProjection({ forward, up: [0, 1, 0], verticalFovDeg: 55, width: 1600, height: 900 });
      const out = [0, 1, 3].map((row) => m[row] * destination[0] + m[4 + row] * destination[1] + m[8 + row] * destination[2]);
      expect(out[0] / out[2]).toBeCloseTo(x, 3);
      expect(out[1] / out[2]).toBeCloseTo(y, 3);
    }
  });
});
