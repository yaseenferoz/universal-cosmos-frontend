/**
 * The 3D star catalogue (HYG v4.1: Hipparcos, Yale Bright Star and Gliese catalogues,
 * David Nash / astronexus.com, CC BY-SA 4.0), prepared by scripts/prepare-stars.py.
 *
 * Positions are J2000 heliocentric parsecs in the engine's axes (+X equinox, +Y ecliptic
 * north, −Z ecliptic east). Index 0 is the Sun. Distances come from catalogue parallaxes
 * and carry their uncertainties. Once the star map has loaded the stars' motions, StarEpoch
 * (starMotion.ts) moves these positions in place to the clock's date.
 *
 * Exoplanet systems (NASA Exoplanet Archive) are merged in at load: hosts that are HYG stars
 * gain a system; hosts that are not are appended after the HYG stars (index ≥ hygCount).
 * After them come PROCEDURAL_SLOTS empty slots (index ≥ proceduralStart) that hold ILLUSTRATIVE
 * procedural stars the viewer picks (see engine/stars/procedural), so they can be selected, flown
 * to and given imagined planets like catalogued stars. They are not catalogued stars.
 */
import { parseExoplanetFile, searchPlanets, type ExoplanetData, type PlanetarySystem } from "./exoplanets";
import { solarPlanetarySystem } from "./solarSystemPlanets";
import { cachedGaiaDetail, type GaiaTierFile } from "./gaiaStars";
import { celestialService } from "../../services/api";

const text = (buffer: ArrayBuffer) => new TextDecoder().decode(buffer);

export const STAR_RECORD_BYTES = 20;
const HEADER_BYTES = 16;
const NO_COLOR = 32767;

export interface StarNames {
  proper?: string;
  bayer?: string;
  flam?: string;
  con?: string;
  gl?: string;
  hd?: string;
  var?: string;
  /** NASA Exoplanet Archive host name, for planet hosts. */
  host?: string;
  /** Index of the system's primary star when this is a companion. */
  primary?: number;
}

export interface StarCatalog {
  count: number;
  /** x, y, z per star, parsecs, engine axes (Float64 for precise rebasing). */
  positions: Float64Array;
  /** Absolute visual magnitude. */
  absMag: Float32Array;
  /** B−V colour index; NaN when unknown. */
  colorIndex: Float32Array;
  /** Hipparcos number, 0 when none. */
  hip: Int32Array;
  /** Effective temperature (K) where a measured value is known (planet hosts); NaN otherwise. */
  temperatureK: Float32Array;
  /** Radius (solar radii) where a measured value is known (planet hosts); NaN otherwise. */
  radiusSolar: Float32Array;
  names: Map<number, StarNames>;
  attribution: string;
  license: string;
  /** Number of HYG stars; later indices are planet hosts placed from the exoplanet archive. */
  hygCount: number;
  /** Confirmed planetary systems keyed by host star index. */
  systems: Map<number, PlanetarySystem>;
  exoplanets: { source: string; acknowledgement: string; retrieved: string; planetCount: number } | null;
  /** First reserved slot for procedural stars; indices below it are catalogued stars. */
  proceduralStart: number;
  /** The procedural stars currently held in reserved slots, by index. */
  procedural: Map<number, ProceduralStarRecord>;
  /** The measured Gaia DR3 stars currently held in reserved slots, by index. */
  gaia: Map<number, GaiaStarRecord>;
}

/** Reserved catalogue slots for picked procedural stars (reused, least recently picked first). */
export const PROCEDURAL_SLOTS = 32;
/** Absolute magnitude of an empty slot: never drawn. */
export const EMPTY_SLOT_MAG = 99;

/** An ILLUSTRATIVE procedural star held in a reserved catalogue slot: generated, not observed. */
export interface ProceduralStarRecord {
  /** Stable key: galaxy, cell and place in the cell ("milky-way/7/12/-3/0/41"). */
  key: string;
  /** Designation made up by this explorer ("UC H-4K9QZT-15"). */
  name: string;
  /** The galaxy model it was generated from ("the Milky Way"). */
  galaxy: string;
  stage: "main-sequence" | "giant" | "supergiant" | "white-dwarf";
  /** Stellar population label ("thin disk", "bulge"). */
  population: string;
  massSolar: number;
  ageGyr: number;
  temperatureK: number;
  radiusSolar: number;
  /** [Fe/H], dex, drawn for its population and place (illustrative). */
  metallicity: number;
}

