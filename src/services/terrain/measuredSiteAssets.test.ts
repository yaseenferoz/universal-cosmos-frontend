import { readFileSync, statSync } from "node:fs";
import { describe, expect, it } from "vitest";
import type { TerrainBounds, TerrainManifest, TerrainRasterTile } from "../../types/terrain";
import { MeasuredTerrainProvider } from "./MeasuredTerrainProvider";
import { marsGaleTerrainManifest } from "./marsGaleManifest";
import { moonApollo11TerrainManifest } from "./moonApollo11Manifest";
import { moonChange4TerrainManifest } from "./moonChange4Manifest";
import { loadMeasuredSite, measuredSitesFor } from "./measuredSites";
import { nearbyOffset } from "./siteOffset";

const file = (url: string) => new URL(`../../../public${url}`, import.meta.url);
const grid = (url: string) => new Float32Array(new Uint8Array(readFileSync(file(url))).buffer);
const contains = (outer: TerrainBounds, inner: TerrainBounds) =>
  inner.west >= outer.west && inner.east <= outer.east && inner.south >= outer.south && inner.north <= outer.north;

interface Expectation {
  name: string;
  manifest: TerrainManifest;
  prefix: string;
  /** Tiles per tier: global, regional, context, local. */
  tiles: [number, number, number, number];
  spacingM: [number, number, number];
  finest: string;
  groundM: [number, number];
  imageryM: number[];
}

const SITES: Expectation[] = [
  {
    name: "Gale Crater", manifest: marsGaleTerrainManifest, prefix: "gale", tiles: [1, 36, 64, 16], spacingM: [200, 4, 1],
    finest: "msl-gale-dem", groundM: [-4560, -4440], imageryM: [2, 0.25],
  },
  {
    name: "Tranquility Base", manifest: moonApollo11TerrainManifest, prefix: "apollo11", tiles: [1, 36, 24, 16], spacingM: [177.7, 8, 2],
    finest: "lroc-apollo11-dtm", groundM: [-1935, -1918], imageryM: [2, 0.5],
  },
  {
    name: "Von Kármán crater", manifest: moonChange4TerrainManifest, prefix: "change4", tiles: [1, 36, 25, 16], spacingM: [177.7, 10, 5],
    finest: "lroc-change4-dtm", groundM: [-5945, -5910], imageryM: [4.2, 1.4],
  },
];

describe.each(SITES)("packaged measurements at $name", ({ manifest, prefix, tiles, spacingM, finest, groundM, imageryM }) => {
  const tier = (name: TerrainRasterTile["tier"]) => manifest.tiles.filter(tile => tile.tier === name);

  it("lists every packaged file at its real size", () => {
    for (const tile of manifest.tiles) {
      expect(statSync(file(tile.url)).size).toBe(tile.byteLength);
      expect(tile.byteLength).toBe(tile.width * tile.height * 4);
      if (tile.imagery) expect(statSync(file(tile.imagery.url)).size).toBeGreaterThan(10_000);
    }
    for (const panorama of manifest.panoramas ?? []) for (const level of panorama.levels) {
      expect(level.slices.length).toBeGreaterThanOrEqual(2);
      for (const slice of level.slices) expect(statSync(file(slice)).size).toBeGreaterThan(10_000);
    }
  });

  it("nests finer tiers inside coarser ones around the landing site", () => {
    const { regionalBounds, contextBounds, localBounds, landingRegion } = manifest;
    expect(regionalBounds && contextBounds && localBounds).toBeTruthy();
    expect(contains(regionalBounds!, contextBounds!)).toBe(true);
    expect(contains(contextBounds!, localBounds!)).toBe(true);
    expect(contains(localBounds!, { west: landingRegion.lonDeg, east: landingRegion.lonDeg, south: landingRegion.latDeg, north: landingRegion.latDeg })).toBe(true);
    expect([tier("global"), tier("regional"), tier("context"), tier("local")].map(list => list.length)).toEqual(tiles);
    expect([tier("regional")[0].resolutionM, tier("context")[0].resolutionM, tier("local")[0].resolutionM]).toEqual(spacingM);
    // The global grid is the one the body's first site already ships, not a second copy.
    expect(tier("global")[0].url).toMatch(manifest.bodyId === "moon" ? /^\/terrain\/moon\/lola-global/ : /^\/terrain\/mars\/mola-global/);
  });

  it("shares identical edge posts between neighbouring tiles", () => {
    for (const name of ["regional", "context", "local"] as const) {
      const grids = new Map(tier(name).map(tile => [tile.id, grid(tile.url)]));
      for (const [id, values] of grids) {
        const [x, y] = id.split("-").slice(-2).map(Number);
        const right = grids.get(`${prefix}-${name}-${x + 1}-${y}`);
        const below = grids.get(`${prefix}-${name}-${x}-${y + 1}`);
        for (let i = 0; i < 129; i++) {
          if (right) expect(Object.is(values[i * 129 + 128], right[i * 129])).toBe(true);
          if (below) expect(Object.is(values[128 * 129 + i], below[i])).toBe(true);
        }
      }
    }
  });

  it("lands on the finest measured heights, under registered single-band images", async () => {
    const provider = new MeasuredTerrainProvider({
      manifest,
      fetcher: async input => new Response(new Uint8Array(readFileSync(file(String(input)))).buffer),
    });
    await provider.ensureRegion(manifest.landingRegion);
    const { latDeg, lonDeg } = manifest.landingRegion;
    const sample = provider.sampleHeight(latDeg, lonDeg);
    expect(sample).toMatchObject({ available: true, resolutionM: spacingM[2], sourceId: finest });
    expect(sample.heightM).toBeGreaterThan(groundM[0]);
    expect(sample.heightM).toBeLessThan(groundM[1]);
    const layers = provider.getImageryLayers(latDeg, lonDeg);
    expect(layers.map(layer => layer.sourceResolutionM)).toEqual(imageryM);
    for (const layer of layers) {
      expect(layer.plane).toBeDefined();
      expect(layer.monochrome?.meanLinear).toBeGreaterThan(0.02);
      // No colour photograph of the ground here: the global map keeps its colour.
      expect(layer.monochrome?.tintLinear).toBeUndefined();
    }
    provider.dispose();
  });

  it("loads through the measured-site registry", async () => {
    expect(measuredSitesFor(manifest.bodyId).map(site => site.id)).toContain(manifest.id);
    expect(await loadMeasuredSite(manifest.id)).toBe(manifest);
  });
});

