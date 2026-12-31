import type { Exoplanet, PlanetarySystem } from "../../data/stars/exoplanets";
import { cachedGaiaDetail } from "../../data/stars/gaiaStars";
import { starDisplayName, starDistancePc, type ProceduralStarRecord, type StarCatalog } from "../../data/stars/starCatalog";
import {
  GIANT_METALLICITY_EXPONENT, HOT_JUPITER_METALLICITY_EXPONENT, measuredMetallicity, metallicityFactor,
} from "./procedural/metallicity";
import { planetSeed, radiusFromMass, seededStream } from "./planetAppearance";
import { bvToTemperature, luminositySolar, radiusSolar, SOLAR_TEMPERATURE_K } from "./stellarPhysics";

/**
 * IMAGINED planetary systems for catalogue stars with no known planets. Nothing here is
 * observed: these are plausible systems, drawn from the statistics of known planets, so that
 * any star can be explored. They are never stored in the catalogue's `systems` (search, host
 * markers and counts stay real) and every view of them says they are imagined.
 *
 * The host is the star as the star map draws it: temperature from B−V (Ballesteros 2012),
 * luminosity from the absolute magnitude, radius from both. Then:
 * - Stage: a luminosity far above the main sequence at that temperature, L_MS ≈ (T/T☉)^7.5,
 *   means a giant (1.4 M☉ assumed), or above 5000 L☉ a supergiant; far below, a white dwarf
 *   (0.6 M☉). Otherwise, and for supergiants, the mass follows the main-sequence mass–luminosity
 *   relation (L ∝ M^2.3, M^4, M^3.5).
 * - No planets are imagined around stars above 8 M☉ (future supernovae): giant planets become
 *   rare above about 3 M☉ (Reffert et al. 2015) and such stars' disks disperse quickly.
 * - Orbits start outside the star, where the planet would be under 2000 K and, around giants and
 *   white dwarfs, beyond the engulfed region (0.5 and 3 AU; Villaver & Livio 2009, Mustill &
 *   Villaver 2012). They end at 40 AU √(M★/M☉), or at a quarter of the projected separation
 *   from a catalogued companion star (orbits stay stable inside roughly that; Holman & Wiegert 1999).
 * - Compact inner systems around most M dwarfs and many Sun-like stars, rarer around hotter stars
 *   (Mulders et al. 2015). The innermost period is 2–25 days. Neighbours have similar masses
 *   ("peas in a pod", Weiss et al. 2018), with period ratios mostly 1.3–2.5 (Fabrycky et al. 2014).
 * - Hot Jupiters around 1% of stars, alone in the inner system (Wright et al. 2012, Steffen et al. 2012).
 * - Beyond the snow line, 2.7 AU √(L/L☉) when the star was on the main sequence (Hayashi 1981):
 *   gas giants more often around heavier stars (Johnson et al. 2010), otherwise ice giants and cold
 *   super-Earths (Suzuki et al. 2016).
 * - Metal-rich stars have more giant planets: their odds scale as 10^(1.2 [Fe/H]) (Johnson et al.
 *   2010), hot Jupiters' as 10^(2 [Fe/H]) (Fischer & Valenti 2005), normalised to the solar
 *   neighbourhood (metallicity.ts). Small planets do not depend on it (Buchhave et al. 2012).
 *   [Fe/H]: Gaia DR3's GSP-Phot value for Gaia stars (weighed against the field for its errors),
 *   the population's for procedural stars, none (the field average) for HYG stars.
 * - Every neighbouring pair at least 8 mutual Hill radii apart, with no crossing orbits (Chambers et
 *   al. 1996; Jupiter and Saturn are 7.8 apart). Eccentricities: Rayleigh σ 0.03 for compact
 *   planets (Van Eylen et al. 2019), 0.15 for giants. Mutual inclinations of about 1.5°.
 * - Radius: rock and iron like Earth, R = M^0.27 (Zeng et al. 2016), plus a hydrogen envelope of
 *   thickness 2.06 R⊕ M^−0.21 (f/5%)^0.59 S^0.044 (Lopez & Fortney 2014, 5 Gyr). Small, strongly
 *   irradiated planets have lost theirs (photoevaporation; Owen & Wu 2017). Giants: Chen & Kipping 2017.
 * - Every star gets at least one planet if any orbit fits. Many real stars may have none we could detect.
 * The same star always gets the same system (seeded by its Hipparcos number or catalogue index).
 */

