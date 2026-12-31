import { deepDisplayName, MILKY_WAY_REF, type DeepKind, type DeepRef, type DeepSkyCatalog } from "../deep/deepSky";
import { linkSlug, type LinkTarget } from "../links";
import { starDisplayName, type StarCatalog } from "./starCatalog";

/**
 * Link keys for what the star map shows (data/links.ts): stars, exoplanets, galaxies, nebulae,
 * clusters, black holes and pulsars. A key is the slug of the object's main name; a star without
 * a proper name is keyed by its HIP number, which is stable, before other designations. When an
 * earlier object already has the slug, the key is `slug~index`.
 */
type DeepLinkKind = Exclude<DeepKind, "milky-way">;
const DEEP_KINDS: readonly DeepLinkKind[] = ["galaxy", "nebula", "cluster", "black-hole", "pulsar"];

/** What a star-map link opens. */
export type StarMapPlace = { star: number; planet: number | null } | { ref: DeepRef };

/** The name a star's key is made from (see the header). */
function starKeyName(catalog: StarCatalog, index: number): string {
  if (index === 0) return "Sun";
  const names = catalog.names.get(index);
  if (names?.proper) return names.proper;
  if (catalog.hip[index]) return `HIP ${catalog.hip[index]}`;
  if (names?.host) return names.host;
  if (names?.gl) return names.gl;
  if (names?.hd) return `HD ${names.hd}`;
  return `HYG ${index}`;
}

/** Slug → first index, for keys and then for other names (which never displace a key). */
function firstIndex(count: number, keyName: (index: number) => string, otherNames: (index: number) => readonly string[]): Map<string, number> {
  const map = new Map<string, number>();
  for (let i = 0; i < count; i++) {
    const slug = linkSlug(keyName(i));
    if (slug && !map.has(slug)) map.set(slug, i);
  }
  for (let i = 0; i < count; i++)
    for (const name of otherNames(i)) {
      const slug = linkSlug(name);
      if (slug && !map.has(slug)) map.set(slug, i);
    }
  return map;
}

const starMaps = new WeakMap<StarCatalog, { stars: Map<string, number>; planets: Map<string, [number, number]> }>();
function starMap(catalog: StarCatalog) {
  let maps = starMaps.get(catalog);
  if (!maps) {
    const stars = new Map<string, number>();
    const named = [...catalog.names.keys()].sort((a, b) => a - b);
    for (const index of [0, ...named]) {
      const slug = linkSlug(starKeyName(catalog, index));
      if (slug && !stars.has(slug)) stars.set(slug, index);
    }
    for (const index of named) {
      const names = catalog.names.get(index);
      for (const name of [names?.proper, names?.host, ...(catalog.systems.get(index)?.otherHostNames ?? []), names?.gl, names?.hd ? `HD ${names.hd}` : undefined]) {
        const slug = name ? linkSlug(name) : "";
        if (slug && !stars.has(slug)) stars.set(slug, index);
      }
    }
    const planets = new Map<string, [number, number]>();
    for (const [star, system] of catalog.systems)
      system.planets.forEach((planet, index) => {
        const slug = linkSlug(planet.name);
        if (slug && !planets.has(slug)) planets.set(slug, [star, index]);
      });
    maps = { stars, planets };
    starMaps.set(catalog, maps);
  }
  return maps;
}

function deepNames(catalog: DeepSkyCatalog, kind: DeepLinkKind, index: number): readonly string[] {
  if (kind === "galaxy") return catalog.galaxies.names[index] ?? [];
  if (kind === "nebula") return catalog.nebulae.nebulae[index]?.names ?? [];
  if (kind === "cluster") return catalog.clusters.clusters[index]?.names ?? [];
  if (kind === "black-hole") return catalog.blackHoles.blackHoles[index]?.names ?? [];
  // Pulsars answer to their names without "PSR " as well ("J0437-4715").
  return (catalog.pulsars.pulsars[index]?.names ?? []).flatMap((name) => (name.startsWith("PSR ") ? [name, name.slice(4)] : [name]));
}

function deepCount(catalog: DeepSkyCatalog, kind: DeepLinkKind): number {
  return kind === "galaxy" ? catalog.galaxies.count : kind === "nebula" ? catalog.nebulae.nebulae.length
    : kind === "cluster" ? catalog.clusters.clusters.length : kind === "black-hole" ? catalog.blackHoles.blackHoles.length : catalog.pulsars.pulsars.length;
}

