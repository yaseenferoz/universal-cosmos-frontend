import { readFileSync } from "node:fs";
import { parseBlackHoleFile } from "../deep/blackHoles";
import { parseClusterFile } from "../deep/clusters";
import { createDeepSkyCatalog } from "../deep/deepSky";
import { parseGalaxyFile } from "../deep/galaxies";
import { parseNebulaFile } from "../deep/nebulae";
import { parsePulsarFile } from "../deep/pulsars";
import { parseExoplanetFile } from "../stars/exoplanets";
import { mergeExoplanets, parseStarCatalog, type StarNames } from "../stars/starCatalog";
import { solarPlanetarySystem } from "../stars/solarSystemPlanets";

/** The shipped catalogues (public/), parsed as the app parses them, for tests that need real objects. */
const read = (path: string) => readFileSync(new URL(`../../../public/${path}`, import.meta.url));
const json = (path: string): unknown => JSON.parse(read(path).toString("utf8"));
const buffer = (path: string) => {
  const bytes = read(path);
  return bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength);
};

export function loadRealCatalogs() {
  const meta = json("stars/hyg-v41-names.json") as { names: Record<string, StarNames>; attribution: string; license: string };
  const hyg = parseStarCatalog(buffer("stars/hyg-v41.bin"), meta.names, meta.attribution, meta.license);
  const stars = mergeExoplanets(hyg, parseExoplanetFile(json("stars/exoplanets.json"), hyg.count));
  stars.systems.set(0, solarPlanetarySystem());
  const deep = createDeepSkyCatalog(parseGalaxyFile(buffer("deep/galaxies.bin"), json("deep/galaxies.json")), parseNebulaFile(json("deep/nebulae.json")),
    parseClusterFile(json("deep/clusters.json")), parseBlackHoleFile(json("deep/black-holes.json")), parsePulsarFile(json("deep/pulsars.json")));
  return { stars, deep };
}
