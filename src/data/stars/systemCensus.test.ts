import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { parseExoplanetFile } from "./exoplanets";
import { solarPlanetarySystem } from "./solarSystemPlanets";
import { mergeExoplanets, parseStarCatalog, starDisplayName, type StarNames } from "./starCatalog";
import { notableSystems, systemCensus } from "./systemCensus";

const bin = readFileSync(new URL("../../../public/stars/hyg-v41.bin", import.meta.url));
const meta = JSON.parse(readFileSync(new URL("../../../public/stars/hyg-v41-names.json", import.meta.url), "utf8")) as {
  names: Record<string, StarNames>; attribution: string; license: string;
};
const hyg = parseStarCatalog(bin.buffer.slice(bin.byteOffset, bin.byteOffset + bin.byteLength), meta.names, meta.attribution, meta.license);
const file = JSON.parse(readFileSync(new URL("../../../public/stars/exoplanets.json", import.meta.url), "utf8")) as {
  systems: { planets: unknown[] }[];
};
const catalog = mergeExoplanets(hyg, parseExoplanetFile(file, hyg.count));
// As the app loads it: our own system sits at the Sun (index 0).
catalog.systems.set(0, solarPlanetarySystem());

describe("known planetary systems at galaxy scale", () => {
  const census = systemCensus(catalog);

  it("counts every archive system and planet, but not our own", () => {
    expect(census.systems).toBe(file.systems.length);
    expect(census.planets).toBe(file.systems.reduce((sum, system) => sum + system.planets.length, 0));
  });

  it("places all of them well inside our Galaxy, most of them near the Sun", () => {
    // The Galactic centre is ~8.2 kpc away; the farthest known systems are microlensing hosts towards it.
    expect(census.farthestPc).toBeGreaterThan(5000);
    expect(census.farthestPc).toBeLessThan(15000);
    expect(census.medianPc).toBeLessThan(census.p90Pc);
    expect(census.p90Pc).toBeLessThan(2000);
  });

  it("names the richest, nearest and farthest systems once each, never the Sun", () => {
    const notable = notableSystems(catalog);
    expect(new Set(notable.map((entry) => entry.star)).size).toBe(notable.length);
    expect(notable.some((entry) => entry.star === 0)).toBe(false);
    const richest = notable.filter((entry) => entry.reason === "planets");
    expect(richest[0].planets).toBe(Math.max(...file.systems.map((system) => system.planets.length)));
    expect(richest.map((entry) => starDisplayName(catalog, entry.star))).toContain("TRAPPIST-1");
    const nearest = notable.find((entry) => entry.reason === "nearest");
    expect(nearest?.distancePc).toBeLessThan(1.4);
    const farthest = notable.find((entry) => entry.reason === "farthest");
    expect(farthest?.distancePc).toBeCloseTo(census.farthestPc, 6);
    // The kinds alternate, so a few labels already show all three.
    expect(notable.slice(0, 3).map((entry) => entry.reason)).toEqual(["planets", "farthest", "nearest"]);
  });
});