/** A MEASURED Gaia DR3 star held in a reserved catalogue slot (it is drawn from the Gaia files otherwise). */
export interface GaiaStarRecord {
  /** "gaia-dr3/<tier>/<index>". */
  key: string;
  tier: GaiaTierFile;
  index: number;
  /** G and BP−RP to 0.05 and 0.025 mag (exact values arrive with the identifier record, cachedGaiaDetail). */
  g: number;
  bpRp: number | null;
  /** Bailer-Jones et al. 2021 geometric distance (median), pc. */
  distancePc: number;
  temperatureK: number;
  /** True when the temperature is estimated from colour (Gaia has no GSP-Phot value). */
  temperatureFromColour: boolean;
  /** GSP-Phot [M/H], dex; null when Gaia has none. */
  metallicity: number | null;
  /** RUWE above 1.4: the astrometry fits a single star poorly (often an unresolved binary). */
  ruweHigh: boolean;
  /** V from G and BP−RP. */
  vMag: number;
  /** Model dust between the Sun and the star, V magnitudes (removed from the absolute magnitude). */
  extinction: number;
  radiusSolar: number;
}

/** "Gaia DR3 <source_id>", or "Gaia DR3 star" until its identifier record has arrived. */
export function gaiaStarName(record: Pick<GaiaStarRecord, "tier" | "index">): string {
  const detail = cachedGaiaDetail(record.tier, record.index);
  return detail ? `Gaia DR3 ${detail.sourceId}` : "Gaia DR3 star";
}

export function parseStarCatalog(buffer: ArrayBuffer, names: Record<string, StarNames> = {}, attribution = "", license = ""): StarCatalog {
  const view = new DataView(buffer);
  if (buffer.byteLength < HEADER_BYTES || String.fromCharCode(...new Uint8Array(buffer, 0, 4)) !== "UCST")
    throw new Error("Not a Universal Cosmos star catalogue.");
  const version = view.getUint32(4, true), count = view.getUint32(8, true), record = view.getUint32(12, true);
  if (version !== 1 || record !== STAR_RECORD_BYTES || buffer.byteLength !== HEADER_BYTES + count * record)
    throw new Error("Unsupported or truncated star catalogue.");
  const positions = new Float64Array(count * 3);
  const absMag = new Float32Array(count), colorIndex = new Float32Array(count), hip = new Int32Array(count);
  for (let i = 0; i < count; i++) {
    const offset = HEADER_BYTES + i * record;
    positions[i * 3] = view.getFloat32(offset, true);
    positions[i * 3 + 1] = view.getFloat32(offset + 4, true);
    positions[i * 3 + 2] = view.getFloat32(offset + 8, true);
    absMag[i] = view.getInt16(offset + 12, true) / 100;
    const color = view.getInt16(offset + 14, true);
    colorIndex[i] = color === NO_COLOR ? Number.NaN : color / 1000;
    hip[i] = view.getInt32(offset + 16, true);
  }
  const nameMap = new Map<number, StarNames>();
  for (const [key, value] of Object.entries(names)) nameMap.set(Number(key), value);
  return {
    count, positions, absMag, colorIndex, hip, names: nameMap, attribution, license,
    temperatureK: new Float32Array(count).fill(Number.NaN), radiusSolar: new Float32Array(count).fill(Number.NaN),
    hygCount: count, systems: new Map(), exoplanets: null, proceduralStart: count, procedural: new Map(), gaia: new Map(),
  };
}

/**
 * Catalogue stars drawn elsewhere, at a better distance. HIP 98298 (HDE 226868, named "Cygnus X-1"
 * in HYG) sits at its Hipparcos distance of 595 pc; it is the companion of the black hole Cygnus
 * X-1, which the star map draws with it at the radio-parallax distance of 2.22 kpc (Miller-Jones
 * et al. 2021; public/deep/black-holes.json lists it as `replacesHip`).
 */
export const SUPERSEDED_HIP: ReadonlySet<number> = new Set([98298]);
/** Far fainter than any magnitude limit: the star is not drawn, labelled or picked. */
const SUPERSEDED_MAG = 99;

/** Hide superseded stars (in place) and drop their names from search and labels. */
export function supersedeStars(catalog: StarCatalog, hips: ReadonlySet<number> = SUPERSEDED_HIP): number {
  let count = 0;
  for (let i = 0; i < catalog.hygCount; i++)
    if (catalog.hip[i] > 0 && hips.has(catalog.hip[i])) {
      catalog.absMag[i] = SUPERSEDED_MAG;
      catalog.names.delete(i);
      count++;
    }
  return count;
}