const AU_PER_SOLAR_RADIUS = 695_700 / 149_597_870.7;
const AU_PER_PC = 206_264.806;
const EARTH_MASSES_PER_SUN = 332_946;
const JUPITER_MASS_EARTH = 317.83;
const DAYS_PER_YEAR = 365.25;
/** Minimum spacing of neighbouring orbits, in mutual Hill radii. */
export const MIN_HILL_SPACING = 8;
/** Heaviest star given imagined planets (M☉). */
export const MAX_HOST_MASS = 8;

export type HostStage = "main-sequence" | "giant" | "supergiant" | "white-dwarf";

export interface ImaginedHost {
  temperatureK: number;
  luminositySolar: number;
  radiusSolar: number;
  massSolar: number;
  stage: HostStage;
  /** [Fe/H], dex; undefined when unknown (the solar neighbourhood's average odds). */
  metallicity?: number;
}

/** Main-sequence mass (M☉) from luminosity: inverse of L = 0.23 M^2.3, M^4 and 1.4 M^3.5. */
export function mainSequenceMass(luminosity: number): number {
  if (luminosity < 0.033) return Math.max(0.08, (luminosity / 0.23) ** (1 / 2.3));
  if (luminosity < 16) return luminosity ** 0.25;
  return Math.min(60, (luminosity / 1.4) ** (1 / 3.5));
}

/** The host as the star map draws it (absolute V magnitude and B−V), with a stage and a mass. */
export function imaginedHost(absoluteV: number, colorIndex: number): ImaginedHost {
  const fromColor = bvToTemperature(colorIndex);
  const temperatureK = Number.isFinite(fromColor) ? fromColor : 5800;
  const luminosity = luminositySolar(absoluteV, temperatureK);
  const aboveMainSequence = luminosity / (temperatureK / SOLAR_TEMPERATURE_K) ** 7.5;
  const stage: HostStage = aboveMainSequence > 15 && temperatureK < 7500 ? luminosity > 5000 ? "supergiant" : "giant"
    : aboveMainSequence < 0.01 && temperatureK > 5000 ? "white-dwarf" : "main-sequence";
  const massSolar = stage === "giant" ? 1.4 : stage === "white-dwarf" ? 0.6 : mainSequenceMass(luminosity);
  return { temperatureK, luminositySolar: luminosity, radiusSolar: radiusSolar(luminosity, temperatureK), massSolar, stage };
}

export interface OrbitLimits {
  innerAu: number;
  outerAu: number;
  snowLineAu: number;
}

export function orbitLimits(host: ImaginedHost, companionSeparationAu?: number): OrbitLimits {
  const radiusAu = host.radiusSolar * AU_PER_SOLAR_RADIUS;
  // T_eq = T★ √(R★ / 2a) = 2000 K.
  const vaporAu = (radiusAu / 2) * (host.temperatureK / 2000) ** 2;
  const engulfedAu = host.stage === "giant" ? 0.5 : host.stage === "white-dwarf" ? 3 : 0;
  // Giants and white dwarfs formed their planets as main-sequence stars (progenitors of 1.4 and 2 M☉).
  const formationLuminosity = host.stage === "main-sequence" ? host.luminositySolar : (host.stage === "giant" ? 1.4 : 2) ** 4;
  const outer = 40 * Math.sqrt(host.massSolar);
  return {
    innerAu: Math.max(0.012, 4 * radiusAu, vaporAu, engulfedAu),
    outerAu: companionSeparationAu !== undefined ? Math.min(outer, 0.25 * companionSeparationAu) : outer,
    snowLineAu: 2.7 * Math.sqrt(formationLuminosity),
  };
}

export interface ImaginedPlanet {
  semiMajorAxisAu: number;
  eccentricity: number;
  massEarth: number;
  radiusEarth: number;
}

const logUniform = (rng: () => number, low: number, high: number) => low * (high / low) ** rng();
const gaussian = (rng: () => number) => Math.sqrt(-2 * Math.log(1 - rng())) * Math.cos(2 * Math.PI * rng());
const rayleigh = (rng: () => number, sigma: number, cap: number) => Math.min(cap, sigma * Math.sqrt(-2 * Math.log(1 - rng())));

