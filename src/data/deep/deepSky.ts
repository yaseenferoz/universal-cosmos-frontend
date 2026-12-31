import { celestialService } from "../../services/api";
import { EMPTY_BLACK_HOLES, parseBlackHoleFile, type BlackHoleCatalog } from "./blackHoles";
import { parseClusterFile, type ClusterCatalog } from "./clusters";
import { parseGalaxyFile, type GalaxyCatalog } from "./galaxies";
import { parseNebulaFile, type NebulaCatalog } from "./nebulae";
import { EMPTY_PULSARS, parsePulsarFile, type PulsarCatalog } from "./pulsars";

/**
 * A galaxy, nebula, star cluster, black hole or pulsar in the deep-sky catalogue, or our
 * own Galaxy (a model, index 0).
 */
export type DeepKind = "galaxy" | "nebula" | "cluster" | "black-hole" | "pulsar" | "milky-way";
export interface DeepRef {
  kind: DeepKind;
  index: number;
}

export const MILKY_WAY_REF: DeepRef = { kind: "milky-way", index: 0 };

export interface DeepSkyCatalog {
  galaxies: GalaxyCatalog;
  nebulae: NebulaCatalog;
  clusters: ClusterCatalog;
  blackHoles: BlackHoleCatalog;
  pulsars: PulsarCatalog;
  /** Lower-cased names for search, parallel to galaxies.names / nebulae, and without spaces or punctuation. */
  galaxyKeys: string[][];
  nebulaKeys: string[][];
  galaxyCompact: string[][];
  nebulaCompact: string[][];
  clusterKeys: string[][];
  clusterCompact: string[][];
  blackHoleKeys: string[][];
  blackHoleCompact: string[][];
  /** Pulsar names, also without "PSR " ("J0437-4715", "B1919+21"). */
  pulsarKeys: string[][];
  pulsarCompact: string[][];
}

export function sameDeep(a: DeepRef | null | undefined, b: DeepRef | null | undefined): boolean {
  return !!a && !!b && a.kind === b.kind && a.index === b.index;
}