/** A copy of a HYG catalogue with planet hosts attached (matched) or appended (archive-only). */
export function mergeExoplanets(base: StarCatalog, data: ExoplanetData): StarCatalog {
  const count = base.hygCount + data.appended.length;
  const grow = <T extends Float32Array | Float64Array | Int32Array>(array: T, make: (n: number) => T, perStar = 1, fill = 0): T => {
    const next = make(count * perStar);
    next.fill(fill);
    next.set(array.subarray(0, base.hygCount * perStar));
    return next;
  };
  const catalog: StarCatalog = {
    ...base,
    count,
    positions: grow(base.positions, (n) => new Float64Array(n), 3),
    absMag: grow(base.absMag, (n) => new Float32Array(n)),
    colorIndex: grow(base.colorIndex, (n) => new Float32Array(n), 1, Number.NaN),
    hip: grow(base.hip, (n) => new Int32Array(n)),
    temperatureK: grow(base.temperatureK, (n) => new Float32Array(n), 1, Number.NaN),
    radiusSolar: grow(base.radiusSolar, (n) => new Float32Array(n), 1, Number.NaN),
    names: new Map(base.names),
    systems: new Map(),
    exoplanets: { source: data.source, acknowledgement: data.acknowledgement, retrieved: data.retrieved, planetCount: data.planetCount },
    proceduralStart: count,
    procedural: new Map(), gaia: new Map(),
  };
  const attach = (star: number, system: Omit<PlanetarySystem, "star" | "inHyg">, inHyg: boolean) => {
    catalog.systems.set(star, { ...system, star, inHyg });
    // Spectroscopic host parameters are better than estimates from B−V.
    if (system.temperatureK !== undefined) catalog.temperatureK[star] = system.temperatureK;
    if (system.radiusSolar !== undefined) catalog.radiusSolar[star] = system.radiusSolar;
    catalog.names.set(star, { ...catalog.names.get(star), host: system.host });
  };
  for (const [star, system] of data.matched) if (star > 0 && star < base.hygCount) attach(star, system, true);
  data.appended.forEach((host, offset) => {
    const star = base.hygCount + offset;
    catalog.positions.set(host.position, star * 3);
    catalog.absMag[star] = host.absMag;
    attach(star, host.system, false);
  });
  return catalog;
}

/** A copy with `slots` empty procedural-star slots appended (invisible until a star is placed in one). */
export function reserveProceduralSlots(base: StarCatalog, slots = PROCEDURAL_SLOTS): StarCatalog {
  const start = base.count, count = start + slots;
  const grow = <T extends Float32Array | Float64Array | Int32Array>(array: T, make: (n: number) => T, perStar = 1, fill = 0): T => {
    const next = make(count * perStar);
    next.fill(fill);
    next.set(array.subarray(0, start * perStar));
    return next;
  };
  return {
    ...base,
    count,
    positions: grow(base.positions, (n) => new Float64Array(n), 3),
    absMag: grow(base.absMag, (n) => new Float32Array(n), 1, EMPTY_SLOT_MAG),
    colorIndex: grow(base.colorIndex, (n) => new Float32Array(n), 1, Number.NaN),
    hip: grow(base.hip, (n) => new Int32Array(n)),
    temperatureK: grow(base.temperatureK, (n) => new Float32Array(n), 1, Number.NaN),
    radiusSolar: grow(base.radiusSolar, (n) => new Float32Array(n), 1, Number.NaN),
    proceduralStart: start,
    procedural: new Map(), gaia: new Map(),
  };
}

let pending: Promise<StarCatalog> | null = null;

/** The exoplanet systems file; star mode still works (without planets) if it is unavailable. */
function loadExoplanetFile(): Promise<unknown> {
  return celestialService.getCatalogueFile("stars/exoplanets.json")
    .then((buffer) => JSON.parse(text(buffer)) as unknown)
    .catch(() => null);
}

/**
 * Load and parse the catalogue once per page (~2.2 MB binary, names index and exoplanets),
 * through the CelestialService: bundled files, or the backend's database in HTTP mode.
 */
export function loadStarCatalog(): Promise<StarCatalog> {
  pending ??= Promise.all([
    celestialService.getCatalogueFile("stars/hyg-v41.bin"),
    celestialService.getCatalogueFile("stars/hyg-v41-names.json")
      .then((buffer) => JSON.parse(text(buffer)) as { names: Record<string, StarNames>; attribution: string; license: string }),
    loadExoplanetFile(),
  ]).then(([buffer, meta, exoplanets]) => {
    let catalog = parseStarCatalog(buffer, meta.names, meta.attribution, meta.license);
    supersedeStars(catalog);
    if (exoplanets !== null) {
      try {
        catalog = mergeExoplanets(catalog, parseExoplanetFile(exoplanets, catalog.count));
      } catch (error) {
        console.warn("Exoplanet systems unavailable:", error);
      }
    }
    // The Sun is a planetary system too.
    catalog.systems.set(0, solarPlanetarySystem());
    return reserveProceduralSlots(catalog);
  })
    .catch((error: unknown) => {
      pending = null;
      throw error;
    });
  return pending;
}

