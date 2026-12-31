import { describe, expect, it } from "vitest";
import {
  generateCell,
  opticalDepthBelow,
  orbitalAngularVelocity,
  particlesPerArea,
  RING_REGION_ORDER,
  RING_REGIONS,
  sampleRadius,
  sizeBands,
  toomreWavelength,
  WAKE_PEAK,
  wakeDensity,
  type CellRequest,
} from "./ringScience";

/** τ from the size distribution: Σ over particles of their cross-section, per unit area. */
function opticalDepthFromParticles(id: keyof typeof RING_REGIONS): number {
  const region = RING_REGIONS[id];
  const steps = 4000;
  const ratio = Math.pow(region.maxRadiusM / region.minRadiusM, 1 / steps);
  let tau = 0;
  for (let k = 0, a = region.minRadiusM; k < steps; k++, a *= ratio) {
    const b = a * ratio, mid = Math.sqrt(a * b);
    tau += particlesPerArea(region, a, b) * Math.PI * mid * mid;
  }
  return tau;
}

describe("Saturn ring particle statistics", () => {
  it("normalises each size distribution to the region's measured optical depth", () => {
    for (const id of RING_REGION_ORDER)
      expect(opticalDepthFromParticles(id)).toBeCloseTo(RING_REGIONS[id].opticalDepth, 2);
  });

  it("puts most of the cross-section in the large particles for q < 3", () => {
    const a = RING_REGIONS.a;
    expect(opticalDepthBelow(a, a.minRadiusM)).toBe(0);
    expect(opticalDepthBelow(a, a.maxRadiusM)).toBe(1);
    // q = 2.75: particles under 1 m hold well under half the optical depth.
    expect(opticalDepthBelow(a, 1)).toBeLessThan(0.4);
    // The C ring's steeper q = 3.1 shifts it towards small particles.
    expect(opticalDepthBelow(RING_REGIONS.c, 1)).toBeGreaterThan(opticalDepthBelow(a, 1));
  });

  it("samples radii inside the band, following the power law", () => {
    const counts = [0, 0];
    for (let k = 0; k < 20_000; k++) {
      const r = sampleRadius(2.75, 1, 4, (k + 0.5) / 20_000);
      expect(r).toBeGreaterThanOrEqual(1);
      expect(r).toBeLessThanOrEqual(4);
      counts[r < 2 ? 0 : 1]++;
    }
    // ∫₁² r^-2.75 dr / ∫₂⁴ r^-2.75 dr = 2^1.75.
    expect(counts[0] / counts[1]).toBeCloseTo(2 ** 1.75, 1);
  });

  it("covers the drawn size range with contiguous bands", () => {
    for (const id of RING_REGION_ORDER) {
      const region = RING_REGIONS[id];
      const bands = sizeBands(region, 0.05);
      expect(bands[0].minRadiusM).toBeCloseTo(Math.max(region.minRadiusM, 0.05));
      expect(bands[bands.length - 1].maxRadiusM).toBe(region.maxRadiusM);
      bands.forEach((band, index) => {
        expect(band.index).toBe(index);
        expect(band.maxRadiusM / band.minRadiusM).toBeLessThan(2.6);
        if (index > 0) expect(band.minRadiusM).toBe(bands[index - 1].maxRadiusM);
      });
    }
  });
});

describe("Saturn ring dynamics", () => {
  it("matches the periods of the moons embedded in the A ring", () => {
    const hours = (km: number) => (2 * Math.PI) / orbitalAngularVelocity(km) / 3600;
    // Pan (Encke Gap, a = 133,584 km): 0.5750 d. Daphnis (Keeler Gap, 136,505 km): 0.5941 d.
    expect(hours(133_584)).toBeCloseTo(0.575 * 24, 1);
    expect(hours(136_505)).toBeCloseTo(0.5941 * 24, 1);
    // The A-ring visit point: about 13 h and 17 km/s.
    const omega = orbitalAngularVelocity(RING_REGIONS.a.visitKm);
    expect(hours(RING_REGIONS.a.visitKm)).toBeCloseTo(13.0, 1);
    expect(omega * RING_REGIONS.a.visitKm).toBeCloseTo(17.2, 1);
  });

  it("sets self-gravity wakes about 60 m apart in the A ring", () => {
    const omega = orbitalAngularVelocity(RING_REGIONS.a.visitKm);
    const lambda = toomreWavelength(400, omega);
    expect(lambda).toBeGreaterThan(50);
    expect(lambda).toBeLessThan(70);
  });

  it("keeps the wake density at a mean of 1, below its rejection bound", () => {
    const lambda = 60;
    let sum = 0, max = 0, n = 0;
    for (let x = 0; x < lambda * 20; x += 0.7)
      for (let p = 0; p < lambda * 20; p += 0.9) {
        const d = wakeDensity(x, p, lambda);
        sum += d;
        max = Math.max(max, d);
        n++;
      }
    expect(sum / n).toBeCloseTo(1, 1);
    expect(max).toBeLessThanOrEqual(WAKE_PEAK + 1e-9);
  });
});

describe("Ring cell generation", () => {
  const region = RING_REGIONS.a;
  const band = sizeBands(region, 0.2)[2];
  const request: CellRequest = { region, band, i: 3, j: -7, sizeM: 40, zSign: 1, wakeWavelength: 60, maxCount: 10_000 };

  it("is repeatable: the same cell always holds the same particles", () => {
    const first = generateCell(request).map((p) => ({ ...p }));
    const again = generateCell(request);
    expect(again).toEqual(first);
    expect(generateCell({ ...request, i: 4 })).not.toEqual(first);
  });

  it("places particles inside the cell, in a thin layer, at the expected number density", () => {
    let total = 0;
    for (let i = 0; i < 6; i++)
      for (let j = 0; j < 6; j++) {
        const particles = generateCell({ ...request, i, j });
        total += particles.length;
        for (const p of particles) {
          expect(p.x).toBeGreaterThanOrEqual(i * 40);
          expect(p.x).toBeLessThan((i + 1) * 40);
          expect(p.z).toBeGreaterThanOrEqual(j * 40);
          expect(p.z).toBeLessThan((j + 1) * 40);
          expect(Math.abs(p.y)).toBeLessThan(25);
          expect(p.radius).toBeGreaterThanOrEqual(band.minRadiusM);
          expect(p.radius).toBeLessThanOrEqual(band.maxRadiusM);
          const [a, b, c] = p.shape;
          expect(a * b * c).toBeCloseTo(1, 6);
          expect(Math.hypot(...p.spin)).toBeCloseTo(1, 6);
        }
      }
    const expected = band.perArea * 240 * 240;
    expect(total / expected).toBeGreaterThan(0.75);
    expect(total / expected).toBeLessThan(1.25);
  });

  it("respects the per-cell cap", () => {
    expect(generateCell({ ...request, maxCount: 3 }).length).toBeLessThanOrEqual(3);
  });
});
