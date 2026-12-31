import { readFileSync, statSync } from "node:fs";
import { describe, expect, it } from "vitest";
import type { TerrainBounds, TerrainRasterTile } from "../../types/terrain";
import { MeasuredTerrainProvider } from "./MeasuredTerrainProvider";
import { marsJezeroTerrainManifest as manifest } from "./marsJezeroManifest";
import { loadedMeasuredSite, loadMeasuredSite, measuredSitesFor } from "./measuredSites";

const file = (url: string) => new URL(`../../../public${url}`, import.meta.url);
const grid = (url: string) => new Float32Array(new Uint8Array(readFileSync(file(url))).buffer);
const contains = (outer: TerrainBounds, inner: TerrainBounds) =>
  inner.west >= outer.west && inner.east <= outer.east && inner.south >= outer.south && inner.north <= outer.north;
const tier = (name: TerrainRasterTile["tier"]) => manifest.tiles.filter(tile => tile.tier === name);

describe("packaged Jezero Crater measurements", () => {
  it("lists every packaged file at its real size", () => {
    for (const tile of manifest.tiles) {
      expect(statSync(file(tile.url)).size).toBe(tile.byteLength);
      expect(tile.byteLength).toBe(tile.width * tile.height * 4);
      if (tile.imagery) expect(statSync(file(tile.imagery.url)).size).toBeGreaterThan(10_000);
    }
    for (const panorama of manifest.panoramas ?? []) for (const level of panorama.levels) {
      expect(level.slices).toHaveLength(level.width / 2048);
      for (const slice of level.slices) expect(statSync(file(slice)).size).toBeGreaterThan(10_000);
    }
  });

  it("nests finer tiers inside coarser ones around the landing site", () => {
    const { regionalBounds, contextBounds, localBounds, landingRegion } = manifest;
    expect(regionalBounds && contextBounds && localBounds).toBeTruthy();
    expect(contains(regionalBounds!, contextBounds!)).toBe(true);
    expect(contains(contextBounds!, localBounds!)).toBe(true);
    expect(contains(localBounds!, { west: landingRegion.lonDeg, east: landingRegion.lonDeg, south: landingRegion.latDeg, north: landingRegion.latDeg })).toBe(true);
    expect([tier("global"), tier("regional"), tier("context"), tier("local")].map(tiles => tiles.length)).toEqual([1, 16, 64, 16]);
    expect([tier("regional")[0].resolutionM, tier("context")[0].resolutionM, tier("local")[0].resolutionM]).toEqual([120, 4, 1]);
  });

  it("shares identical edge posts between neighbouring tiles", () => {
    for (const name of ["regional", "context", "local"] as const) {
      const tiles = new Map(tier(name).map(tile => [tile.id, grid(tile.url)]));
      for (const [id, values] of tiles) {
        const [x, y] = id.split("-").slice(-2).map(Number);
        const right = tiles.get(`jezero-${name}-${x + 1}-${y}`);
        const below = tiles.get(`jezero-${name}-${x}-${y + 1}`);
        for (let i = 0; i < 129; i++) {
          if (right) expect(Object.is(values[i * 129 + 128], right[i * 129])).toBe(true);
          if (below) expect(Object.is(values[128 * 129 + i], below[i])).toBe(true);
        }
      }
    }
  });

  it("lands on 1 m HiRISE heights about 2.57 km below the areoid, under three registered images", async () => {
    const provider = new MeasuredTerrainProvider({
      manifest,
      fetcher: async input => new Response(new Uint8Array(readFileSync(file(String(input)))).buffer),
    });
    await provider.ensureRegion(manifest.landingRegion);
    const { latDeg, lonDeg } = manifest.landingRegion;
    const sample = provider.sampleHeight(latDeg, lonDeg);
    expect(sample).toMatchObject({ available: true, resolutionM: 1, sourceId: "hirise-jezero-dtm" });
    expect(sample.heightM).toBeGreaterThan(-2600);
    expect(sample.heightM).toBeLessThan(-2540);
    const layers = provider.getImageryLayers(latDeg, lonDeg);
    expect(layers.map(layer => layer.sourceResolutionM)).toEqual([30, 2, 0.25]);
    for (const layer of layers) {
      expect(layer.plane).toBeDefined();
      expect(layer.monochrome?.tintLinear).toHaveLength(3);
    }
    provider.dispose();
  });

  it("registers the rover photograph with a small skyline residual", () => {
    const [panorama] = manifest.panoramas ?? [];
    expect(panorama.credit).toBe("NASA/JPL-Caltech/ASU/MSSS");
    expect(panorama.registrationRmsDeg).toBeLessThan(0.5);
    expect(panorama.topElevationDeg).toBeGreaterThan(0);
    expect(panorama.topElevationDeg - panorama.heightDeg).toBeGreaterThanOrEqual(-71);
  });

  it("loads through the measured-site registry", async () => {
    expect(measuredSitesFor("mars").map(site => site.id)).toEqual([manifest.id, "mars-gale"]);
    expect(measuredSitesFor("moon").map(site => site.id)).toEqual(["moon-apollo11", "moon-change4"]);
    expect(measuredSitesFor("earth").map(site => site.id)).toEqual(["earth-everest", "earth-grand-canyon", "earth-meteor-crater"]);
    expect(measuredSitesFor("venus")).toEqual([]);
    expect(await loadMeasuredSite(manifest.id)).toBe(manifest);
    expect(loadedMeasuredSite(manifest.id)).toBe(manifest);
    expect(await loadMeasuredSite("unknown")).toBeUndefined();
  });
});