let spectra: Promise<string[]> | null = null;
/** Spectral types (one per star), loaded on first need. */
export function loadSpectralTypes(): Promise<string[]> {
  spectra ??= celestialService.getCatalogueFile("stars/hyg-v41-spect.txt")
    .then((buffer) => text(buffer).split(/\r?\n/))
    .catch((error: unknown) => {
      spectra = null;
      throw error;
    });
  return spectra;
}

const GREEK: Record<string, string> = {
  Alp: "α", Bet: "β", Gam: "γ", Del: "δ", Eps: "ε", Zet: "ζ", Eta: "η", The: "θ", Iot: "ι", Kap: "κ",
  Lam: "λ", Mu: "μ", Nu: "ν", Xi: "ξ", Omi: "ο", Pi: "π", Rho: "ρ", Sig: "σ", Tau: "τ", Ups: "υ",
  Phi: "φ", Chi: "χ", Psi: "ψ", Ome: "ω",
};
const GREEK_NAME: Record<string, string> = {
  Alp: "alpha", Bet: "beta", Gam: "gamma", Del: "delta", Eps: "epsilon", Zet: "zeta", Eta: "eta", The: "theta",
  Iot: "iota", Kap: "kappa", Lam: "lambda", Mu: "mu", Nu: "nu", Xi: "xi", Omi: "omicron", Pi: "pi", Rho: "rho",
  Sig: "sigma", Tau: "tau", Ups: "upsilon", Phi: "phi", Chi: "chi", Psi: "psi", Ome: "omega",
};
const SUPERSCRIPT: Record<string, string> = { "1": "¹", "2": "²", "3": "³", "4": "⁴", "5": "⁵", "6": "⁶", "7": "⁷", "8": "⁸", "9": "⁹" };

/** IAU constellation abbreviations → genitive forms, for Bayer/Flamsteed names. */
export const CONSTELLATION_GENITIVE: Record<string, string> = {
  And: "Andromedae", Ant: "Antliae", Aps: "Apodis", Aqr: "Aquarii", Aql: "Aquilae", Ara: "Arae", Ari: "Arietis",
  Aur: "Aurigae", Boo: "Boötis", Cae: "Caeli", Cam: "Camelopardalis", Cnc: "Cancri", CVn: "Canum Venaticorum",
  CMa: "Canis Majoris", CMi: "Canis Minoris", Cap: "Capricorni", Car: "Carinae", Cas: "Cassiopeiae", Cen: "Centauri",
  Cep: "Cephei", Cet: "Ceti", Cha: "Chamaeleontis", Cir: "Circini", Col: "Columbae", Com: "Comae Berenices",
  CrA: "Coronae Australis", CrB: "Coronae Borealis", Crv: "Corvi", Crt: "Crateris", Cru: "Crucis", Cyg: "Cygni",
  Del: "Delphini", Dor: "Doradus", Dra: "Draconis", Equ: "Equulei", Eri: "Eridani", For: "Fornacis", Gem: "Geminorum",
  Gru: "Gruis", Her: "Herculis", Hor: "Horologii", Hya: "Hydrae", Hyi: "Hydri", Ind: "Indi", Lac: "Lacertae",
  Leo: "Leonis", LMi: "Leonis Minoris", Lep: "Leporis", Lib: "Librae", Lup: "Lupi", Lyn: "Lyncis", Lyr: "Lyrae",
  Men: "Mensae", Mic: "Microscopii", Mon: "Monocerotis", Mus: "Muscae", Nor: "Normae", Oct: "Octantis",
  Oph: "Ophiuchi", Ori: "Orionis", Pav: "Pavonis", Peg: "Pegasi", Per: "Persei", Phe: "Phoenicis", Pic: "Pictoris",
  Psc: "Piscium", PsA: "Piscis Austrini", Pup: "Puppis", Pyx: "Pyxidis", Ret: "Reticuli", Sge: "Sagittae",
  Sgr: "Sagittarii", Sco: "Scorpii", Scl: "Sculptoris", Sct: "Scuti", Ser: "Serpentis", Sex: "Sextantis",
  Tau: "Tauri", Tel: "Telescopii", Tri: "Trianguli", TrA: "Trianguli Australis", Tuc: "Tucanae", UMa: "Ursae Majoris",
  UMi: "Ursae Minoris", Vel: "Velorum", Vir: "Virginis", Vol: "Volantis", Vul: "Vulpeculae",
};

