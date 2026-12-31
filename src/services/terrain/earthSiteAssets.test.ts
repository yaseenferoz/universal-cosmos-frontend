import { readFileSync, statSync } from "node:fs";
import { describe, expect, it } from "vitest";
import type { TerrainBounds, TerrainManifest, TerrainRasterTile } from "../../types/terrain";
import { MeasuredTerrainProvider } from "./MeasuredTerrainProvider";
import { earthEverestTerrainManifest } from "./earthEverestManifest";
import { earthGrandCanyonTerrainManifest } from "./earthGrandCanyonManifest";
import { earthMeteorCraterTerrainManifest } from "./earthMeteorCraterManifest";
import { loadMeasuredSite, measuredSitesFor, showsIllustrativeRocks, walkResolutionM } from "./measuredSites";

const file = (url: string) => new URL(`../../../public${url}`, import.meta.url);
const grid = (url: string) => new Float32Array(new Uint8Array(readFileSync(file(url))).buffer);
const contains = (outer: TerrainBounds, inner: TerrainBounds) =>
  inner.west >= outer.west && inner.east <= outer.east && inner.south >= outer.south && inner.north <= outer.north;
const provider = (manifest: TerrainManifest) => new MeasuredTerrainProvider({
  manifest,
  fetcher: async input => new Response(new Uint8Array(readFileSync(file(String(input)))).buffer),
});

interface Expectation {
  name: string;
  manifest: TerrainManifest;
  prefix: string;
  /** Tiles per tier: global, regional, context, local. */
  tiles: [number, number, number, number];
  finest: string;
  groundM: [number, number];
  imageryM: number[];
  rocks: boolean;
}

const SITES: Expectation[] = [
  {
    name: "Mount Everest", manifest: earthEverestTerrainManifest, prefix: "everest", tiles: [1, 60, 49, 16],
    finest: "copernicus-glo30", groundM: [8700, 8760], imageryM: [125, 27, 10], rocks: false,
  },
  {
    name: "the Grand Canyon", manifest: earthGrandCanyonTerrainManifest, prefix: "grand-canyon", tiles: [1, 49, 49, 16],
    finest: "usgs-3dep", groundM: [2150, 2190], imageryM: [90, 14, 0.6], rocks: true,
  },
  {
    name: "Meteor Crater", manifest: earthMeteorCraterTerrainManifest, prefix: "meteor-crater", tiles: [1, 49, 36, 36],
    finest: "usgs-3dep", groundM: [1700, 1740], imageryM: [80, 3.5, 0.9], rocks: true,
  },
];

