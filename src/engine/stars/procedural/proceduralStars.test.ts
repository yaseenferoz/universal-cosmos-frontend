import { describe, expect, it } from "vitest";
import { Vector3 } from "three";
import { ARCHETYPE } from "../../deep/galaxyMaps";
import {
  catalogueGalaxyStarDensity, extinctionBetween, fromGalaxyFrame, milkyWayStarDensity, sampleHeight, slabExtinction, toGalaxyFrame,
  verticalFraction, YOUNG_CHANNEL, OLD_CHANNEL, type Vec3,
} from "./galaxyDensity";
import {
  cellExpectations, cellSizePc, generateCell, LEVEL_COUNT, levelReachPc, parseProceduralStarKey, proceduralStarKey, proceduralStarName,
  type CellAddress,
} from "./proceduralCells";
import { ProceduralStarField } from "./ProceduralStarField";
import { populationPool } from "./stellarPopulation";
import { bulgeScaledIntegral } from "../../deep/galaxyModel";
import { createStarMaterial } from "../StarCloud";

const milkyWay = milkyWayStarDensity();

/** The cells of every level whose brightest stars could be brighter than `mag` seen from g (galaxy frame). */
function cellsAround(g: Vec3, mag: number): CellAddress[] {
  const cells: CellAddress[] = [];
  for (let level = 0; level < LEVEL_COUNT; level++) {
    const size = cellSizePc(level), reach = levelReachPc(level, mag);
    const lo = g.map((c) => Math.floor((c - reach) / size)), hi = g.map((c) => Math.floor((c + reach) / size));
    for (let i = lo[0]; i <= hi[0]; i++) for (let j = lo[1]; j <= hi[1]; j++) for (let k = lo[2]; k <= hi[2]; k++) {
      const dx = Math.max(i * size - g[0], 0, g[0] - (i + 1) * size), dy = Math.max(j * size - g[1], 0, g[1] - (j + 1) * size);
      const dz = Math.max(k * size - g[2], 0, g[2] - (k + 1) * size);
      if (dx * dx + dy * dy + dz * dz <= reach * reach) cells.push({ level, i, j, k });
    }
  }
  return cells;
}

describe("galaxy density models", () => {
  it("moves between heliocentric and galaxy axes, with the Sun 8.15 kpc from the centre and 20.8 pc above the plane", () => {
    const sun = toGalaxyFrame(milkyWay, [0, 0, 0]);
    expect(sun[0]).toBeCloseTo(8150, 3);
    expect(sun[1]).toBeCloseTo(0, 3);
    expect(sun[2]).toBeCloseTo(20.8, 3);
    const p: Vec3 = [123, -4567, 89];
    const back = fromGalaxyFrame(milkyWay, toGalaxyFrame(milkyWay, p));
    back.forEach((v, i) => expect(v).toBeCloseTo(p[i], 4));
  });

  it("is normalised to about 0.1 stars per cubic parsec at the Sun", () => {
    const sample = new Float32Array(4);
    let density = 0;
    // Averaged over the map near the Sun, as the normalisation is.
    for (let i = -4; i <= 4; i++) for (let j = -4; j <= 4; j++) {
      milkyWay.map(8150 + i * 125, j * 125, sample);
      for (const disk of milkyWay.disks)
        density += (disk.surfaceScale * sample[disk.channel] * Math.exp(-20.8 / disk.scaleHeightPc)) / (2 * disk.scaleHeightPc) / 81;
    }
    expect(density).toBeCloseTo(0.1, 2);
    expect([YOUNG_CHANNEL, OLD_CHANNEL]).toContain(milkyWay.disks[0].channel);
  });

  it("splits an exponential layer exactly and draws heights within the cell", () => {
    expect(verticalFraction(-1e6, 1e6, 300)).toBeCloseTo(1, 12);
    expect(verticalFraction(0, 300, 300)).toBeCloseTo(0.5 * (1 - Math.exp(-1)), 12);
    for (const u of [0, 0.2, 0.5, 0.9, 0.999999]) {
      const z = sampleHeight(-50, 400, 100, u);
      expect(z).toBeGreaterThanOrEqual(-50);
      expect(z).toBeLessThanOrEqual(400);
    }
    expect(sampleHeight(-1e5, 1e5, 100, 0.5)).toBeCloseTo(0, 6);
  });

  it("dims light through the dust layer: in the plane by the length, straight through it by its whole column", () => {
    expect(slabExtinction(0, 0, 1000, 1e-3, 100)).toBeCloseTo(1, 6);
    expect(slabExtinction(-1e5, 1e5, 2e5, 1e-3, 100)).toBeCloseTo(2 * 100 * 1e-3, 4);
    expect(slabExtinction(500, 1000, 800, 1e-3, 100)).toBeLessThan(0.01);
    // The Sun → the Galactic centre: several magnitudes.
    expect(extinctionBetween(milkyWay, [0, 0, 0], milkyWay.centre)).toBeGreaterThan(5);
  });

  it("gives another galaxy as many stars as its light calls for", () => {
    const model = catalogueGalaxyStarDensity({
      index: 7, name: "test spiral", centre: [1e6, 0, 0], normal: [0, 1, 0], axis: [1, 0, 0], radiusPc: 20_000, absMagV: -21,
      tType: 4, flattening: 0.1, cell: ARCHETYPE.Sb,
    });
    expect(model.disks.length).toBe(3);
    expect(model.spheroid).not.toBeNull();
    // The frame is orthonormal.
    const y = new Vector3(...model.yAxis);
    expect(y.length()).toBeCloseTo(1, 6);
    expect(y.dot(new Vector3(...model.xAxis))).toBeCloseTo(0, 6);
    // Its stars' total light is the galaxy's: Σ (stars in each component) × (mean light per star).
    const sample = new Float32Array(4);
    const R = model.radiusPc, n = 96, step = (2 * R) / n;
    let light = 0;
    for (const disk of model.disks) {
      let area = 0;
      for (let i = 0; i < n; i++) for (let j = 0; j < n; j++)
        if (model.map(-R + (i + 0.5) * step, -R + (j + 0.5) * step, sample)) area += sample[disk.channel] * step * step;
      light += disk.surfaceScale * area * populationPool(disk.population).meanVLuminosity;
    }
    const s = model.spheroid!, m = s.matrix;
    const det = m[0] * (m[4] * m[8] - m[5] * m[7]) - m[1] * (m[3] * m[8] - m[5] * m[6]) + m[2] * (m[3] * m[7] - m[4] * m[6]);
    light += ((s.k * bulgeScaledIntegral(s.truncation)) / Math.abs(det)) * populationPool(s.population).meanVLuminosity;
    expect(light / 10 ** (-0.4 * (-21 - 4.83))).toBeCloseTo(1, 3);
    const elliptical = catalogueGalaxyStarDensity({
      index: 8, name: "test elliptical", centre: [0, 1e6, 0], normal: [0, 0, 1], axis: [1, 0, 0], radiusPc: 10_000, absMagV: -20,
      tType: -5, flattening: 0.7, cell: ARCHETYPE.Spheroid,
    });
    expect(elliptical.disks.length).toBe(0);
    expect(elliptical.spheroid).not.toBeNull();
  });
});