/** "α Centauri", "61 Cygni" style designation, or null. */
export function bayerFlamsteed(names: StarNames | undefined): string | null {
  if (!names?.con) return null;
  const constellation = CONSTELLATION_GENITIVE[names.con] ?? names.con;
  if (names.bayer) {
    const [letter, index] = names.bayer.split("-");
    const greek = GREEK[letter] ?? letter;
    return `${greek}${index ? index.split("").map((d) => SUPERSCRIPT[d] ?? d).join("") : ""} ${constellation}`;
  }
  if (names.flam) return `${names.flam} ${constellation}`;
  return null;
}

/** Best display name: IAU proper name, then Bayer/Flamsteed, Gliese, HIP, HD. */
export function starDisplayName(catalog: StarCatalog, index: number): string {
  const procedural = catalog.procedural.get(index);
  if (procedural) return procedural.name;
  const gaia = catalog.gaia.get(index);
  if (gaia) return gaiaStarName(gaia);
  const names = catalog.names.get(index);
  if (index === 0) return "Sun";
  if (names?.proper) return names.proper;
  const classical = bayerFlamsteed(names);
  if (classical) return classical;
  if (names?.host) return names.host;
  if (names?.gl) return names.gl;
  if (catalog.hip[index]) return `HIP ${catalog.hip[index]}`;
  if (names?.hd) return `HD ${names.hd}`;
  return `HYG star ${index}`;
}

/** All alternative designations for the information panel. */
export function starDesignations(catalog: StarCatalog, index: number): string[] {
  const procedural = catalog.procedural.get(index);
  if (procedural) return [procedural.name];
  const gaia = catalog.gaia.get(index);
  if (gaia) return [gaiaStarName(gaia)];
  const names = catalog.names.get(index);
  return [
    names?.proper, bayerFlamsteed(names), names?.host, ...(catalog.systems.get(index)?.otherHostNames ?? []), names?.gl,
    catalog.hip[index] ? `HIP ${catalog.hip[index]}` : undefined,
    names?.hd ? `HD ${names.hd}` : undefined,
  ].filter((value, position, list): value is string => !!value && list.indexOf(value) === position);
}

export function starDistancePc(catalog: Pick<StarCatalog, "positions">, index: number, x = 0, y = 0, z = 0): number {
  return Math.hypot(catalog.positions[index * 3] - x, catalog.positions[index * 3 + 1] - y, catalog.positions[index * 3 + 2] - z);
}

/** Case-insensitive search over named stars; prefix matches first, then by brightness. */
export function searchStars(catalog: StarCatalog, query: string, limit = 12): number[] {
  const needle = query.trim().toLowerCase();
  if (needle.length < 2) return [];
  const hipMatch = /^hip\s*(\d+)$/.exec(needle);
  if (hipMatch) {
    const hip = Number(hipMatch[1]);
    for (let i = 0; i < catalog.count; i++) if (catalog.hip[i] === hip) return [i];
    return [];
  }
  const hits: { index: number; rank: number }[] = [];
  for (const [index] of catalog.names) {
    const designations = starDesignations(catalog, index).map((name) => name.toLowerCase());
    if (index === 0) designations.push("sun", "sol");
    // Spelled Greek letters ("tau ceti", "alpha centauri") and constellation abbreviations.
    const names = catalog.names.get(index);
    if (names?.bayer && names.con) {
      const [letter] = names.bayer.split("-");
      designations.push(`${GREEK_NAME[letter] ?? letter.toLowerCase()} ${(CONSTELLATION_GENITIVE[names.con] ?? names.con).toLowerCase()}`,
        `${letter.toLowerCase()} ${names.con.toLowerCase()}`);
    }
    const prefix = designations.some((name) => name.startsWith(needle));
    if (prefix || designations.some((name) => name.includes(needle)))
      hits.push({ index, rank: (prefix ? 0 : 100) + catalog.absMag[index] + 5 * Math.log10(Math.max(starDistancePc(catalog, index), 1e-6)) });
  }
  // A planet's name finds its host star ("TRAPPIST-1 e", "51 Peg b").
  for (const [star] of searchPlanets(catalog.systems, needle, limit))
    if (!hits.some((hit) => hit.index === star)) hits.push({ index: star, rank: 50 });
  return hits.sort((a, b) => a.rank - b.rank).slice(0, limit).map((hit) => hit.index);
}
