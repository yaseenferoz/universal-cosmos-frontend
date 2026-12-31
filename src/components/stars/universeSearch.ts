import { deepDisplayName, loadDeepSky, MILKY_WAY_REF, searchDeepSky, type DeepRef, type DeepSkyCatalog } from "../../data/deep/deepSky";
import { galaxyDistancePc, morphologyLabel } from "../../data/deep/galaxies";
import { NEBULA_KIND_LABEL } from "../../data/deep/nebulae";
import { PULSAR_KIND_LABEL } from "../../data/deep/pulsars";
import { searchPlanets } from "../../data/stars/exoplanets";
import { loadStarCatalog, searchStars, starDesignations, starDisplayName, starDistancePc, type StarCatalog } from "../../data/stars/starCatalog";
import { distanceText } from "./format";
import type { Row, RowKind } from "./searchKinds";

/**
 * Search across the star map's catalogues: stars, their planets, galaxies, nebulae, clusters,
 * black holes and pulsars. The star map's own dialog uses it, and the Solar System's search
 * loads it on the first query (with the catalogues), so the Solar System's start stays light.
 */

const STAR_SUGGESTIONS = ["Proxima Centauri", "TRAPPIST-1", "Sirius", "51 Pegasi", "Betelgeuse", "HR 8799"];
const GALAXY_SUGGESTIONS = ["Andromeda Galaxy", "Large Magellanic Cloud", "Triangulum Galaxy", "Whirlpool Galaxy", "Sombrero Galaxy", "Centaurus A", "M 87"];
const BLACK_HOLE_SUGGESTIONS = ["Sagittarius A*", "M87*", "Cygnus X-1", "Gaia BH1"];
const CLUSTER_SUGGESTIONS = ["Pleiades", "Hyades", "Beehive Cluster", "Omega Centauri", "47 Tucanae", "Hercules Cluster", "Jewel Box", "Wild Duck Cluster", "h Persei", "M 4"];
const PULSAR_SUGGESTIONS = ["Crab Pulsar", "Vela Pulsar", "Geminga", "CP 1919", "Hulse–Taylor pulsar", "Double Pulsar A", "Lich", "PSR J1748-2446ad", "PSR J0437-4715", "SGR J1745-2900"];
const NEBULA_SUGGESTIONS = ["Orion Nebula", "Crab Nebula", "Ring Nebula", "Helix Nebula", "Eagle Nebula", "Lagoon Nebula", "Carina Nebula", "Cygnus Loop", "Tarantula Nebula", "Horsehead Nebula"];

/** Which suggestions to offer first (the navigation rail opens the dialog on a collection). */
export type SearchFocus = "stars" | "galaxies" | "nebulae" | "clusters" | "pulsars";

export type Result = { kind: "star"; star: number; planet: number | null } | { kind: "deep"; ref: DeepRef };

export function suggestions(stars: StarCatalog | null, deep: DeepSkyCatalog | null, focus: SearchFocus): Result[] {
  const starResults: Result[] = stars ? STAR_SUGGESTIONS.flatMap((name) => searchStars(stars, name, 1)).map((star) => ({ kind: "star", star, planet: null })) : [];
  const pick = (names: string[]) => deep ? names.flatMap((name) => searchDeepSky(deep, name, 1)).map((ref): Result => ({ kind: "deep", ref })) : [];
  const galaxies: Result[] = [{ kind: "deep", ref: MILKY_WAY_REF }, ...pick(GALAXY_SUGGESTIONS)];
  const nebulae = pick(NEBULA_SUGGESTIONS);
  const clusters = pick(CLUSTER_SUGGESTIONS);
  const blackHoles = pick(BLACK_HOLE_SUGGESTIONS);
  const pulsars = pick(PULSAR_SUGGESTIONS);
  if (focus === "pulsars") return [...pulsars, ...blackHoles.slice(0, 2), ...nebulae.slice(1, 2)];
  if (focus === "clusters") return [...clusters, ...nebulae.slice(0, 2), ...galaxies.slice(0, 2)];
  if (focus === "galaxies") return [...galaxies, ...blackHoles.slice(0, 2), ...nebulae.slice(0, 3), ...starResults.slice(0, 2)];
  if (focus === "nebulae") return [...nebulae, ...galaxies.slice(0, 3), ...starResults.slice(0, 2)];
  return [...starResults, ...galaxies.slice(0, 4), ...blackHoles.slice(0, 1), ...nebulae.slice(0, 3), ...clusters.slice(0, 3)];
}