/** Rock and iron (Zeng et al. 2016) plus a hydrogen envelope of mass fraction `envelope` (Lopez & Fortney 2014). */
export function smallPlanetRadius(massEarth: number, envelope: number, insolationEarth: number): number {
  const core = massEarth ** 0.27;
  if (envelope <= 0) return core;
  return core + 2.06 * massEarth ** -0.21 * (envelope / 0.05) ** 0.59 * Math.max(insolationEarth, 1e-4) ** 0.044;
}

/** Hill-stable neighbours: `MIN_HILL_SPACING` mutual Hill radii apart, orbits not crossing. */
export function hillSeparated(inner: Pick<ImaginedPlanet, "semiMajorAxisAu" | "eccentricity" | "massEarth">,
  outer: Pick<ImaginedPlanet, "semiMajorAxisAu" | "eccentricity" | "massEarth">, starMassSolar: number): boolean {
  const hill = Math.cbrt((inner.massEarth + outer.massEarth) / (3 * starMassSolar * EARTH_MASSES_PER_SUN))
    * (inner.semiMajorAxisAu + outer.semiMajorAxisAu) / 2;
  return outer.semiMajorAxisAu - inner.semiMajorAxisAu >= MIN_HILL_SPACING * hill
    && outer.semiMajorAxisAu * (1 - outer.eccentricity) - inner.semiMajorAxisAu * (1 + inner.eccentricity) >= 2 * hill;
}

type Draft = Omit<ImaginedPlanet, "radiusEarth"> & { envelope: number };