// Spaces and punctuation are optional ('M31' = 'M 31'); hyphens are not ('M 3-1' is a different object).
const NORMALISE = /[\s'’.]+/g;

export const EMPTY_CLUSTERS: ClusterCatalog = { clusters: [], sources: [], globularAgeLog: 10.1 };

export function createDeepSkyCatalog(galaxies: GalaxyCatalog, nebulae: NebulaCatalog, clusters: ClusterCatalog = EMPTY_CLUSTERS,
  blackHoles: BlackHoleCatalog = EMPTY_BLACK_HOLES, pulsars: PulsarCatalog = EMPTY_PULSARS): DeepSkyCatalog {
  const galaxyKeys = galaxies.names.map((names) => names.map((n) => n.toLowerCase()));
  const nebulaKeys = nebulae.nebulae.map((n) => n.names.map((name) => name.toLowerCase()));
  const clusterKeys = clusters.clusters.map((c) => c.names.map((name) => name.toLowerCase()));
  const blackHoleKeys = blackHoles.blackHoles.map((hole) => hole.names.map((name) => name.toLowerCase()));
  const pulsarKeys = pulsars.pulsars.map((pulsar) => pulsar.names.flatMap((name) => {
    const key = name.toLowerCase();
    return key.startsWith("psr ") ? [key, key.slice(4)] : [key];
  }));
  const compact = (keys: string[][]) => keys.map((names) => names.map((n) => n.replace(NORMALISE, "")));
  return {
    galaxies, nebulae, clusters, blackHoles, pulsars, galaxyKeys, nebulaKeys, clusterKeys, blackHoleKeys, pulsarKeys,
    galaxyCompact: compact(galaxyKeys), nebulaCompact: compact(nebulaKeys), clusterCompact: compact(clusterKeys),
    blackHoleCompact: compact(blackHoleKeys), pulsarCompact: compact(pulsarKeys),
  };
}

let pending: Promise<DeepSkyCatalog> | null = null;

/**
 * Galaxies, nebulae, clusters, black holes and pulsars (≈2.2 MB compressed), loaded once and shared,
 * through the CelestialService: bundled files, or the backend's database in HTTP mode.
 */
export function loadDeepSky(): Promise<DeepSkyCatalog> {
  if (!pending) {
    const json = (path: "deep/galaxies.json" | "deep/nebulae.json" | "deep/clusters.json" | "deep/black-holes.json" | "deep/pulsars.json") =>
      celestialService.getCatalogueFile(path).then((buffer) => JSON.parse(new TextDecoder().decode(buffer)) as unknown);
    pending = Promise.all([
      celestialService.getCatalogueFile("deep/galaxies.bin"),
      json("deep/galaxies.json"),
      json("deep/nebulae.json"),
      // Clusters are optional: galaxies and nebulae still show without them.
      json("deep/clusters.json").catch(() => null),
      json("deep/black-holes.json").catch(() => null),
      json("deep/pulsars.json").catch(() => null),
    ]).then(([buffer, meta, nebulae, clusters, blackHoles, pulsars]) => createDeepSkyCatalog(parseGalaxyFile(buffer, meta), parseNebulaFile(nebulae),
      clusters === null ? EMPTY_CLUSTERS : parseClusterFile(clusters), blackHoles === null ? EMPTY_BLACK_HOLES : parseBlackHoleFile(blackHoles),
      pulsars === null ? EMPTY_PULSARS : parsePulsarFile(pulsars)));
    pending.catch(() => { pending = null; });
  }
  return pending;
}

export function deepDisplayName(catalog: DeepSkyCatalog | null, ref: DeepRef): string {
  if (ref.kind === "milky-way") return "Milky Way";
  if (!catalog) return ref.kind === "galaxy" ? "Galaxy" : ref.kind === "cluster" ? "Star cluster" : ref.kind === "black-hole" ? "Black hole"
    : ref.kind === "pulsar" ? "Pulsar" : "Nebula";
  if (ref.kind === "cluster") return catalog.clusters.clusters[ref.index]?.names[0] ?? "Star cluster";
  if (ref.kind === "black-hole") return catalog.blackHoles.blackHoles[ref.index]?.names[0] ?? "Black hole";
  if (ref.kind === "pulsar") return catalog.pulsars.pulsars[ref.index]?.names[0] ?? "Pulsar";
  return (ref.kind === "galaxy" ? catalog.galaxies.names[ref.index]?.[0] : catalog.nebulae.nebulae[ref.index]?.names[0]) ?? "Unnamed";
}

/** Heliocentric position, parsecs, engine axes (the Milky Way's and black holes' come from the star map's layer). */
export function deepPosition(catalog: DeepSkyCatalog, ref: DeepRef): [number, number, number] | null {
  if (ref.kind === "galaxy") {
    const p = catalog.galaxies.positions;
    return ref.index >= 0 && ref.index < catalog.galaxies.count ? [p[ref.index * 3], p[ref.index * 3 + 1], p[ref.index * 3 + 2]] : null;
  }
  if (ref.kind === "nebula") return catalog.nebulae.nebulae[ref.index]?.position ?? null;
  if (ref.kind === "cluster") return catalog.clusters.clusters[ref.index]?.position ?? null;
  if (ref.kind === "pulsar") return catalog.pulsars.pulsars[ref.index]?.position ?? null;
  return null;
}

function matchRank(keys: string[], compactKeys: string[], needle: string, compact: string): number {
  let rank = Infinity;
  for (let i = 0; i < keys.length; i++) {
    const key = keys[i];
    if (key === needle || compactKeys[i] === compact) return i * 0.01;
    if (rank > 1 && (key.startsWith(needle) || compactKeys[i].startsWith(compact))) rank = 1 + i * 0.01;
    else if (rank > 2 && key.includes(needle)) rank = 2 + i * 0.01;
  }
  return rank;
}

/**
 * Galaxies, nebulae, clusters, black holes and pulsars whose names match (exact, then prefix, then substring;
 * ties keep catalogue order, which is brightest first for galaxies and famous first for pulsars). "M31"
 * matches "M 31". "Pulsars", "millisecond pulsars" and "magnetars" list those kinds, famous ones first.
 */
export function searchDeepSky(catalog: DeepSkyCatalog, query: string, limit = 10): DeepRef[] {
  const needle = query.trim().toLowerCase();
  if (needle.length < 2) return [];
  const compact = needle.replace(NORMALISE, "");
  const hits: { ref: DeepRef; rank: number }[] = [];
  // "black hole" (or "black holes") lists every black hole first; "stellar(-mass) black hole" and
  // "supermassive black hole" list that kind.
  const kindSearch = /^(stellar(-mass)?|supermassive) black holes?$/.exec(needle);
  const blackHoleSearch = needle.length >= 4 && ("black holes".startsWith(needle) || needle.startsWith("black hole") || kindSearch !== null);
  catalog.blackHoles.blackHoles.forEach((hole, index) => {
    const wanted = !kindSearch || (kindSearch[1] === "supermassive") === (hole.kind === "supermassive");
    const rank = blackHoleSearch ? (wanted ? -0.5 : Infinity) : matchRank(catalog.blackHoleKeys[index], catalog.blackHoleCompact[index], needle, compact);
    if (rank < Infinity) hits.push({ ref: { kind: "black-hole", index }, rank: rank + index * 1e-3 });
  });
  // "pulsar(s)" lists the famous ones (those with a note), "millisecond pulsar(s)" and "magnetar(s)" that kind.
  const pulsarSearch = /^(millisecond pulsars?|magnetars?|pulsars?)$/.exec(needle)?.[1] ?? null;
  catalog.pulsars.pulsars.forEach((pulsar, index) => {
    const wanted = pulsarSearch === null ? false : pulsarSearch.startsWith("magnetar") ? pulsar.kind === "magnetar"
      : pulsarSearch.startsWith("millisecond") ? pulsar.kind === "millisecond" : pulsar.note !== null;
    const rank = pulsarSearch !== null ? (wanted ? -0.4 : Infinity) : matchRank(catalog.pulsarKeys[index], catalog.pulsarCompact[index], needle, compact);
    if (rank < Infinity) hits.push({ ref: { kind: "pulsar", index }, rank: rank + index * 1e-6 });
  });
  if ("milky way".startsWith(needle) || compact === "milkyway" || needle === "galaxy" || needle === "our galaxy")
    hits.push({ ref: MILKY_WAY_REF, rank: -1 });
  const consider = (kind: "galaxy" | "nebula" | "cluster", keys: string[][], compactKeys: string[][]) => {
    for (let i = 0; i < keys.length; i++) {
      const rank = matchRank(keys[i], compactKeys[i], needle, compact);
      if (rank < Infinity) hits.push({ ref: { kind, index: i }, rank: rank + (kind === "galaxy" ? i * 1e-7 : 0) });
    }
  };
  consider("nebula", catalog.nebulaKeys, catalog.nebulaCompact);
  consider("cluster", catalog.clusterKeys, catalog.clusterCompact);
  consider("galaxy", catalog.galaxyKeys, catalog.galaxyCompact);
  return hits.sort((a, b) => a.rank - b.rank).slice(0, limit).map((hit) => hit.ref);
}
