import { describe, expect, it } from "vitest";
import { deepDisplayName, MILKY_WAY_REF, searchDeepSky, type DeepRef } from "../deep/deepSky";
import { parseLink, formatLink, type LinkTarget } from "../links";
import { loadRealCatalogs } from "../testing/realCatalogs";
import { searchPlanets } from "./exoplanets";
import { searchStars, starDisplayName } from "./starCatalog";
import { resolveStarMapLink, starMapLink, type StarMapPlace } from "./starLinks";

const { stars, deep } = loadRealCatalogs();

/** Through the address and back, as a shared link would go. */
const roundTrip = (place: StarMapPlace) => {
  const { target } = starMapLink(stars, deep, place);
  const parsed = parseLink(formatLink(target));
  return parsed && resolveStarMapLink(parsed, stars, deep);
};
const deepRef = (query: string): DeepRef => {
  const [ref] = searchDeepSky(deep, query, 1);
  if (!ref) throw new Error(`${query} not found`);
  return ref;
};
const star = (query: string) => {
  const [index] = searchStars(stars, query, 1);
  if (index === undefined) throw new Error(`${query} not found`);
  return index;
};
const resolve = (target: LinkTarget) => resolveStarMapLink(target, stars, deep);

describe("star-map links", () => {
  it("name stars by proper name, else by HIP number", () => {
    expect(starMapLink(stars, deep, { star: star("Sirius"), planet: null }).target).toEqual({ kind: "star", key: "sirius" });
    expect(starMapLink(stars, deep, { star: 0, planet: null }).target).toEqual({ kind: "star", key: "sun" });
    const tauCeti = star("tau ceti");
    expect(starMapLink(stars, deep, { star: tauCeti, planet: null }).target).toEqual({ kind: "star", key: `hip-${stars.hip[tauCeti]}` });
    expect(starMapLink(stars, deep, { star: tauCeti, planet: null }).name).toBe(starDisplayName(stars, tauCeti));
  });

  it("name exoplanets, and send our own planets to the Solar System", () => {
    const [[host, planet]] = searchPlanets(stars.systems, "TRAPPIST-1 e", 1);
    expect(starMapLink(stars, deep, { star: host, planet }).target).toEqual({ kind: "exoplanet", key: "trappist-1-e" });
    expect(resolve({ kind: "exoplanet", key: "trappist-1-e" })).toEqual({ star: host, planet });
    const saturn = stars.systems.get(0)?.planets.findIndex((p) => p.objectId === "saturn") ?? -1;
    expect(starMapLink(stars, deep, { star: 0, planet: saturn }).target).toEqual({ kind: "object", key: "saturn" });
  });

  it("name deep-sky objects by their main name", () => {
    const crab = deepRef("Crab Pulsar");
    expect(starMapLink(stars, deep, { ref: crab })).toEqual({ target: { kind: "pulsar", key: "crab-pulsar" }, name: "Crab Pulsar" });
    expect(resolve({ kind: "pulsar", key: "j0534+2200" })).toEqual({ ref: crab });
    expect(resolve({ kind: "pulsar", key: "psr-b0531+21" })).toEqual({ ref: crab });
    expect(starMapLink(stars, deep, { ref: MILKY_WAY_REF }).target).toEqual({ kind: "view", view: "milky-way" });
    expect(resolve({ kind: "view", view: "milky-way" })).toEqual({ ref: MILKY_WAY_REF });
    expect(resolve({ kind: "galaxy", key: "nowhere-at-all" })).toBeNull();
    expect(resolve({ kind: "star", key: "hip-999999999" })).toBeNull();
  });

  it("lead back to the same place for every kind, including objects that share a name", () => {
    const places: StarMapPlace[] = [
      { star: star("Vega"), planet: null }, { star: star("Proxima Centauri"), planet: null }, { star: star("tau ceti"), planet: null },
      ...["Andromeda Galaxy", "Orion Nebula", "Pleiades", "Sagittarius A*", "Cygnus X-1", "Vela Pulsar", "Geminga", "J0437-4715"]
        .map((query) => ({ ref: deepRef(query) })),
    ];
    // Every pulsar and black hole, and a spread of galaxies, nebulae, clusters and stars.
    for (let index = 0; index < deep.pulsars.pulsars.length; index++) places.push({ ref: { kind: "pulsar", index } });
    for (let index = 0; index < deep.blackHoles.blackHoles.length; index++) places.push({ ref: { kind: "black-hole", index } });
    for (let index = 0; index < deep.galaxies.count; index += 97) places.push({ ref: { kind: "galaxy", index } });
    for (let index = 0; index < deep.nebulae.nebulae.length; index += 7) places.push({ ref: { kind: "nebula", index } });
    for (let index = 0; index < deep.clusters.clusters.length; index += 11) places.push({ ref: { kind: "cluster", index } });
    for (let index = 0; index < stars.count; index += 509) places.push({ star: index, planet: null });
    for (const place of places) expect(roundTrip(place), JSON.stringify(place)).toEqual(place);
  });

  it("keep a name's link with its first owner when names repeat", () => {
    // Any slug shared by two pulsars: the first keeps the bare key, the second gets slug~index.
    const seen = new Map<string, number>();
    for (let index = 0; index < deep.pulsars.pulsars.length; index++) {
      const { target } = starMapLink(stars, deep, { ref: { kind: "pulsar", index } });
      if (target.kind === "view") continue;
      const bare = target.key.split("~")[0];
      if (seen.has(bare)) expect(target.key).toBe(`${bare}~${index}`);
      else seen.set(bare, index);
    }
    expect(deepDisplayName(deep, deepRef("Crab Pulsar"))).toBe("Crab Pulsar");
  });
});
