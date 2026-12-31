import { Data3DTexture, DataTexture, Mesh, Vector3, type ShaderMaterial } from "three";
import { describe, expect, it } from "vitest";
import { DEEP_SKY_GAIN_MAG, insideGalaxyExposureMag } from "./deepPhotometry";
import {
  DeepVolumes, initialVolumeBudget, MIN_VOLUME_SCALE, nextVolumeBudget, screenCoverage, volumeScale, volumeStepFactor,
} from "./DeepVolumes";

const FULL_HD = 1920 * 1080;

describe("galaxy volume cost budget", () => {
  it("measures how much of the screen a volume covers", () => {
    expect(screenCoverage(5, 10, 1000, FULL_HD)).toBe(1); // camera inside
    // Radius 1 at distance 100 with a 1000 px focal length: ~10 px radius, ~314 px² of the screen.
    expect(screenCoverage(100, 1, 1000, FULL_HD)).toBeCloseTo((Math.PI * 1000.05 ** 2 * 1e-4) / FULL_HD, 6);
    expect(screenCoverage(1.0001, 1, 1000, FULL_HD)).toBe(1); // fills the view just outside
  });

  it("lowers the volume resolution to keep ray steps within budget", () => {
    // Inside a disk (2 × 36 steps over the whole screen) the full-resolution cost is ~150 M steps.
    // Resolution and (below the minimum size) step count together keep it within budget.
    const steps = 72;
    const scale = volumeScale(5e6, FULL_HD, steps);
    expect(scale).toBe(MIN_VOLUME_SCALE);
    expect(scale * scale * FULL_HD * steps * volumeStepFactor(5e6, FULL_HD, steps)).toBeLessThanOrEqual(5e6 * (1 + 1e-9));
    // A galaxy filling half the screen from outside: resolution alone, rounded down to twentieths
    // so small camera moves do not reallocate the target.
    const outside = volumeScale(5e6, FULL_HD, 36 * 0.5);
    expect(outside).toBeCloseTo(0.35, 9);
    expect(outside * outside * FULL_HD * 18).toBeLessThanOrEqual(5e6);
    expect(volumeStepFactor(5e6, FULL_HD, 18)).toBe(1);
    // A galaxy small on screen is drawn at full resolution.
    expect(volumeScale(5e6, FULL_HD, 36 * 0.05)).toBe(1);
    // Never below the minimum size; past it, fewer steps (at most halved) make up the difference.
    expect(volumeScale(1e5, FULL_HD, 144)).toBe(MIN_VOLUME_SCALE);
    expect(volumeStepFactor(1e5, FULL_HD, 144)).toBe(0.5);
  });

  it("backs off when frames drop and does not see-saw back to a budget that failed", () => {
    let budget = initialVolumeBudget();
    budget = nextVolumeBudget(budget, 30, true, 1000);
    expect(budget.factor).toBeCloseTo(0.6);
    // Fast frames raise it only after three readings, and only while it limits the resolution.
    budget = nextVolumeBudget(budget, 60, false, 1300);
    budget = nextVolumeBudget(budget, 60, false, 1600);
    budget = nextVolumeBudget(budget, 60, false, 1900);
    expect(budget.factor).toBeCloseTo(0.6);
    for (const now of [2200, 2500, 2800]) budget = nextVolumeBudget(budget, 60, true, now);
    expect(budget.factor).toBeCloseTo(0.84);
    // Within ten seconds it stays under the factor that dropped frames (1 × 0.85).
    for (const now of [3100, 3400, 3700]) budget = nextVolumeBudget(budget, 60, true, now);
    expect(budget.factor).toBeCloseTo(0.85);
    // Later it may try again.
    for (const now of [12_000, 12_300, 12_600]) budget = nextVolumeBudget(budget, 60, true, now);
    expect(budget.factor).toBeCloseTo(1.19);
    // Never below a quarter of the quality's budget.
    for (let i = 0; i < 10; i++) budget = nextVolumeBudget(budget, 10, true, 20_000 + i);
    expect(budget.factor).toBe(0.25);
  });
});

describe("auto-exposure inside a galaxy", () => {
  it("stops down from 1.6 radii to the full long-exposure gain in the bulge", () => {
    expect(insideGalaxyExposureMag(2.4)).toBe(0); // the arrival view is unchanged
    expect(insideGalaxyExposureMag(1.6)).toBe(0);
    expect(insideGalaxyExposureMag(0.5)).toBeCloseTo(-3, 6);
    expect(insideGalaxyExposureMag(0.02)).toBeCloseTo(-DEEP_SKY_GAIN_MAG, 6);
    expect(insideGalaxyExposureMag(0.001)).toBeCloseTo(-DEEP_SKY_GAIN_MAG, 6);
    expect(insideGalaxyExposureMag(Number.NaN)).toBe(0);
    let previous = 0;
    for (let x = 1.6; x > 0.01; x *= 0.9) {
      const mag = insideGalaxyExposureMag(x);
      expect(mag).toBeLessThanOrEqual(previous);
      previous = mag;
    }
  });
});

describe("volume pool warm-up", () => {
  it("holds one hidden galaxy and one hidden nebula volume from the start, for the shader warm-up", () => {
    const map = new DataTexture(new Uint8Array(4), 1, 1);
    const volumes = new DeepVolumes(map, map, [1, 1], new Data3DTexture(new Uint8Array(1), 1, 1, 1));
    const shaders = new Set<string>();
    let hidden = 0;
    volumes.group.traverse((object) => {
      if (!(object instanceof Mesh) || object.geometry.type !== "BoxGeometry") return;
      shaders.add((object.material as ShaderMaterial).fragmentShader);
      if (!object.visible) hidden++;
    });
    expect(shaders.size).toBe(2); // galaxy and nebula ray marchers, both in the scene graph
    expect(hidden).toBe(2);
    // Hidden volumes take no part in drawing or the far plane.
    expect(volumes.reach(new Vector3())).toBe(0);
  });
});