const deepMaps = new WeakMap<DeepSkyCatalog, Map<DeepLinkKind, Map<string, number>>>();
function deepMap(catalog: DeepSkyCatalog, kind: DeepLinkKind): Map<string, number> {
  let maps = deepMaps.get(catalog);
  if (!maps) deepMaps.set(catalog, (maps = new Map()));
  let map = maps.get(kind);
  if (!map) {
    map = firstIndex(deepCount(catalog, kind), (i) => deepDisplayName(catalog, { kind, index: i }), (i) => deepNames(catalog, kind, i));
    maps.set(kind, map);
  }
  return map;
}

/** `slug`, or `slug~index` when the slug finds an earlier object. */
function keyFor(slug: string, index: number, map: Map<string, number>): string {
  return map.get(slug) === index ? slug : `${slug}~${index}`;
}

/** Splits `slug~index`; the index counts only if it is in range and the slug is that object's. */
function indexed(key: string, count: number, slugAt: (index: number) => string): number | null {
  const match = /^(.*)~(\d+)$/.exec(key);
  if (!match) return null;
  const index = Number(match[2]);
  return index < count && slugAt(index) === match[1] ? index : null;
}

/** The link and the name for a star-map selection. Solar System planets link to the real body. */
export function starMapLink(stars: StarCatalog, deep: DeepSkyCatalog | null, place: StarMapPlace | null): { target: LinkTarget; name: string } {
  if (place === null) return { target: { kind: "view", view: "stars" }, name: "Stars" };
  if ("ref" in place) {
    const { ref } = place;
    if (ref.kind === "milky-way") return { target: { kind: "view", view: "milky-way" }, name: "Milky Way" };
    const name = deepDisplayName(deep, ref);
    if (!deep) return { target: { kind: "view", view: "stars" }, name };
    const slug = linkSlug(name);
    return { target: { kind: ref.kind, key: keyFor(slug, ref.index, deepMap(deep, ref.kind)) }, name };
  }
  const { star, planet } = place;
  // Procedural stars (reserved slots) are made up as the viewer explores: no lasting link.
  if (star >= stars.proceduralStart) return { target: { kind: "view", view: "stars" }, name: starDisplayName(stars, star) };
  const body = planet === null ? undefined : stars.systems.get(star)?.planets[planet];
  if (body?.objectId) return { target: { kind: "object", key: body.objectId }, name: body.name };
  const maps = starMap(stars);
  if (body && planet !== null) {
    const slug = linkSlug(body.name);
    const found = maps.planets.get(slug);
    const key = found && found[0] === star && found[1] === planet ? slug : `${slug}~${star}.${planet}`;
    return { target: { kind: "exoplanet", key }, name: body.name };
  }
  return { target: { kind: "star", key: keyFor(linkSlug(starKeyName(stars, star)), star, maps.stars) }, name: starDisplayName(stars, star) };
}

/** Where a star-map link leads, or null if nothing there answers to it. */
export function resolveStarMapLink(target: LinkTarget, stars: StarCatalog, deep: DeepSkyCatalog | null): StarMapPlace | null {
  if (target.kind === "view") return target.view === "milky-way" ? { ref: MILKY_WAY_REF } : null;
  const { key } = target;
  if (target.kind === "star") {
    const exact = indexed(key, stars.proceduralStart, (i) => linkSlug(starKeyName(stars, i)));
    if (exact !== null) return { star: exact, planet: null };
    const hip = /^hip-(\d+)$/.exec(key);
    if (hip) {
      const number = Number(hip[1]);
      for (let i = 0; i < stars.proceduralStart; i++) if (stars.hip[i] === number) return { star: i, planet: null };
      return null;
    }
    const hyg = /^hyg-(\d+)$/.exec(key);
    if (hyg) return Number(hyg[1]) < stars.proceduralStart ? { star: Number(hyg[1]), planet: null } : null;
    const star = starMap(stars).stars.get(key);
    return star === undefined ? null : { star, planet: null };
  }
  if (target.kind === "exoplanet") {
    const match = /^(.*)~(\d+)\.(\d+)$/.exec(key);
    if (match) {
      const star = Number(match[2]), planet = Number(match[3]);
      const body = stars.systems.get(star)?.planets[planet];
      if (body && linkSlug(body.name) === match[1]) return { star, planet };
    }
    const found = starMap(stars).planets.get(key);
    return found ? { star: found[0], planet: found[1] } : null;
  }
  if (target.kind === "object" || target.kind === "eclipse" || target.kind === "sky" || !deep) return null;
  const kind = target.kind;
  const exact = indexed(key, deepCount(deep, kind), (i) => linkSlug(deepDisplayName(deep, { kind, index: i })));
  if (exact !== null) return { ref: { kind, index: exact } };
  const index = deepMap(deep, kind).get(key);
  return index === undefined ? null : { ref: { kind, index } };
}

export function isDeepLink(target: LinkTarget): boolean {
  return (DEEP_KINDS as readonly string[]).includes(target.kind) || (target.kind === "view" && target.view === "milky-way");
}