function deepDetails(catalog: DeepSkyCatalog | null, ref: DeepRef): { subtitle: string; distance: string } {
  if (ref.kind === "milky-way") return { subtitle: "Our Galaxy · barred spiral", distance: "We are here" };
  if (!catalog) return { subtitle: "", distance: "" };
  if (ref.kind === "galaxy") {
    const g = catalog.galaxies;
    return {
      subtitle: [morphologyLabel(g.tType[ref.index], g.flags[ref.index]), ...g.names[ref.index].slice(1, 2)].join(" · "),
      distance: distanceText(galaxyDistancePc(g, ref.index)),
    };
  }
  if (ref.kind === "black-hole") {
    const hole = catalog.blackHoles.blackHoles[ref.index];
    if (hole.kind === "stellar")
      return { subtitle: `Stellar-mass black hole · ${hole.massSolar.toFixed(1)} × the Sun's mass${hole.companion ? " · with a star in orbit" : ""}`, distance: distanceText(hole.distancePc) };
    const mass = hole.massSolar >= 1e9 ? `${(hole.massSolar / 1e9).toFixed(1)} billion` : `${(hole.massSolar / 1e6).toFixed(1)} million`;
    return { subtitle: `Supermassive black hole · ${mass} × the Sun's mass`, distance: distanceText(hole.distancePc) };
  }
  if (ref.kind === "pulsar") {
    const pulsar = catalog.pulsars.pulsars[ref.index];
    const spin = pulsar.spinHz >= 1 ? `${pulsar.spinHz.toFixed(pulsar.spinHz < 100 ? 1 : 0)} turns a second` : `once every ${(1 / pulsar.spinHz).toFixed(1)} s`;
    return { subtitle: [PULSAR_KIND_LABEL[pulsar.kind], spin, ...pulsar.names.slice(1, 2)].join(" · "), distance: distanceText(pulsar.distancePc) };
  }
  if (ref.kind === "cluster") {
    const cluster = catalog.clusters.clusters[ref.index];
    return { subtitle: [cluster.kind === "open" ? "Open cluster" : "Globular cluster", ...cluster.names.slice(1, 2)].join(" · "), distance: distanceText(cluster.distancePc) };
  }
  const nebula = catalog.nebulae.nebulae[ref.index];
  return { subtitle: [NEBULA_KIND_LABEL[nebula.kind], ...nebula.names.slice(1, 2)].join(" · "), distance: distanceText(nebula.distancePc) };
}

export function describe(result: Result, catalog: StarCatalog | null, deep: DeepSkyCatalog | null): Row {
  if (result.kind === "deep") {
    const { subtitle, distance } = deepDetails(deep, result.ref);
    const kind: RowKind = result.ref.kind === "milky-way" ? "galaxy" : result.ref.kind;
    return { key: `deep:${result.ref.kind}:${result.ref.index}`, kind, name: deepDisplayName(deep, result.ref), detail: subtitle, distance };
  }
  const key = `${result.star}:${result.planet ?? ""}`;
  if (!catalog) return { key, kind: "star", name: "", detail: "", distance: "" };
  const system = catalog.systems.get(result.star);
  const planet = result.planet !== null ? system?.planets[result.planet] : undefined;
  const host = starDisplayName(catalog, result.star);
  const distance = result.star === 0 ? "Our star" : distanceText(starDistancePc(catalog, result.star));
  if (planet) return { key, kind: "planet", name: planet.name, detail: `Planet of ${host}`, distance };
  const planets = system ? `${system.planets.length} planet${system.planets.length === 1 ? "" : "s"}` : null;
  const detail = [...starDesignations(catalog, result.star).slice(1, 3), planets].filter(Boolean).join(" · ");
  return { key, kind: "star", name: host, detail, distance };
}

/** Up to `limit` catalogue matches for a query of two or more characters, best first. */
export function searchUniverse(catalog: StarCatalog | null, deep: DeepSkyCatalog | null, query: string, limit = 16): Result[] {
  const needle = query.trim().toLowerCase();
  if (needle.length < 2) return [];
  // A query that names a planet ("TRAPPIST-1 e") lists the planet first.
  const planets: Result[] = catalog ? searchPlanets(catalog.systems, query, 6).map(([star, planet]) => ({ kind: "star", star, planet })) : [];
  const exact = planets.filter((p) => p.kind === "star" && p.planet !== null && catalog?.systems.get(p.star)?.planets[p.planet]?.name.toLowerCase() === needle);
  const stars: Result[] = catalog ? searchStars(catalog, query, 8).map((star) => ({ kind: "star", star, planet: null })) : [];
  const deepResults: Result[] = deep ? searchDeepSky(deep, query, 8).map((ref) => ({ kind: "deep", ref })) : [];
  // Exact deep-sky names ("M 31", "Orion Nebula") outrank partial star matches.
  const deepFirst = deepResults.filter((r) => r.kind === "deep" && deepDisplayName(deep, r.ref).toLowerCase().startsWith(needle));
  return [...exact, ...deepFirst, ...stars, ...deepResults.filter((r) => !deepFirst.includes(r)), ...planets.filter((p) => !exact.includes(p))].slice(0, limit);
}

/** One star-map match, with what it displays. */
export interface UniverseMatch { result: Result; row: Row }

/**
 * Loads the catalogues (once per page; later searches and the star map reuse them) and searches
 * them. Our own Sun and planets are left out: the Solar System's search lists them itself.
 */
export async function searchBeyondSolarSystem(query: string, limit = 8): Promise<UniverseMatch[]> {
  const [catalog, deep] = await Promise.all([loadStarCatalog(), loadDeepSky()]);
  return matchesBeyondSolarSystem(catalog, deep, query, limit);
}

/** The catalogue matches for a query, without the Sun and its planets, ready to display. */
export function matchesBeyondSolarSystem(catalog: StarCatalog, deep: DeepSkyCatalog, query: string, limit = 8): UniverseMatch[] {
  return searchUniverse(catalog, deep, query, limit + 8)
    .filter((result) => result.kind === "deep" || result.star !== 0)
    .slice(0, limit)
    .map((result) => ({ result, row: describe(result, catalog, deep) }));
}