describe.each(SITES)("packaged measurements at $name", ({ manifest, prefix, tiles, finest, groundM, imageryM, rocks }) => {
  const tier = (name: TerrainRasterTile["tier"]) => manifest.tiles.filter(tile => tile.tier === name);

  it("lists every packaged file at its real size", () => {
    for (const tile of manifest.tiles) {
      expect(statSync(file(tile.url)).size).toBe(tile.byteLength);
      expect(tile.byteLength).toBe(tile.width * tile.height * 4);
      if (tile.imagery) expect(statSync(file(tile.imagery.url)).size).toBeGreaterThan(50_000);
    }
  });

  it("draws Earth on the WGS84 equatorial sphere with the shared ETOPO1 global grid", () => {
    expect(manifest.bodyId).toBe("earth");
    expect(manifest.radiusM).toBe(6378137);
    expect(manifest.coordinates).toMatch(/Geodetic latitude/);
    expect(manifest.coordinates).toMatch(/percent long north-south/);
    expect(tier("global")).toHaveLength(1);
    expect(tier("global")[0].url).toBe("/terrain/earth/etopo1-global-4ppd.f32");
    // The sea surface is the visible surface: no global cell lies below sea level.
    expect(manifest.minElevationM).toBe(0);
  });

  it("nests finer tiers inside coarser ones around the landing site", () => {
    const { regionalBounds, contextBounds, localBounds, landingRegion } = manifest;
    expect(contains(regionalBounds!, contextBounds!)).toBe(true);
    expect(contains(contextBounds!, localBounds!)).toBe(true);
    expect(contains(localBounds!, { west: landingRegion.lonDeg, east: landingRegion.lonDeg, south: landingRegion.latDeg, north: landingRegion.latDeg })).toBe(true);
    expect([tier("global"), tier("regional"), tier("context"), tier("local")].map(list => list.length)).toEqual(tiles);
    const spacing = [tier("regional")[0].resolutionM, tier("context")[0].resolutionM, tier("local")[0].resolutionM];
    expect(spacing[0]).toBeGreaterThan(spacing[1]);
    expect(spacing[1]).toBeGreaterThan(spacing[2]);
  });

  it("shares identical edge posts between neighbouring tiles", () => {
    for (const name of ["regional", "context", "local"] as const) {
      const grids = new Map(tier(name).map(tile => [tile.id, grid(tile.url)]));
      for (const [id, values] of grids) {
        expect(values.every(Number.isFinite)).toBe(true);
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

  it("lands on the finest measured heights, under colour photographs", async () => {
    const terrain = provider(manifest);
    await terrain.ensureRegion(manifest.landingRegion);
    const { latDeg, lonDeg } = manifest.landingRegion;
    const sample = terrain.sampleHeight(latDeg, lonDeg);
    expect(sample).toMatchObject({ available: true, resolutionM: tier("local")[0].resolutionM, sourceId: finest });
    expect(sample.heightM).toBeGreaterThan(groundM[0]);
    expect(sample.heightM).toBeLessThan(groundM[1]);
    const layers = terrain.getImageryLayers(latDeg, lonDeg);
    expect(layers.map(layer => layer.sourceResolutionM)).toEqual(imageryM);
    for (const layer of layers) {
      expect(layer.plane).toBeDefined();
      expect(layer.monochrome).toBeUndefined();
    }
    expect(showsIllustrativeRocks(manifest)).toBe(rocks);
    // The explorer walks on these posts (5 m, or the finest model where it is coarser) for at least
    // 100 m in every direction.
    expect(walkResolutionM(manifest)).toBe(Math.max(5, tier("local")[0].resolutionM));
    const metresPerDegree = manifest.radiusM * Math.PI / 180;
    for (const [north, east] of [[0, 0], [100, 0], [-100, 0], [0, 100], [0, -100]])
      expect(terrain.sampleHeight(latDeg + north / metresPerDegree,
        lonDeg + east / metresPerDegree / Math.cos(latDeg * Math.PI / 180)).resolutionM).toBeLessThanOrEqual(walkResolutionM(manifest));
    terrain.dispose();
  });

  it("credits every source and loads through the registry", async () => {
    for (const source of manifest.sources) {
      expect(source.sourceUrl).toMatch(/^https:\/\//);
      expect(source.attribution.length).toBeGreaterThan(20);
      expect(source.license.length).toBeGreaterThan(20);
    }
    expect(measuredSitesFor("earth").map(site => site.id)).toContain(manifest.id);
    expect(await loadMeasuredSite(manifest.id)).toBe(manifest);
  });
});

describe("Mount Everest", () => {
  const manifest = earthEverestTerrainManifest;
  const source = (id: string) => manifest.sources.find(entry => entry.id === id)!;

  it("carries the Copernicus licence notices word for word", () => {
    expect(source("copernicus-glo30").attribution).toBe("produced using Copernicus WorldDEM-30 © DLR e.V. 2010-2014 and © Airbus Defence and Space GmbH 2014-2018 provided under COPERNICUS by the European Union and ESA; all rights reserved");
    expect(source("copernicus-glo30").license).toContain("The organisations in charge of the Copernicus programme by law or by delegation do not incur any liability for any use of the Copernicus WorldDEM-30.");
    expect(source("sentinel-2-l2a").attribution).toMatch(/^Contains modified Copernicus Sentinel data 2023/);
  });

  it("stands at the surveyed summit and states where and how high the model's own summit is", async () => {
    const terrain = provider(manifest);
    // The surveyed summit (China-Nepal 2020), where the photograph shows sunlit snow.
    expect(manifest.landingRegion).toMatchObject({ latDeg: 27.98806, lonDeg: 86.92528 });
    await terrain.ensureRegion({ ...manifest.landingRegion, radiusM: 600 });
    const { latDeg, lonDeg } = manifest.landingRegion;
    const standing = terrain.sampleHeight(latDeg, lonDeg).heightM;
    // The model's highest post nearby: radar places it about 125 m north, on the North Face.
    let peak = { heightM: -Infinity, northM: 0, eastM: 0 };
    const metresPerDegree = manifest.radiusM * Math.PI / 180;
    const at = (northM: number, eastM: number) =>
      terrain.sampleHeight(latDeg + northM / metresPerDegree, lonDeg + eastM / metresPerDegree / Math.cos(latDeg * Math.PI / 180)).heightM;
    // A 10 m search over 400 m, refined to 1 m around the best point.
    for (const [step, centre] of [[10, { northM: 0, eastM: 0 }], [1, null]] as const) {
      const { northM, eastM } = centre ?? peak;
      for (let i = -20; i <= 20; i++) for (let j = -20; j <= 20; j++) {
        const heightM = at(northM + i * step, eastM + j * step);
        if (heightM > peak.heightM) peak = { heightM, northM: northM + i * step, eastM: eastM + j * step };
      }
    }
    expect(peak.heightM - standing).toBeGreaterThan(15);
    expect(peak.northM).toBeGreaterThan(90);
    expect(peak.northM).toBeLessThan(160);
    const notes = source("copernicus-glo30").notes ?? "";
    expect(notes).toContain(`${Math.round(8848.86 - peak.heightM)} m below the surveyed 8848.86 m`);
    expect(notes).toContain(`where the model's surface is ${Math.round(standing)} m`);
    expect(measuredSitesFor("earth").find(site => site.id === manifest.id)?.summary).toContain(`${Math.round(8848.86 - peak.heightM)} m low`);
    terrain.dispose();
  });
});

describe("Meteor Crater", () => {
  it("has the measured rim, floor and depth of the crater", async () => {
    const manifest = earthMeteorCraterTerrainManifest;
    const terrain = provider(manifest);
    await terrain.ensureRegion({ latDeg: 35.0272, lonDeg: -111.0225, radiusM: 900, desiredResolutionM: 2 });
    const north = manifest.radiusM * Math.PI / 180, east = north * Math.cos(35.0272 * Math.PI / 180);
    const at = (northM: number, eastM: number) => terrain.sampleHeight(35.0272 + northM / north, -111.0225 + eastM / east).heightM;
    // The rim crest on eight bearings: the highest post 450-750 m from the centre.
    const crests = Array.from({ length: 8 }, (_, k) => Math.max(...Array.from({ length: 60 }, (_, i) =>
      at((450 + i * 5) * Math.cos(k * Math.PI / 4), (450 + i * 5) * Math.sin(k * Math.PI / 4)))));
    const crest = crests.reduce((sum, value) => sum + value, 0) / crests.length;
    const floor = Math.min(...Array.from({ length: 41 * 41 }, (_, i) => at((Math.floor(i / 41) - 20) * 10, (i % 41 - 20) * 10)));
    // About 170 m deep below its rim, which stands 30-60 m above the plain at about 1,740 m.
    expect(crest - floor).toBeGreaterThan(160);
    expect(crest - floor).toBeLessThan(180);
    expect(crest).toBeGreaterThan(1720);
    expect(crest).toBeLessThan(1745);
    // The explorer stands on the north crest, about 580 m from the centre, facing into the crater.
    const landing = manifest.landingRegion;
    expect((landing.latDeg - 35.0272) * north).toBeGreaterThan(560);
    expect((landing.latDeg - 35.0272) * north).toBeLessThan(600);
    expect(Math.abs(terrain.sampleHeight(landing.latDeg, landing.lonDeg).heightM - crests[0])).toBeLessThan(1.5);
    expect(manifest.landingRegion.headingDeg).toBe(180);
    terrain.dispose();
  });
});

describe("the Grand Canyon from Mather Point", () => {
  it("looks north across a canyon whose floor lies over 1,300 m below the rim", async () => {
    const manifest = earthGrandCanyonTerrainManifest;
    const terrain = provider(manifest);
    await terrain.ensureRegion({ latDeg: 36.1, lonDeg: -112.1, radiusM: 12_000, desiredResolutionM: 30 });
    const rim = terrain.sampleHeight(manifest.landingRegion.latDeg, manifest.landingRegion.lonDeg).heightM;
    // The Colorado River at Phantom Ranch, about 4.5 km north: the lowest ground in a 1.1 x 1.4 km box
    // around the bridges (the river there is at about 2,400 ft, 730 m).
    let river = Infinity;
    for (let i = 0; i <= 40; i++) for (let j = 0; j <= 40; j++)
      river = Math.min(river, terrain.sampleHeight(36.095 + i * 0.00025, -112.1 + j * 0.0004).heightM);
    expect(river).toBeGreaterThan(700);
    expect(river).toBeLessThan(760);
    expect(rim - river).toBeGreaterThan(1400);
    expect(manifest.landingRegion.headingDeg).toBe(0);
    terrain.dispose();
  });
});