/** Orbits, masses and radii for a host, innermost first. Deterministic for a given seed. */
export function imaginePlanets(host: ImaginedHost, limits: OrbitLimits, seed: number): ImaginedPlanet[] {
  const rng = seededStream(seed);
  const { innerAu, outerAu, snowLineAu } = limits;
  const starMass = host.massSolar;
  const drafts: Draft[] = [];
  const auForPeriod = (days: number) => Math.cbrt(starMass * (days / DAYS_PER_YEAR) ** 2);
  /** Move `draft` out until it clears the previous planet; false if it no longer fits below `limit`. */
  const place = (draft: Draft, limit: number): boolean => {
    const previous = drafts[drafts.length - 1];
    draft.semiMajorAxisAu = Math.max(draft.semiMajorAxisAu, innerAu * 1.15);
    while (previous && !hillSeparated(previous, draft, starMass)) draft.semiMajorAxisAu *= 1.04;
    if (draft.semiMajorAxisAu * (1 + draft.eccentricity) > limit) return false;
    drafts.push(draft);
    return true;
  };
  const red = host.temperatureK < 4000;
  const giantFactor = host.metallicity === undefined ? 1 : metallicityFactor(host.metallicity, GIANT_METALLICITY_EXPONENT);
  const hotJupiterFactor = host.metallicity === undefined ? 1 : metallicityFactor(host.metallicity, HOT_JUPITER_METALLICITY_EXPONENT);
  if (host.stage === "main-sequence") {
    if (rng() < 0.01 * hotJupiterFactor && starMass > 0.5) {
      // A hot Jupiter: tidally circularised, alone in the inner system.
      place({ semiMajorAxisAu: auForPeriod(logUniform(rng, 2, 6)), eccentricity: 0, massEarth: JUPITER_MASS_EARTH * logUniform(rng, 0.3, 3), envelope: 1 }, outerAu);
    } else if (rng() < (red ? 0.85 : host.temperatureK < 6500 ? 0.6 : 0.3)) {
      const count = (red ? 2 : 1) + Math.floor(rng() * 5);
      const podMass = logUniform(rng, 0.5, red ? 6 : 15);
      let a = auForPeriod(logUniform(rng, 2, 25));
      for (let k = 0; k < count; k++) {
        const massEarth = Math.min(30, Math.max(0.2, podMass * Math.exp(0.35 * gaussian(rng))));
        // Some form dry; small, strongly irradiated ones lose their envelopes.
        const envelope = massEarth < 1.5 || rng() < 0.3 ? 0 : logUniform(rng, 0.005, 0.05);
        const draft: Draft = { semiMajorAxisAu: a, eccentricity: rayleigh(rng, 0.03, 0.25), massEarth, envelope };
        if (!place(draft, Math.min(outerAu, snowLineAu))) break;
        a = draft.semiMajorAxisAu * (1.3 + 2 * rng() ** 2) ** (2 / 3);
      }
    }
  }
  const giantChance = Math.min(0.6, (host.stage === "white-dwarf" ? 0.05 : Math.min(0.35, Math.max(0.03, 0.12 * starMass))) * giantFactor);
  const hasGiant = rng() < giantChance;
  const outerCount = (hasGiant ? 1 : 0) + Math.floor(rng() * 3);
  let a = Math.max(snowLineAu * logUniform(rng, 0.7, 1.6), (drafts[drafts.length - 1]?.semiMajorAxisAu ?? 0) * 1.5);
  for (let k = 0; k < outerCount; k++) {
    const giant = hasGiant && (k === 0 || rng() < 0.4);
    const ice = !giant && rng() < 0.65;
    const massEarth = giant ? JUPITER_MASS_EARTH * 10 ** (-0.8 + 1.5 * rng() ** 1.5) : ice ? logUniform(rng, 8, 30) : logUniform(rng, 1, 8);
    const envelope = giant ? 1 : ice ? logUniform(rng, 0.08, 0.2) : rng() < 0.5 ? 0 : logUniform(rng, 0.005, 0.03);
    const draft: Draft = { semiMajorAxisAu: a, eccentricity: rayleigh(rng, giant ? 0.15 : 0.05, giant ? 0.5 : 0.3), massEarth, envelope };
    if (!place(draft, outerAu)) break;
    a = draft.semiMajorAxisAu * logUniform(rng, 1.6, 3);
  }
  if (drafts.length === 0) {
    // At least one planet where an orbit fits: a cold super-Earth or ice giant.
    const ice = rng() < 0.5;
    place({ semiMajorAxisAu: Math.min(outerAu / 1.3, Math.max(innerAu * 1.5, snowLineAu)), eccentricity: rayleigh(rng, 0.05, 0.2),
      massEarth: ice ? logUniform(rng, 8, 30) : logUniform(rng, 1, 8), envelope: ice ? logUniform(rng, 0.08, 0.2) : 0 }, outerAu);
  }
  return drafts.map(({ semiMajorAxisAu, eccentricity, massEarth, envelope }) => {
    const insolation = host.luminositySolar / semiMajorAxisAu ** 2;
    // Photoevaporation strips envelopes from small planets under strong irradiation.
    const stripped = massEarth < 10 && insolation > 100 * (massEarth / 5) ** 2;
    return {
      semiMajorAxisAu, eccentricity, massEarth,
      radiusEarth: envelope >= 1 || massEarth >= 50 ? radiusFromMass(massEarth) : smallPlanetRadius(massEarth, stripped ? 0 : envelope, insolation),
    };
  });
}

/** Projected separation (AU) from the nearest catalogued companion in the same multiple system, if any. */
export function companionSeparationAu(catalog: Pick<StarCatalog, "names" | "positions">, star: number): number | undefined {
  const primary = catalog.names.get(star)?.primary ?? star;
  const p = catalog.positions;
  const x = p[star * 3], y = p[star * 3 + 1], z = p[star * 3 + 2];
  const distance = Math.hypot(x, y, z);
  let nearest = Infinity;
  const consider = (other: number) => {
    if (other === star) return;
    const ox = p[other * 3], oy = p[other * 3 + 1], oz = p[other * 3 + 2];
    const cross = Math.hypot(y * oz - z * oy, z * ox - x * oz, x * oy - y * ox);
    const angle = Math.atan2(cross, x * ox + y * oy + z * oz);
    // Catalogue duplicates and unresolved pairs share a position: no usable separation.
    const separation = angle * distance * AU_PER_PC;
    if (separation >= 1) nearest = Math.min(nearest, separation);
  };
  if (primary !== star) consider(primary);
  for (const [index, names] of catalog.names) if (names.primary === primary) consider(index);
  return Number.isFinite(nearest) ? nearest : undefined;
}

const LETTERS = "bcdefghijklmnopqrstuvwxyz";
const cache = new WeakMap<StarCatalog, Map<number, PlanetarySystem | null>>();