describe("the spacecraft at the lunar sites", () => {
  it.each([moonApollo11TerrainManifest, moonChange4TerrainManifest])("places the explorer 20 m west of the lander, facing it ($id)", manifest => {
    const { lander, landingRegion, radiusM } = manifest;
    expect(lander).toBeDefined();
    const offset = nearbyOffset(landingRegion, lander!, radiusM);
    expect(offset.metres).toBeCloseTo(20, 1);
    expect(offset.direction).toBe("east");
    expect(landingRegion.headingDeg).toBe(90);
    expect(manifest.illustrativeRocks).toBe(true);
    // The stereo heights carry the spacecraft as a rounded rise of a metre or two, not a 10 m spike.
    expect(lander!.reliefM).toBeGreaterThan(0.5);
    expect(lander!.reliefM).toBeLessThan(3);
  });

  it("uses the LROC team's published lander positions", () => {
    expect(moonApollo11TerrainManifest.lander).toMatchObject({ latDeg: 0.67416, lonDeg: 23.47314 });
    expect(moonChange4TerrainManifest.lander).toMatchObject({ latDeg: -45.4561, lonDeg: 177.5885 });
  });
});

describe("the Curiosity photograph at Bradbury Landing", () => {
  it("is registered to the computed horizon with a small residual and a transparent sky", () => {
    const [panorama] = marsGaleTerrainManifest.panoramas ?? [];
    expect(panorama.credit).toBe("NASA/JPL-Caltech");
    expect(panorama.byline).toMatch(/black-and-white/);
    expect(panorama.skyMasked).toBe(true);
    expect(panorama.registrationRmsDeg).toBeLessThan(0.5);
    expect(panorama.topElevationDeg).toBeGreaterThan(0);
    expect(panorama.topElevationDeg - panorama.heightDeg).toBeGreaterThanOrEqual(-71);
    expect([panorama.latDeg, panorama.lonDeg]).toEqual([marsGaleTerrainManifest.landingRegion.latDeg, marsGaleTerrainManifest.landingRegion.lonDeg]);
  });
});

describe("nearbyOffset", () => {
  it("gives distance and compass direction on the sphere", () => {
    const origin = { latDeg: 0, lonDeg: 0 };
    const metresPerDegree = 1737400 * Math.PI / 180;
    expect(nearbyOffset(origin, { latDeg: 0, lonDeg: 10 / metresPerDegree }, 1737400)).toEqual({ metres: expect.closeTo(10, 6), direction: "east" });
    expect(nearbyOffset(origin, { latDeg: -10 / metresPerDegree, lonDeg: -10 / metresPerDegree }, 1737400).direction).toBe("south-west");
    expect(nearbyOffset({ latDeg: 0, lonDeg: 179.9999 }, { latDeg: 0, lonDeg: -179.9999 }, 1737400).direction).toBe("east");
  });
});
