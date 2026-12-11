import { describe, expect, it } from "vitest";
import { MeshStandardMaterial } from "three";
import { configureCloudFiltering, detailedCloudCover, uniformCloudTexture } from "./cloudFiltering";

/** Mean detailed cover over uniformly distributed noise values. */
function meanCover(cover: number, detail: number, samples = 4000): number {
  let sum = 0;
  for (let i = 0; i < samples; i++) sum += detailedCloudCover(cover, (i + 0.5) / samples, detail);
  return sum / samples;
}

describe("close-range cloud detail", () => {
  it("keeps the observed cloud cover on average, so it adds texture, not clouds", () => {
    for (const cover of [0.1, 0.3, 0.5, 0.7, 0.9])
      for (const detail of [0.25, 0.5, 1]) expect(meanCover(cover, detail)).toBeCloseTo(cover, 2);
  });

  it("leaves clear sky clear and overcast overcast", () => {
    for (const noise of [0, 0.3, 0.7, 1]) {
      expect(detailedCloudCover(0, noise, 1)).toBe(0);
      expect(detailedCloudCover(1, noise, 1)).toBe(1);
    }
  });

  it("changes nothing until the map is magnified", () => {
    for (const cover of [0, 0.2, 0.6, 1]) expect(detailedCloudCover(cover, 0.9, 0)).toBeCloseTo(cover, 12);
  });

  it("breaks partial cover into crisp cloud and gaps", () => {
    expect(detailedCloudCover(0.4, 0.1, 1)).toBeGreaterThan(0.85);
    expect(detailedCloudCover(0.4, 0.9, 1)).toBeLessThan(0.15);
  });

  it("maps the fractal texture to a near-uniform value", () => {
    expect(uniformCloudTexture(0.5)).toBeCloseTo(0.5, 9);
    expect(uniformCloudTexture(0.3)).toBeLessThan(0.05);
    expect(uniformCloudTexture(0.7)).toBeGreaterThan(0.95);
  });

  it("chains onto the material's shader hooks", () => {
    const material = new MeshStandardMaterial();
    configureCloudFiltering(material, 6390);
    expect(material.customProgramCacheKey()).toMatch(/cloud-detail/);
    const shader = {
      uniforms: {} as Record<string, { value: unknown }>,
      vertexShader: "#include <common>\n#include <begin_vertex>",
      fragmentShader: "#include <common>\n#include <alphamap_pars_fragment>\n#include <alphamap_fragment>",
    };
    material.onBeforeCompile(shader as never, null as never);
    expect(shader.uniforms.cosmosCloudRadiusKm.value).toBe(6390);
    expect(shader.fragmentShader).toContain("cosmosCloudOpacity(alphaMap, vAlphaMapUv)");
    expect(shader.vertexShader).toContain("vCosmosCloudPoint = position");
  });
});