/** A procedural star's host from the values it was generated with (stage, mass, temperature). */
function proceduralHost(record: ProceduralStarRecord, absoluteV: number): ImaginedHost {
  const luminosity = luminositySolar(absoluteV, record.temperatureK);
  return {
    temperatureK: record.temperatureK, luminositySolar: luminosity, radiusSolar: record.radiusSolar, massSolar: record.massSolar,
    stage: record.stage, metallicity: record.metallicity,
  };
}

/** Drop a cached imagined system (a reserved slot now holds another procedural star). */
export function forgetImaginedSystem(catalog: StarCatalog, star: number): void {
  cache.get(catalog)?.delete(star);
}

/** The imagined system for a star with no known planets (cached), or null (a known host, the Sun, a star above 8 M☉, or no orbit fits). */
export function imaginedSystem(catalog: StarCatalog, star: number): PlanetarySystem | null {
  if (!Number.isInteger(star) || star <= 0 || star >= catalog.count || catalog.systems.has(star)) return null;
  let systems = cache.get(catalog);
  if (!systems) cache.set(catalog, systems = new Map());
  const cached = systems.get(star);
  if (cached !== undefined) return cached;
  const procedural = catalog.procedural.get(star), gaia = catalog.gaia.get(star);
  const host = procedural ? proceduralHost(procedural, catalog.absMag[star]) : imaginedHost(catalog.absMag[star], catalog.colorIndex[star]);
  if (gaia?.metallicity !== null && gaia?.metallicity !== undefined) host.metallicity = measuredMetallicity(gaia.metallicity);
  const limits = orbitLimits(host, procedural || gaia ? undefined : companionSeparationAu(catalog, star));
  // Seeded by the star's identity, so a star always has the same imagined planets.
  const identity = procedural ? procedural.key : gaia ? gaia.key : catalog.hip[star] ? `HIP ${catalog.hip[star]}` : `HYG ${star}`;
  const planets = host.massSolar <= MAX_HOST_MASS && limits.outerAu > limits.innerAu * 1.3
    ? imaginePlanets(host, limits, planetSeed(`imagined:${identity}`)) : [];
  const name = starDisplayName(catalog, star);
  // A Gaia star's name arrives with its identifier record: orbits are seeded by its key meanwhile,
  // and the system is kept only once the name is final.
  const seedName = gaia ? gaia.key : name;
  const system: PlanetarySystem | null = planets.length === 0 ? null : {
    host: name, otherHostNames: [], star, inHyg: star < catalog.hygCount, imagined: true,
    temperatureK: host.temperatureK, temperatureEstimated: true, radiusSolar: host.radiusSolar, massSolar: host.massSolar,
    logLuminosity: Math.log10(host.luminositySolar), distancePc: starDistancePc(catalog, star),
    planets: planets.map((planet, index): Exoplanet => {
      const rng = seededStream(planetSeed(`${seedName} ${index}`));
      return {
        name: `${name} ${LETTERS[index] ?? index + 1} (imagined)`,
        semiMajorAxisAu: planet.semiMajorAxisAu, semiMajorAxisCalculated: false,
        periodDays: DAYS_PER_YEAR * Math.sqrt(planet.semiMajorAxisAu ** 3 / host.massSolar),
        eccentricity: planet.eccentricity, periastronArgumentDeg: 360 * rng(),
        radiusEarth: planet.radiusEarth, radiusCalculated: false, massEarth: planet.massEarth, massKind: "mass",
        equilibriumCalculated: true, insolationEarth: host.luminositySolar / planet.semiMajorAxisAu ** 2,
        method: "Imagined", transiting: false, controversial: false,
      };
    }),
  };
  // One plane for the system, seen at a random angle; mutual inclinations of about 1.5°.
  if (system) {
    const rng = seededStream(planetSeed(`imagined plane:${seedName}`));
    const plane = (Math.acos(2 * rng() - 1) * 180) / Math.PI;
    for (const planet of system.planets) planet.inclinationDeg = plane + 1.5 * gaussian(rng);
  }
  if (!gaia || cachedGaiaDetail(gaia.tier, gaia.index)) systems.set(star, system);
  return system;
}

/** The star's known system, else (when `imagine`) its imagined one. */
export function systemFor(catalog: StarCatalog, star: number, imagine: boolean): PlanetarySystem | undefined {
  return catalog.systems.get(star) ?? (imagine ? imaginedSystem(catalog, star) ?? undefined : undefined);
}