describe("procedural cells", () => {
  it("makes the same stars every time from a cell's address, with keys that read back", () => {
    const cell = { level: 9, i: 900, j: 30, k: 0 };
    const a = generateCell(milkyWay, cell), b = generateCell(milkyWay, cell);
    expect(a).toEqual(b);
    const key = proceduralStarKey(milkyWay.key, cell, 41);
    expect(key).toBe("milky-way/9/900/30/0/41");
    expect(parseProceduralStarKey(key)).toEqual({ modelKey: "milky-way", cell, index: 41 });
    expect(parseProceduralStarKey("milky-way/99/0/0/0/1")).toBeNull();
    expect(proceduralStarName(milkyWay, cell, 41)).toMatch(/^UC J-[0-9A-Z]{6}-42$/);
  });

  it("follows the disk: more stars in the plane than above it, none outside the galaxy", () => {
    const inPlane = cellExpectations(milkyWay, { level: 4, i: 25, j: 0, k: 0 }).reduce((s, p) => s + p.expected, 0);
    const above = cellExpectations(milkyWay, { level: 4, i: 25, j: 0, k: 10 }).reduce((s, p) => s + p.expected, 0);
    expect(inPlane).toBeGreaterThan(above * 20);
    expect(cellExpectations(milkyWay, { level: 4, i: 400, j: 0, k: 0 })).toEqual([]);
  });

  it("leaves out the stars the real catalogue lists near the Sun", () => {
    const sun = milkyWay.catalogue!.sun;
    let checked = 0;
    for (const cell of cellsAround(sun, 7.5).filter((c) => c.level >= 6 && c.level <= 10).slice(0, 400))
      for (const star of generateCell(milkyWay, cell)) {
        const distance = Math.hypot(...star.position);
        expect(distance).toBeGreaterThanOrEqual(20);
        const g = toGalaxyFrame(milkyWay, star.position);
        const apparent = star.absMagV + 5 * Math.log10(distance / 10) + slabExtinction(sun[2], g[2], distance, 1e-3, 100);
        expect(apparent).toBeGreaterThanOrEqual(8);
        checked++;
      }
    expect(checked).toBeGreaterThan(100);
  });

  it("fills the sky about as densely as the real one, seen from 1 kpc from the Sun", () => {
    // About 9,000 stars are brighter than magnitude 6.5 over the whole sky.
    const camera: Vec3 = [7150, 300, 20];
    const eye = fromGalaxyFrame(milkyWay, camera);
    let visible = 0;
    for (const cell of cellsAround(camera, 6.5))
      for (const star of generateCell(milkyWay, cell)) {
        const g = toGalaxyFrame(milkyWay, star.position);
        const distance = Math.hypot(star.position[0] - eye[0], star.position[1] - eye[1], star.position[2] - eye[2]);
        if (star.absMagV + 5 * Math.log10(distance / 10) + slabExtinction(camera[2], g[2], distance, 1e-3, 100) < 6.5) visible++;
      }
    expect(visible).toBeGreaterThan(4000);
    expect(visible).toBeLessThan(18000);
  }, 30_000);
});

describe("procedural star field", () => {
  it("streams stars in around the camera within its capacity, and lets go of them", () => {
    const field = new ProceduralStarField("low", false, createStarMaterial());
    field.setModel(milkyWay);
    const camera = new Vector3(...fromGalaxyFrame(milkyWay, [7150, 300, 20]));
    for (let frame = 0; frame < 200 && field.stats.stars < 1000; frame++) field.update(camera, new Vector3(), 6.5, 50);
    for (let frame = 0; frame < 60; frame++) field.update(camera, new Vector3(), 6.5, 50);
    const { stars, completeToMag } = field.stats;
    expect(stars).toBeGreaterThan(10_000);
    expect(stars).toBeLessThanOrEqual(65_536);
    expect(completeToMag).toBeGreaterThan(4);
    expect(field.points.visible).toBe(true);
    // A star can be told apart and hidden.
    const description = field.describe(0) ?? field.describe(64);
    if (description) {
      expect(parseProceduralStarKey(description.key)?.modelKey).toBe("milky-way");
      field.hide(description.key);
      field.unhide(description.key);
    }
    field.setModel(null);
    expect(field.stats.stars).toBe(0);
    field.dispose();
  }, 60_000);
});
